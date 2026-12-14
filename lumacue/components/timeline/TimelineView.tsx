'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import StageCanvas from '@/components/timeline/StageCanvas'
import dynamic from 'next/dynamic'
import { useViewStore } from '@/store/useViewStore'

// three.js loads only when the 3D view is first shown.
const Stage3D = dynamic(() => import('@/components/timeline/Stage3D'), { ssr: false })
import Timeline from '@/components/timeline/Timeline'
import type { SnapMode } from '@/components/timeline/Timeline'
import Inspector from '@/components/timeline/Inspector'
import CostumeSetupDialog from '@/components/timeline/CostumeSetupDialog'
import AutoCueDialog from '@/components/timeline/AutoCueDialog'
import SectionsDialog from '@/components/timeline/SectionsDialog'
import AnimationsDialog, { useAnimationsDialog } from '@/components/timeline/AnimationsDialog'
import RehearsalVideo from '@/components/timeline/RehearsalVideo'
import FlashPanel from '@/components/timeline/FlashPanel'
import AddDancerDialog, { MAX_DANCERS } from '@/components/costume/AddDancerDialog'
import TwinBuilder from '@/components/twin/TwinBuilder'
import { buildLayout } from '@/lib/show/body'
import { ALL_DANCERS, formatShowTime, parseShowProject, showFileJson, zonesForDancer } from '@/lib/show/model'
import { cueSheetCsv } from '@/lib/show/cue-sheet'
import { analysisOnTimeline, clampEdit, isEdited, musicSpan, NO_EDIT, songTime } from '@/lib/show/music-edit'
import type { MusicEdit } from '@/lib/show/music-edit'
import { useShowPlayback } from '@/lib/show/playback'
import { useLiveSuit } from '@/lib/show/use-live-suit'
import { exportArduinoShow } from '@/lib/show/arduino-export'
import { hotspotProblems } from '@/lib/show/firmware-bundle'
import HotspotSettings from '@/components/costume/HotspotSettings'
import type { Board, LedOutput } from '@/lib/show/firmware-bundle'
import { makeZip } from '@/lib/zip'
import { segmentPins } from '@/lib/show/esp32-pins'
import { BOARD_LIMITS, benchFidelity, benchPositions, compileBenchCues } from '@/lib/show/bench'
import type { CostumeView } from '@/components/timeline/StageCanvas'
import { renderDancer } from '@/lib/show/render'
import { FIVE_MM_MAX_MA, runtimeHours, scalePower, showPower } from '@/lib/show/power'
import { CURRENT_LIMIT_MA } from '@/lib/show/checklist'
import { downloadBlob, safeFileName } from '@/lib/download'
import { useFirmwareStatus } from '@/lib/show/use-firmware-status'
import { useFirmwareBuilder } from '@/lib/show/use-firmware-builder'
import { useShowStore } from '@/store/useShowStore'
import { useCostumeStore } from '@/store/useCostumeStore'
import { useDashboardStore } from '@/store/useDashboardStore'

const btn = 'px-2.5 py-1.5 rounded-md border text-[11px] font-mono transition-all disabled:opacity-30'
const btnIdle = `${btn} bg-white/5 border-white/10 text-white/60 hover:bg-white/10 hover:text-white`
const btnOn = `${btn} bg-purple-500/25 border-purple-500/50 text-purple-100`

export default function TimelineView({ active }: { active: boolean }) {
  const { project, selectedClipId, selectedTrack, selectTrack, deleteClip, duplicateClip, undo, redo, past, future, setProject, replaceProject } = useShowStore()
  const { zones, perDancer, props, brightness, setZones, setBrightness, link, wifiSsid, wifiPassword, wifiOpen } = useCostumeStore()
  const addLog = useDashboardStore((s) => s.addLog)
  const pb = useShowPlayback()
  const live = useLiveSuit(project, pb.timeMs, pb.playing, active)
  const { liveSuit, setLiveSuit, connectWifi, baseKind } = useCostumeStore()
  const wifiOn = baseKind === 'wifi'

  const layout = useMemo(() => buildLayout(zones), [zones])
  const [pxPerSec, setPxPerSec] = useState(60)
  const [snap, setSnap] = useState<SnapMode>('grid')
  const [view, setView] = useState<'all' | 'single'>('all')
  const [xray, setXray] = useState(false)
  const { view3d, setView3d } = useViewStore()
  const [costumeView, setCostumeView] = useState<CostumeView | null>(null)
  const firmwareToUpdate = useFirmwareStatus().toUpdate
  // board 'esp32' always has output 'strip' (the ESP32 costume drives a strip only).
  const [arduino, setArduino] = useState<{ dancer: number; output: LedOutput; board: Board; error?: string; busy?: boolean } | null>(null)
  // Escape closes the firmware dialog (not while it is busy building or flashing).
  useEffect(() => {
    if (!arduino || arduino.busy) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setArduino(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [arduino])
  // Costume setup dialog: shared (dancer null) or one dancer's own LED counts and pins.
  const [setup, setSetup] = useState<{ dancer: number | null } | null>(null)
  const [addDancer, setAddDancer] = useState(false)
  const [twinBuilder, setTwinBuilder] = useState(false)
  const [autoOpen, setAutoOpen] = useState(false)
  const [sectionsOpen, setSectionsOpen] = useState(false)
  const [videoOpen, setVideoOpen] = useState(false)
  const [ytUrl, setYtUrl] = useState('')
  const [ytError, setYtError] = useState<string | null>(null)
  const peaks = pb.audio
  const songMs = peaks?.durationMs ?? 0
  // Beats and sections where the music now sits on the timeline (moved or cut).
  const timelineAnalysis = useMemo(() => (peaks ? analysisOnTimeline(peaks.analysis, project.music, songMs) : null), [peaks, project.music, songMs])
  /** Move or cut the music; a show length that followed the music's end keeps following it. */
  const applyMusic = useCallback((next: MusicEdit | null) => {
    if (!songMs) return
    const e = next ? clampEdit(next, songMs) : null
    const oldEnd = Math.ceil(musicSpan(project.music, songMs).endMs)
    const newEnd = Math.ceil(musicSpan(e ?? undefined, songMs).endMs)
    useShowStore.getState().setMusic(e, Math.abs(project.lengthMs - oldEnd) <= 1 ? newEnd : undefined)
    addLog('ACTION', e && isEdited(e)
      ? `Show · music now plays ${formatShowTime(e.startMs)} → ${formatShowTime(newEnd)} (song ${formatShowTime(e.inMs)} → ${formatShowTime(e.outMs ?? songMs)})`
      : 'Show · music back to the whole song from 0:00')
  }, [songMs, project.music, project.lengthMs, addLog])

  const musicSelected = useShowStore((s) => s.musicSelected)
  const audioInput = useRef<HTMLInputElement>(null)
  const importInput = useRef<HTMLInputElement>(null)
  const focusDancer = selectedTrack === ALL_DANCERS ? 0 : selectedTrack

  // Keyboard shortcuts, only while this tab is showing and not typing in a field.
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target
      if (el instanceof Element && el.closest('input, textarea, select, [contenteditable="true"]')) return
      // A dialog is open on top: its keys are its own (Delete or ⌘Z must not change the show behind it).
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]')) return
      const mod = e.ctrlKey || e.metaKey
      if (e.code === 'Space') { e.preventDefault(); if (pb.playing) pb.pause(); else pb.play() }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedClipId) { e.preventDefault(); deleteClip(selectedClipId) }
      else if (mod && e.key.toLowerCase() === 'd' && selectedClipId) { e.preventDefault(); duplicateClip(selectedClipId) }
      else if (!mod && (e.key === '[' || e.key === ']') && musicSelected && songMs) {
        // The music is selected: cut its start or end at the playhead.
        e.preventDefault()
        const m = useShowStore.getState().project.music
        const sp = musicSpan(m, songMs)
        if (pb.timeMs > sp.startMs && pb.timeMs < sp.endMs) {
          applyMusic(e.key === '[' ? { ...(m ?? NO_EDIT), startMs: pb.timeMs, inMs: songTime(m, pb.timeMs) } : { ...(m ?? NO_EDIT), outMs: songTime(m, pb.timeMs) })
        }
      }
      else if (e.key === 'Escape' && musicSelected) useShowStore.getState().selectMusic(false)
      else if (!mod && (e.key === '[' || e.key === ']') && selectedClipId) { e.preventDefault(); useShowStore.getState().trimClip(selectedClipId, e.key === '[' ? 'start' : 'end', pb.timeMs) }
      else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo() }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
      else if (e.key === 'Home') { e.preventDefault(); pb.seek(0) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, pb, selectedClipId, deleteClip, duplicateClip, undo, redo, musicSelected, songMs, applyMusic])

  const loadAudio = async (file: File) => {
    try {
      const durationMs = await pb.loadAudio(file)
      // The same song again (it has to be loaded each session): keep where it was moved and cut.
      const now = useShowStore.getState().project
      if (file.name === now.audioName && isEdited(now.music)) setProject({ audioUrl: undefined })
      else setProject({ audioName: file.name, audioUrl: undefined, lengthMs: Math.ceil(durationMs), music: undefined })
      pb.seek(0)
      addLog('INFO', `Show · music loaded: ${file.name} (${formatShowTime(durationMs)})`)
    } catch {
      addLog('ERROR', `Show · could not read ${file.name} as audio`)
    }
  }

  // Music from a YouTube link, played in YouTube's own player (see YouTubeDock).
  const loadYouTubeLink = async (url: string) => {
    setYtError(null)
    try {
      const { title, durationMs } = await pb.loadYouTube(url)
      setProject({ audioName: `YouTube: ${title}`, audioUrl: url.trim(), ...(durationMs > 0 ? { lengthMs: Math.ceil(durationMs) } : {}) })
      pb.seek(0)
      setYtUrl('')
      addLog('INFO', `Show · YouTube music: ${title}${durationMs > 0 ? ` (${formatShowTime(durationMs)})` : ''}`)
    } catch (e) {
      setYtError((e as Error).message)
      addLog('ERROR', `Show · YouTube link not loaded: ${(e as Error).message}`)
    }
  }

  const exportJson = () => {
    const name = `${safeFileName(project.name)}.lumacue.json`
    downloadBlob(new Blob([showFileJson(project, { zones, brightness, perDancer, props })], { type: 'application/json' }), name)
    addLog('INFO', `Show · saved ${name} (your browser's downloads)`)
  }

  // Printable list of what happens when, for rehearsals (opens in Excel / Sheets).
  const exportCueSheet = () => {
    const name = `${safeFileName(project.name)}_cue_sheet.csv`
    downloadBlob(new Blob(['\uFEFF' + cueSheetCsv(project, zones)], { type: 'text/csv;charset=utf-8' }), name)
    addLog('INFO', `Show · cue sheet saved: ${name} (your browser's downloads)`)
  }

  const importJson = async (file: File) => {
    try {
      let json: unknown
      try { json = JSON.parse(await file.text()) } catch { throw new Error('the file is damaged or is not a show file (not valid JSON)') }
      const result = parseShowProject(json)
      if (!result.ok) throw new Error(result.error)
      replaceProject(result.project)
      if (result.costume) {
        setZones(result.costume.zones, 'from the show file', result.costume.perDancer ?? {}, result.costume.props ?? {})
        setBrightness(result.costume.brightness)
      }
      pb.seek(0)
      addLog('INFO', `Show · opened ${file.name}`)
      for (const w of result.warnings) addLog('WARN', `Show · ${file.name}: ${w}`)
    } catch (e) {
      addLog('ERROR', `Show · could not open ${file.name}: ${(e as Error).message}`)
    }
  }

  // The firmware dialog's dancer: a prop has its own segments.
  const zoneIds = useMemo(() => (arduino && props[arduino.dancer] ? props[arduino.dancer].zones : zones).map((z) => z.id), [zones, arduino, props])
  const arduinoCode = arduino ? exportArduinoShow(project, zoneIds, arduino.dancer, { output: arduino.output, board: arduino.board }) : ''

  // The dialog's dancer: their own LED counts and pins.
  const dialogZones = useMemo(() => (arduino ? zonesForDancer(zones, perDancer, arduino.dancer, props) : zones), [arduino, zones, perDancer, props])
  const dialogLayout = useMemo(() => buildLayout(dialogZones), [dialogZones])

  // Preflight for the export dialog: will this dancer's costume look like the preview, and does it fit?
  const preflight = useMemo(() => {
    if (!arduino) return null
    const { cues, notes } = compileBenchCues(project, zoneIds, arduino.dancer, arduino.output, arduino.board)
    const frame = new Float32Array(dialogLayout.total * 3)
    const fidelity = benchFidelity(project, zoneIds, arduino.dancer, (t) => {
      renderDancer(project, dialogLayout, arduino.dancer, t, frame)
      return dialogLayout.zones.slice(0, BOARD_LIMITS[arduino.board].maxZones).map((z) => {
        let r = 0, g = 0, b = 0
        for (let i = z.start; i < z.start + z.count; i++) { r += frame[i * 3]; g += frame[i * 3 + 1]; b += frame[i * 3 + 2] }
        return [r / z.count, g / z.count, b / z.count] as [number, number, number]
      })
    }, 100, arduino.output, dialogZones.map((z) => z.leds), benchPositions(arduino.output, dialogZones, arduino.board), arduino.board)
    return { cues: cues.length, notes, fidelity }
  }, [arduino, project, zoneIds, dialogLayout, dialogZones])

  // Power for the strip build: at 100 % once per show edit, scaled to the brightness cap.
  const dialogDancer = arduino && arduino.output === 'strip' ? arduino.dancer : null
  const power100 = useMemo(() => (dialogDancer === null ? null : showPower(project, dialogLayout, dialogDancer)), [dialogDancer, project, dialogLayout])
  const power = power100 && scalePower(power100, brightness)

  // Ready-to-upload sketches: the repo templates with this show, its length and the LED type filled in.
  const { firmwareFiles, recordFirmware, flashFiles: flashDancer, flashBlocked: whyNoFlash } = useFirmwareBuilder()
  const downloadFirmware = async (all: boolean) => {
    if (!arduino) return
    setArduino({ ...arduino, busy: true, error: undefined })
    try {
      const files = await firmwareFiles(arduino, all)
      const folder = `lumacue_${safeFileName(project.name)}_${arduino.board}_${all ? 'all_dancers' : `dancer${arduino.dancer + 1}`}`
      downloadBlob(makeZip(files.map((f) => ({ path: `${folder}/${f.path}`, text: f.text }))), `${folder}.zip`)
      recordFirmware(arduino, all ? Array.from({ length: project.dancers }, (_, i) => i) : [arduino.dancer])
      addLog('SYNC', `Show · firmware for ${all ? `all ${project.dancers} dancers` : `Dancer ${arduino.dancer + 1}`} downloaded (${folder}.zip, ${formatShowTime(project.lengthMs)})`)
      setArduino({ ...arduino, busy: false })
    } catch (e) {
      setArduino({ ...arduino, busy: false, error: (e as Error).message })
    }
  }
  // Flash over USB: only the costume sketch (Wi-Fi link: no base station).
  const flashFiles = async () => {
    if (!arduino) throw new Error('Open the firmware dialog first')
    return flashDancer(arduino.dancer)
  }
  const flashBlocked = arduino ? whyNoFlash(arduino.board) : null
  // A costume firmware without the hotspot can't connect: download waits for it (ESP-NOW needs none).
  const downloadBlocked = arduino?.board === 'esp32'
    ? hotspotProblems({ mode: link, ssid: wifiSsid, password: wifiPassword, open: wifiOpen })[0] ?? null
    : null

  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      {/* Digital twin + inspector */}
      <div className="flex gap-3 h-[46%] min-h-[240px] shrink-0">
        <div className="relative flex-1 min-w-0 rounded-xl border border-white/10 overflow-hidden">
          {view3d && costumeView === null ? (
            <Stage3D project={project} layout={layout} timeMs={pb.timeMs} view={view} focusDancer={focusDancer} />
          ) : (
            <StageCanvas
              project={project}
              layout={layout}
              timeMs={pb.timeMs}
              view={view}
              focusDancer={focusDancer}
              brightness={brightness}
              xray={xray}
              bench={costumeView}
              onPickDancer={(d) => { selectTrack(d); setSetup({ dancer: d }) }}
            />
          )}
          {videoOpen && <RehearsalVideo timeMs={pb.timeMs} playing={pb.playing} onClose={() => setVideoOpen(false)} />}
          <div className="absolute top-2 right-2 flex gap-1 max-w-[calc(100%-1rem)] overflow-x-auto [scrollbar-width:none] [&>button]:whitespace-nowrap [&>button]:shrink-0">
            <button className={view === 'all' ? btnOn : btnIdle} onClick={() => setView('all')}>All dancers</button>
            <button className={view === 'single' ? btnOn : btnIdle} onClick={() => setView('single')}>Dancer {focusDancer + 1}</button>
            <button
              className={`${btn} bg-purple-500/15 border-purple-500/40 text-purple-100 hover:bg-purple-500/30 disabled:opacity-40`}
              onClick={() => setAddDancer(true)}
              disabled={project.dancers >= MAX_DANCERS}
              title={project.dancers >= MAX_DANCERS ? `Up to ${MAX_DANCERS} dancers` : 'Add a dancer: set up their suit (LED counts, GPIO pins) and flash its ESP32'}
            >
              ＋ Dancer
            </button>
            <button
              className={`${btn} bg-cyan-500/10 border-cyan-500/40 text-cyan-100 hover:bg-cyan-500/25`}
              onClick={() => setTwinBuilder(true)}
              title="Sketch → Twin: draw the LED strips on a dummy, or let the AI read your costume sketches"
            >
              ✏️ Sketch → Twin
            </button>
            <button
              className={view3d ? btnOn : btnIdle}
              onClick={() => setView3d(!view3d)}
              title={costumeView ? '3D shows the preview; switch Costume view back to Preview to see it' : 'Turn the twin into a 3D stage you can rotate'}
            >
              {view3d ? '3D' : '2D'}
            </button>
            {!view3d && <button className={xray ? btnOn : btnIdle} onClick={() => setXray(!xray)} title="Hide the body and show only the LED layout (and the back of the costume)">X-ray</button>}
            <button
              className={costumeView ? `${btn} bg-yellow-500/20 border-yellow-500/40 text-yellow-200` : btnIdle}
              onClick={() => setCostumeView(costumeView === null ? 'esp32' : costumeView === 'esp32' ? '5mm' : costumeView === '5mm' ? 'strip' : null)}
              title="Preview → what the ESP32 costume firmware will light (every segment, exact LED counts) → Nano bench with 5 mm LEDs → Nano bench with a strip → back to the preview"
            >
              {costumeView === null ? 'Preview' : costumeView === 'esp32' ? 'Costume: ESP32' : costumeView === '5mm' ? 'Costume: Nano 5 mm' : 'Costume: Nano strip'}
            </button>
            <button className={videoOpen ? btnOn : btnIdle} onClick={() => setVideoOpen(!videoOpen)} title="Play a filmed rehearsal in step with the show">🎥 Video</button>
            <button className={btnIdle} onClick={() => setSetup({ dancer: null })} title="Zones, LED counts, body positions, brightness and battery; each dancer's own LED counts and pins">⚙ Costume setup</button>
          </div>
        </div>
        <Inspector timeMs={pb.timeMs} audioLoaded={!!peaks} musicTools={peaks ? { name: peaks.name, songMs, apply: applyMusic } : undefined} />
      </div>

      {/* Transport */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2 py-1.5 shrink-0">
        <button className={btnIdle} onClick={() => pb.seek(0)} title="Go to start (Home)">⏮</button>
        <button className={`${btn} bg-green-500/20 border-green-500/40 text-green-300 hover:bg-green-500/30 w-16`} onClick={() => (pb.playing ? pb.pause() : pb.play())} title="Play / pause (Space)">
          {pb.playing ? '❚❚ Pause' : '▶ Play'}
        </button>
        <button className={pb.loop ? btnOn : btnIdle} onClick={() => pb.setLoop(!pb.loop)} title="Loop">⟲ Loop</button>
        {live.available ? (
          <button
            className={liveSuit ? `${btn} bg-sky-500/25 border-sky-400/50 text-sky-100` : btnIdle}
            onClick={() => setLiveSuit(!liveSuit)}
            title="Live on suit: the costumes show this preview over Wi-Fi as you play, pause or scrub (no firmware upload). Show Mode plays the show stored in the costume."
          >
            📡 Suit: {liveSuit ? 'LIVE' : 'off'}
          </button>
        ) : (
          <button
            className={btnIdle}
            disabled={wifiOn}
            onClick={() => void connectWifi()}
            title={wifiOn ? 'Waiting for a costume to come online over Wi-Fi' : 'Connect over Wi-Fi so the costumes follow this preview live (the costume firmware must have this version)'}
          >
            📡 Suit: {wifiOn ? 'waiting…' : 'connect'}
          </button>
        )}
        <span className="font-mono text-white text-sm tabular-nums px-2">{formatShowTime(pb.timeMs)}<span className="text-white/30"> / {formatShowTime(project.lengthMs)}</span></span>

        <div className="h-5 w-px bg-white/10 mx-1" />
        <span className="text-white/30 text-[10px] font-mono">ZOOM</span>
        <input type="range" min={15} max={400} value={pxPerSec} onChange={(e) => setPxPerSec(Number(e.target.value))} className="w-24 accent-purple-500" aria-label="Timeline zoom" />
        <button
          className={snap === 'off' ? btnIdle : btnOn}
          onClick={() => setSnap(snap === 'off' ? 'grid' : snap === 'grid' && peaks ? 'beat' : 'off')}
          title="Snap clips: off → 0.1 s → to the beat (needs music)"
        >
          Snap: {snap === 'off' ? 'off' : snap === 'grid' ? '0.1 s' : 'beat'}
        </button>
        <button className={btnIdle} onClick={undo} disabled={!past.length} title="Undo (Ctrl+Z)">↶</button>
        <button className={btnIdle} onClick={redo} disabled={!future.length} title="Redo (Ctrl+Shift+Z)">↷</button>

        <div className="h-5 w-px bg-white/10 mx-1" />
        <button className={`${btn} bg-cyan-500/15 border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/25`} onClick={() => audioInput.current?.click()} title="Load a music file (MP3, WAV…) from this computer">♪ {peaks ? 'Change music' : 'Load music'}</button>
        <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); if (ytUrl.trim()) void loadYouTubeLink(ytUrl) }}>
          <input
            value={ytUrl}
            onChange={(e) => { setYtUrl(e.target.value); setYtError(null) }}
            placeholder="or paste a YouTube link…"
            aria-label="YouTube link for the music"
            className="w-48 bg-black/40 border border-white/10 rounded-md px-2 py-1.5 text-white text-[11px] font-mono focus:outline-none focus:border-red-500/50"
          />
          <button type="submit" disabled={!ytUrl.trim() || pb.youtubeLoading} className={`${btn} bg-red-500/15 border-red-500/30 text-red-300 hover:bg-red-500/25`} title="Play this YouTube video’s sound as the show’s music">
            {pb.youtubeLoading ? 'Loading…' : '▶ Use'}
          </button>
        </form>
        <button
          className={`${btn} bg-purple-500/20 border-purple-500/40 text-purple-200 hover:bg-purple-500/30`}
          onClick={() => setAutoOpen(true)}
          disabled={!peaks}
          title={peaks ? 'Create cues automatically from the song’s beat and energy' : pb.youtube ? 'Auto cues need a music file: YouTube doesn’t let apps read the sound. Load the same song as a file to use them.' : 'Load music first'}
        >
          ✨ Auto cues
        </button>
        <button
          className={project.sections?.length ? btnOn : btnIdle}
          onClick={() => setSectionsOpen(true)}
          title="Parts of the show where some zones stay dark, e.g. hand bands only, then the full costume"
        >
          § Sections{project.sections?.length ? ` (${project.sections.length})` : ''}
        </button>
        <button
          className={project.animations?.length ? btnOn : btnIdle}
          onClick={() => useAnimationsDialog.getState().show()}
          title="Your own animations: name one, write its code, add it to the timeline"
        >
          ✎ Animations{project.animations?.length ? ` (${project.animations.length})` : ''}
        </button>
        <input ref={audioInput} type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void loadAudio(f); e.target.value = '' }} />

        <div className="ml-auto flex gap-1.5">
          <button className={btnIdle} onClick={() => importInput.current?.click()}>Open</button>
          <input ref={importInput} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = '' }} />
          <button className={btnIdle} onClick={exportJson}>Save file</button>
          <button className={btnIdle} onClick={exportCueSheet} title="Every cue in show order with its section, as a spreadsheet to print for rehearsals">Cue sheet</button>
          <button className={`${btn} bg-yellow-500/15 border-yellow-500/30 text-yellow-200 hover:bg-yellow-500/25`} onClick={() => setArduino({ dancer: focusDancer, output: 'strip', board: 'esp32' })} title={firmwareToUpdate ? `${firmwareToUpdate} costume(s) don't have firmware for the show as it is now` : 'Every costume has firmware for this show'}>
            → Costume firmware{firmwareToUpdate ? <span className="ml-1.5 rounded bg-yellow-400/25 px-1 text-yellow-100">{firmwareToUpdate} to update</span> : ' ✓'}
          </button>
        </div>
      </div>

      {ytError && <p className="text-red-400 text-[11px] font-mono px-1 -mt-1">YouTube: {ytError}</p>}
      {project.audioName && !peaks && !pb.youtube && (
        <p className="text-yellow-300/70 text-[11px] font-mono px-1 -mt-1">
          Music &quot;{project.audioName}&quot; isn&apos;t loaded in this session.{' '}
          {project.audioUrl ? (
            <button className="underline hover:text-yellow-200 disabled:opacity-50" disabled={pb.youtubeLoading} onClick={() => void loadYouTubeLink(project.audioUrl!)}>
              {pb.youtubeLoading ? 'Loading from YouTube…' : 'Load it from YouTube again'}
            </button>
          ) : 'Load it again to hear it and see the waveform.'}
        </p>
      )}
      {pb.youtube && (
        <p className="text-white/35 text-[11px] font-mono px-1 -mt-1">
          ▶ Music from YouTube (player in the corner). No waveform or Auto cues for YouTube; ads or buffering pause the show until the music plays. For the show itself, a music file is more reliable.
        </p>
      )}

      <Timeline
        onDancerSetup={(d) => setSetup({ dancer: d })}
        timeMs={pb.timeMs}
        pxPerSec={pxPerSec}
        snap={snap === 'beat' && !peaks ? 'grid' : snap}
        analysis={timelineAnalysis}
        following={pb.playing}
        peaks={peaks?.peaks ?? null}
        peaksMs={peaks?.durationMs ?? 0}
        music={project.music}
        onMusic={applyMusic}
        audioName={project.audioName}
        onSeek={pb.seek}
      />

      <AnimationsDialog timeMs={pb.timeMs} />
      {sectionsOpen && <SectionsDialog timeMs={pb.timeMs} onClose={() => setSectionsOpen(false)} onSeek={pb.seek} />}

      {autoOpen && peaks && (
        <AutoCueDialog
          analysis={timelineAnalysis ?? peaks.analysis}
          lengthMs={project.lengthMs}
          onDone={() => { setAutoOpen(false); pb.seek(0) }}
          onClose={() => setAutoOpen(false)}
        />
      )}

      {/* Costume setup: edits update the digital twin behind the dialog live */}
      {setup && <CostumeSetupDialog dancer={setup.dancer} onDancer={(d) => setSetup({ dancer: d })} onClose={() => setSetup(null)} />}
      {addDancer && <AddDancerDialog onClose={() => setAddDancer(false)} />}
      {twinBuilder && <TwinBuilder onClose={() => setTwinBuilder(false)} />}

      {/* Firmware export */}
      {arduino && (
        <div role="dialog" aria-modal="true" aria-label="Costume firmware" className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 backdrop-blur-sm p-4" onClick={() => { if (!arduino.busy) setArduino(null) }}>
          <div className="my-auto w-full max-w-3xl rounded-xl border border-white/10 bg-[#0f0f0f] p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3 gap-3">
              <h4 className="text-white font-semibold">Costume firmware</h4>
              <div className="flex gap-2">
                <select value={arduino.dancer} onChange={(e) => setArduino({ ...arduino, dancer: Number(e.target.value) })} className="bg-black/40 border border-white/10 rounded-md px-2 py-1 text-white text-xs" aria-label="Dancer">
                  {Array.from({ length: project.dancers }, (_, i) => <option key={i} value={i}>Dancer {i + 1}</option>)}
                </select>
                <select
                  value={arduino.board}
                  onChange={(e) => { const board = e.target.value as Board; setArduino({ ...arduino, board, output: board === 'esp32' ? 'strip' : arduino.output }) }}
                  className="bg-black/40 border border-white/10 rounded-md px-2 py-1 text-white text-xs"
                  aria-label="Controller board"
                  title="Nano: the bench sync test (NRF24 radio, 3 zones). ESP32: the costume controller (WS2812B strips, up to 16 segments each on its own GPIO pin from Costume setup; joins the show hotspot, or ESP-NOW with a base station), see firmware/esp32/README.md"
                >
                  <option value="nano">Nano bench (NRF24)</option>
                  <option value="esp32">ESP32 costume (WS2812B strips)</option>
                </select>
                <select value={arduino.output} disabled={arduino.board === 'esp32'} onChange={(e) => setArduino({ ...arduino, output: e.target.value as LedOutput })} className="bg-black/40 border border-white/10 rounded-md px-2 py-1 text-white text-xs disabled:opacity-50" aria-label="LEDs on the costume">
                  <option value="5mm">5 mm bi-colour LEDs</option>
                  <option value="strip">WS2812B strip</option>
                </select>
              </div>
            </div>

            {arduino.board === 'esp32' && <HotspotSettings advanced />}

            <div className="rounded-lg border border-purple-500/30 bg-purple-500/10 p-3 mb-3 flex items-center gap-3">
              <button className={`${btn} bg-purple-500/30 border-purple-500/60 text-purple-100 hover:bg-purple-500/40 text-xs px-4 py-2`} onClick={() => void downloadFirmware(false)} disabled={arduino.busy || !!downloadBlocked} title={downloadBlocked ?? undefined}>
                {arduino.busy ? 'Preparing…' : `⬇ Dancer ${arduino.dancer + 1} (.zip)`}
              </button>
              <button className={`${btn} bg-purple-500/15 border-purple-500/40 text-purple-200 hover:bg-purple-500/30 text-xs px-3 py-2`} onClick={() => void downloadFirmware(true)} disabled={arduino.busy || !!downloadBlocked} title={downloadBlocked ?? 'Base station once, plus a costume sketch for every dancer in dancer_01/, dancer_02/ …'}>
                ⬇ All {project.dancers} dancers
              </button>
              <p className="text-white/50 text-[11px]">
                {downloadBlocked && <span className="block text-amber-200 font-mono mb-1">⚠ Fill in the hotspot above first: {downloadBlocked}.</span>}
                Both sketches, ready to upload: show, length ({formatShowTime(project.lengthMs)}) and LED type already set{arduino.board === 'esp32' ? `, plus ${Math.min(dialogZones.length, BOARD_LIMITS.esp32.maxZones)} segments with Dancer ${arduino.dancer + 1}'s LED counts and GPIO pins from Costume setup` : ''}. Unzip, open each <code>.ino</code> in the Arduino IDE, upload.
              </p>
            </div>
            {arduino.board === 'esp32' && (
              <p className="text-white/40 text-[11px] font-mono mb-3">
                Dancer {arduino.dancer + 1} segments → pins: {dialogZones.slice(0, BOARD_LIMITS.esp32.maxZones).map((z, i) => `${z.name} ${z.leds} LEDs @ GPIO ${segmentPins(dialogZones.map((x) => x.pin), dialogZones.length)[i]}`).join(' · ')}
              </p>
            )}
            {arduino.board === 'esp32' && (
              <FlashPanel
                dancer={arduino.dancer}
                makeFiles={flashFiles}
                blocked={flashBlocked}
                onFlashed={() => {
                  recordFirmware(arduino, [arduino.dancer])
                  addLog('SYNC', `Show · firmware for Dancer ${arduino.dancer + 1} flashed over USB (${formatShowTime(project.lengthMs)})`)
                }}
              />
            )}
            {arduino.error && <p className="text-red-400 text-[11px] font-mono mb-3">Couldn&apos;t build the sketches: {arduino.error}</p>}

            {preflight && (
              <div className="rounded-lg border border-white/10 bg-black/30 p-3 mb-3 text-[11px] font-mono">
                <div className="flex flex-wrap gap-x-5 gap-y-1">
                  <span className={preflight.fidelity.matchPct >= 90 ? 'text-green-300' : preflight.fidelity.matchPct >= 70 ? 'text-yellow-300' : 'text-red-300'}>
                    Costume matches preview{arduino.output === '5mm' ? ' (as far as red/green LEDs can)' : ''}: {Math.round(preflight.fidelity.matchPct)} %
                  </span>
                  {arduino.output === '5mm' && preflight.fidelity.colourLossPct >= 5 && (
                    <span className="text-yellow-300" title="5 mm bi-colour LEDs are on or off, in red, green or yellow only. Blue, cyan, purple and white come out green, red, yellow or dark, and dim parts of fades and pulses come out dark">
                      {Math.round(preflight.fidelity.colourLossPct)} % of lit time uses colours or dim levels these LEDs can&apos;t show
                    </span>
                  )}
                  <span className={preflight.cues > BOARD_LIMITS[arduino.board].cueBudget ? 'text-red-300' : 'text-white/50'}>
                    {preflight.cues} cues (fits ≈ {BOARD_LIMITS[arduino.board].cueBudget.toLocaleString()})
                  </span>
                  {arduino.output === '5mm' ? (
                    <span className="text-white/50" title="Three bi-colour LEDs, each die about 20 mA when on. They are switched on or off, so the brightness cap doesn't apply">Power: 5 mm LEDs draw at most ~{FIVE_MM_MAX_MA} mA (on/off, no brightness cap)</span>
                  ) : power && (
                    <span className={power.peakMa > CURRENT_LIMIT_MA ? 'text-yellow-300' : 'text-white/50'} title="From the preview's LED colours at the brightness cap (planning figure: ~20 mA per colour channel). The bank runtime assumes 60 % of its label is usable and ~100 mA for the controller">
                      Power: avg {Math.round(power.avgMa)} mA · peak {Math.round(power.peakMa)} mA at {formatShowTime(power.peakAtMs)} · {power.mAh.toFixed(0)} mAh per run · 5,000 mAh bank ≈ {runtimeHours(power.avgMa, 5000).toFixed(1)} h
                    </span>
                  )}
                  <button className="text-yellow-200/80 hover:text-yellow-100 underline-offset-2 hover:underline" onClick={() => { setCostumeView(arduino.board === 'esp32' ? 'esp32' : arduino.output); setArduino(null) }}>
                    See it in Costume view →
                  </button>
                </div>
                {preflight.fidelity.issues.length > 0 && (
                  <ul className="mt-2 space-y-0.5 max-h-24 overflow-y-auto">
                    {preflight.fidelity.issues.slice(0, 8).map((i) => (
                      <li key={`${i.track}-${i.clipStartMs}`}>
                        <button className="text-left text-white/50 hover:text-white" onClick={() => { pb.seek(i.clipStartMs); setArduino(null) }}>
                          ⚠ {formatShowTime(i.clipStartMs)} · {i.effect} ({i.track === ALL_DANCERS ? 'all' : `Dancer ${i.track + 1}`}) looks {Math.round(i.mismatchPct)} % different on the costume
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {preflight.notes.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-white/35">
                    {preflight.notes.map((n) => <li key={n}>· {n}</li>)}
                  </ul>
                )}
              </div>
            )}

            <p className="text-white/30 text-[10px] font-mono tracking-widest mb-1">OR COPY THE CUE TABLE ONLY</p>
            <textarea readOnly value={arduinoCode} className="w-full h-56 bg-black/50 border border-white/10 rounded-md p-3 text-[11px] font-mono text-green-200" />
            <div className="flex gap-2 mt-3">
              <button className={btnIdle} onClick={() => void navigator.clipboard.writeText(arduinoCode).then(() => addLog('INFO', 'Show · firmware cue table copied'))}>Copy</button>
              <p className="text-white/30 text-[11px] self-center">Paste over <code>SHOW[]</code> in <code>test_costume.ino</code> and set <code>SHOW_LENGTH_MS</code> in both sketches.</p>
              <button className={`${btnIdle} ml-auto`} onClick={() => setArduino(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
