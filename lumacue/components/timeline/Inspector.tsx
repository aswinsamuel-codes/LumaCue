'use client'
import { ALL_DANCERS, EFFECTS, EFFECT_BY_ID, clipLabel, trackLabel } from '@/lib/show/model'
import { useAnimationsDialog } from '@/components/timeline/AnimationsDialog'
import { useShowStore } from '@/store/useShowStore'
import { useState } from 'react'
import { SPREAD_ORDERS } from '@/lib/show/spread'
import type { SpreadOrder } from '@/lib/show/spread'
import { useCostumeStore } from '@/store/useCostumeStore'
import { canCut } from '@/lib/show/trim'
import { isEdited, musicSpan, NO_EDIT, songTime } from '@/lib/show/music-edit'
import type { MusicEdit } from '@/lib/show/music-edit'
import { LIBRARY, LIBRARY_KINDS, isLineWide, shortAnimName, type LibraryKind } from '@/lib/show/animation'

const SWATCHES = ['#FFFFFF', '#FF0033', '#FF6B00', '#FFD000', '#00FF66', '#00E5FF', '#2563EB', '#7C3AED', '#FF00CC', '#000000']

const label = 'text-white/30 text-[10px] font-mono tracking-widest mb-1'
const input = 'w-full bg-black/40 border border-white/10 rounded-md px-2 py-1 text-white text-xs font-mono focus:outline-none focus:border-purple-500/50'

/** What the side panel needs to move and cut the loaded music. */
export interface MusicTools { name: string; songMs: number; apply: (next: MusicEdit | null) => void }

export default function Inspector({ timeMs, audioLoaded, musicTools }: { timeMs: number; audioLoaded: boolean; musicTools?: MusicTools }) {
  const musicSelected = useShowStore((s) => s.musicSelected)
  if (musicSelected && musicTools) return <MusicInspector timeMs={timeMs} tools={musicTools} />
  return <ClipInspector timeMs={timeMs} audioLoaded={audioLoaded} />
}

function ClipInspector({ timeMs, audioLoaded }: { timeMs: number; audioLoaded: boolean }) {
  const { project, selectedClipId, selectedTrack, addClip, updateClip, deleteClip, duplicateClip, checkpoint, setProject, spreadClip, addAnimation, trimClip, splitClip } = useShowStore()
  const [readyKind, setReadyKind] = useState<LibraryKind>('cyber')
  const [spreadStep, setSpreadStep] = useState(150)
  const [spreadOrder, setSpreadOrder] = useState<SpreadOrder>('forward')
  const zones = useCostumeStore((s) => s.zones)
  const clip = project.clips.find((c) => c.id === selectedClipId) ?? null
  const info = clip ? EFFECT_BY_ID[clip.effect] : null
  const tracks = [ALL_DANCERS, ...Array.from({ length: project.dancers }, (_, i) => i)]
  const cuttable = !!clip && canCut(clip, timeMs)
  const cutTitle = cuttable ? '' : ' (move the playhead inside the clip first)'

  const change = (patch: Parameters<typeof updateClip>[1]) => {
    if (!clip) return
    checkpoint()
    updateClip(clip.id, patch)
  }

  return (
    <aside className="w-72 shrink-0 rounded-xl border border-white/10 bg-white/5 p-3 overflow-y-auto">
      {/* Effect palette */}
      <p className={label}>ADD EFFECT · {trackLabel(selectedTrack).toUpperCase()} @ {(timeMs / 1000).toFixed(1)}s</p>
      <div className="grid grid-cols-3 gap-1 mb-4">
        {EFFECTS.map((fx) => (
          <button
            key={fx.id}
            onClick={() => (clip ? change({ effect: fx.id }) : addClip(selectedTrack, timeMs, fx.id))}
            title={clip ? `Change clip to ${fx.label}: ${fx.hint}` : `Add ${fx.label} at the playhead: ${fx.hint}`}
            className={`py-1.5 rounded-md border text-[11px] transition-all ${
              clip?.effect === fx.id
                ? 'bg-purple-500/30 border-purple-500/60 text-purple-100'
                : 'bg-black/30 border-white/10 text-white/60 hover:bg-white/10 hover:text-white'
            }`}
          >
            {fx.label}
          </button>
        ))}
      </div>
      {/* The show's own animations (Animations dialog) */}
      <div className="flex items-center justify-between">
        <p className={label}>MY ANIMATIONS</p>
        <button onClick={() => useAnimationsDialog.getState().show('new')} className="text-purple-300/80 hover:text-purple-200 text-[10px] font-mono mb-1" title="Name a new animation and write its code">+ NEW</button>
      </div>
      <div className="grid grid-cols-2 gap-1 mb-4">
        {(project.animations ?? []).map((a) => (
          <button
            key={a.id}
            onClick={() => (clip ? change({ effect: 'custom', anim: a.id }) : addClip(selectedTrack, timeMs, 'custom', a.id))}
            title={clip ? `Change clip to your animation "${a.name}"` : `Add "${a.name}" at the playhead`}
            className={`py-1.5 px-1.5 rounded-md border text-[11px] truncate transition-all ${
              clip?.effect === 'custom' && clip.anim === a.id
                ? 'bg-purple-500/30 border-purple-500/60 text-purple-100'
                : 'bg-black/30 border-white/10 text-white/60 hover:bg-white/10 hover:text-white'
            }`}
          >
            ✎ {a.name}
          </button>
        ))}
        {!project.animations?.length && (
          <p className="col-span-2 text-white/30 text-[10px] font-mono">None yet: pick ready-made ones below, or + NEW to write your own.</p>
        )}
      </div>
      {/* Ready-made animations (the 📚 library): one click adds it to the show and puts it on the timeline (or into the selected clip) */}
      <div className="flex items-center justify-between">
        <p className={label}>READY-MADE · {LIBRARY.length}</p>
        <button onClick={() => useAnimationsDialog.getState().show()} className="text-purple-300/80 hover:text-purple-200 text-[10px] font-mono mb-1" title="Preview every ready-made animation on all the dancers">📚 PREVIEW ALL</button>
      </div>
      <div className="grid grid-cols-5 gap-1 mb-1" role="tablist" aria-label="Ready-made animation groups">
        {LIBRARY_KINDS.map((k) => (
          <button key={k.id} role="tab" aria-selected={readyKind === k.id} onClick={() => setReadyKind(k.id)} title={k.help}
            className={`py-1 rounded-md border text-[10px] truncate ${readyKind === k.id ? 'bg-purple-500/25 border-purple-500/50 text-purple-100' : 'bg-black/30 border-white/10 text-white/50 hover:text-white'}`}>
            {k.short}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1 mb-4 max-h-56 overflow-y-auto" aria-label="Ready-made animations">
        {LIBRARY.filter((a) => a.kind === readyKind).map((a) => {
          const have = project.animations?.find((x) => x.name.toLowerCase() === a.name.toLowerCase())
          const short = shortAnimName(a.name)
          return (
            <button
              key={a.name}
              onClick={() => {
                const id = have?.id ?? addAnimation(a.name, a.code)
                if (!id) return
                if (clip) change({ effect: 'custom', anim: id })
                else addClip(isLineWide(a.code) ? ALL_DANCERS : selectedTrack, timeMs, 'custom', id)
              }}
              title={`${a.code.split('\n')[0].replace(/^\/\/\s*/, '')}\n${clip ? 'Click: change the selected clip to it' : 'Click: add it at the playhead'}`}
              className={`py-1.5 px-1.5 rounded-md border text-[11px] truncate text-left transition-all ${
                clip?.effect === 'custom' && have && clip.anim === have.id
                  ? 'bg-purple-500/30 border-purple-500/60 text-purple-100'
                  : 'bg-black/30 border-white/10 text-white/60 hover:bg-white/10 hover:text-white'
              }`}
            >
              {LIBRARY_KINDS.find((k) => k.id === readyKind)!.short.split(' ')[0]} {short}
            </button>
          )
        })}
      </div>
      {clip && (
        <button onClick={() => addClip(selectedTrack, timeMs, clip.effect, clip.anim)} className="w-full mb-4 py-1.5 rounded-md bg-blue-500/20 border border-blue-500/30 text-blue-300 text-[11px] hover:bg-blue-500/30">
          + New {clipLabel(clip, project)} clip at playhead
        </button>
      )}

      {clip && info ? (
        <div className="flex flex-col gap-3">
          {clip.effect === 'custom' ? (
            <div className="flex items-center justify-between gap-2">
              <p className="text-white text-sm font-semibold truncate">✎ {clipLabel(clip, project)} <span className="text-white/30 text-xs font-normal">· your animation</span></p>
              <button onClick={() => useAnimationsDialog.getState().show(clip.anim ?? null)} className="shrink-0 px-2 py-1 rounded-md border border-purple-500/40 bg-purple-500/15 text-purple-200 text-[10px] font-mono hover:bg-purple-500/25">Edit code</button>
            </div>
          ) : (
            <p className="text-white text-sm font-semibold">{info.label} <span className="text-white/30 text-xs font-normal">· {info.hint}</span></p>
          )}

          {!info.noColor && <div>
            <p className={label}>{clip.effect === 'custom' ? 'COLOUR 1 (r1 g1 b1)' : info.usesColor2 ? 'FROM COLOUR' : 'COLOUR'}</p>
            <div className="flex gap-1 flex-wrap items-center">
              <input type="color" value={clip.color} onFocus={checkpoint} onChange={(e) => updateClip(clip.id, { color: e.target.value })} className="w-8 h-6 bg-transparent cursor-pointer" aria-label="Colour" />
              {SWATCHES.map((c) => (
                <button key={c} onClick={() => change({ color: c })} className="w-5 h-5 rounded border border-white/20" style={{ background: c }} aria-label={c} />
              ))}
            </div>
          </div>}

          {info.usesColor2 && (
            <div>
              <p className={label}>{clip.effect === 'custom' ? 'COLOUR 2 (r2 g2 b2)' : 'TO COLOUR'}</p>
              <div className="flex gap-1 flex-wrap items-center">
                <input type="color" value={clip.color2} onFocus={checkpoint} onChange={(e) => updateClip(clip.id, { color2: e.target.value })} className="w-8 h-6 bg-transparent cursor-pointer" aria-label="Second colour" />
                {SWATCHES.map((c) => (
                  <button key={c} onClick={() => change({ color2: c })} className="w-5 h-5 rounded border border-white/20" style={{ background: c }} aria-label={c} />
                ))}
              </div>
            </div>
          )}

          {info.usesSpeed && (
            <div>
              <div className="flex justify-between"><p className={label}>SPEED</p><span className="text-white/40 text-[10px] font-mono">{Math.round(clip.speed)}</span></div>
              <input type="range" min={0} max={100} value={clip.speed} onPointerDown={checkpoint} onChange={(e) => updateClip(clip.id, { speed: Number(e.target.value) })} className="w-full accent-purple-500" />
            </div>
          )}

          <div>
            <p className={label}>ZONES</p>
            <div className="flex flex-wrap gap-1">
              <button
                onClick={() => change({ zones: [] })}
                className={`px-2 py-1 rounded text-[10px] border ${clip.zones.length === 0 ? 'bg-purple-500/30 border-purple-500/50 text-purple-100' : 'border-white/10 text-white/50'}`}
              >
                Whole costume
              </button>
              {zones.map((z) => {
                const on = clip.zones.includes(z.id)
                return (
                  <button
                    key={z.id}
                    onClick={() => change({ zones: on ? clip.zones.filter((id) => id !== z.id) : [...clip.zones, z.id] })}
                    className={`px-2 py-1 rounded text-[10px] border ${on ? 'bg-purple-500/30 border-purple-500/50 text-purple-100' : 'border-white/10 text-white/50'}`}
                  >
                    {z.name}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label>
              <p className={label}>START (s)</p>
              <input type="number" step={0.1} min={0} value={(clip.startMs / 1000).toFixed(1)} onFocus={checkpoint}
                onChange={(e) => updateClip(clip.id, { startMs: Math.max(0, Math.min(project.lengthMs - clip.durationMs, Number(e.target.value) * 1000)) })} className={input} />
            </label>
            <label>
              <p className={label}>LENGTH (s)</p>
              <input type="number" step={0.1} min={0.1} value={(clip.durationMs / 1000).toFixed(1)} onFocus={checkpoint}
                onChange={(e) => updateClip(clip.id, { durationMs: Math.max(100, Math.min(project.lengthMs - clip.startMs, Number(e.target.value) * 1000)) })} className={input} />
            </label>
          </div>

          <label>
            <p className={label}>TRACK</p>
            <select value={clip.track} onChange={(e) => change({ track: Number(e.target.value) })} className={input}>
              {tracks.map((t) => <option key={t} value={t}>{trackLabel(t)}</option>)}
            </select>
          </label>

          <div>
            <p className={label}>TRIM AT PLAYHEAD · {(timeMs / 1000).toFixed(1)}s</p>
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => trimClip(clip.id, 'start', timeMs)} disabled={!cuttable}
                title={`Trim start: the clip begins at the playhead, its end stays ( [ )${cutTitle}`}
                className="py-1.5 rounded-md bg-white/5 border border-white/10 text-white/70 text-xs hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed">⇤ Start</button>
              <button onClick={() => splitClip(clip.id, timeMs)} disabled={!cuttable}
                title={`Split: cut the clip in two at the playhead${cutTitle}`}
                className="py-1.5 rounded-md bg-white/5 border border-white/10 text-white/70 text-xs hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed">✂ Split</button>
              <button onClick={() => trimClip(clip.id, 'end', timeMs)} disabled={!cuttable}
                title={`Trim end: the clip ends at the playhead, its start stays ( ] )${cutTitle}`}
                className="py-1.5 rounded-md bg-white/5 border border-white/10 text-white/70 text-xs hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed">End ⇥</button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => duplicateClip(clip.id)} className="py-1.5 rounded-md bg-white/5 border border-white/10 text-white/60 text-xs hover:bg-white/10">Duplicate</button>
            <button onClick={() => deleteClip(clip.id)} className="py-1.5 rounded-md bg-red-500/15 border border-red-500/30 text-red-300 text-xs hover:bg-red-500/25">Delete</button>
          </div>

          {/* The hand-sweep look: the same clip travelling down the line of dancers */}
          {project.dancers > 1 && (
            <div className="rounded-md border border-white/10 p-2">
              <p className={label}>SPREAD ACROSS DANCERS</p>
              <div className="grid grid-cols-2 gap-2 mb-2">
                <select value={spreadOrder} onChange={(e) => setSpreadOrder(e.target.value as SpreadOrder)} className={input} aria-label="Spread order">
                  {SPREAD_ORDERS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
                <select value={spreadStep} onChange={(e) => setSpreadStep(Number(e.target.value))} className={input} aria-label="Delay between dancers">
                  {[50, 100, 150, 250, 400, 600].map((ms) => <option key={ms} value={ms}>{ms} ms apart</option>)}
                </select>
              </div>
              <button
                onClick={() => spreadClip(clip.id, spreadStep, spreadOrder)}
                className="w-full py-1.5 rounded-md bg-purple-500/20 border border-purple-500/40 text-purple-200 text-xs hover:bg-purple-500/30"
                title="Replace this clip with a copy on each dancer's track, each a little later"
              >
                ⇶ Spread over {project.dancers} dancers
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-white/40 text-xs">Select a clip to edit it, or pick an effect above to add one at the playhead. Double-click a track to add a clip there.</p>
          <label>
            <p className={label}>SHOW NAME</p>
            <input value={project.name} onChange={(e) => setProject({ name: e.target.value })} className={input} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label>
              <p className={label}>DANCERS</p>
              <input type="number" min={1} max={12} value={project.dancers} onChange={(e) => setProject({ dancers: Math.max(1, Math.min(12, Number(e.target.value) || 1)) })} className={input} />
            </label>
            <label>
              <p className={label}>LENGTH (s)</p>
              <input type="number" min={5} max={900} step={1} value={Math.round(project.lengthMs / 1000)} disabled={audioLoaded}
                title={audioLoaded ? 'Set by the music' : undefined}
                onChange={(e) => setProject({ lengthMs: Math.max(5, Math.min(900, Number(e.target.value) || 5)) * 1000 })} className={`${input} disabled:opacity-40`} />
            </label>
          </div>
          <p className="text-white/25 text-[10px] font-mono leading-relaxed">
            Shortcuts: Space play/pause · Del delete · Ctrl+D duplicate · [ / ] trim start / end to the playhead · Ctrl+Z / Ctrl+Shift+Z undo/redo · Home go to start
          </p>
        </div>
      )}
    </aside>
  )
}

const sec = (ms: number) => (ms / 1000).toFixed(1)
const toolBtn = 'py-1.5 rounded-md bg-white/5 border border-white/10 text-white/70 text-xs hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed'

/** The music selected on the timeline: where it plays, and cutting it like a clip. */
function MusicInspector({ timeMs, tools }: { timeMs: number; tools: MusicTools }) {
  const music = useShowStore((s) => s.project.music)
  const selectMusic = useShowStore((s) => s.selectMusic)
  const e = music ?? NO_EDIT
  const span = musicSpan(music, tools.songMs)
  const inside = timeMs > span.startMs && timeMs < span.endMs
  const why = inside ? '' : ' (move the playhead inside the music first)'
  const num = (v: string) => Math.max(0, Number(v) * 1000)

  return (
    <aside className="w-72 shrink-0 rounded-xl border border-cyan-500/30 bg-cyan-500/[0.04] p-3 overflow-y-auto" aria-label="Music">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <p className={label}>♪ MUSIC</p>
          <p className="text-cyan-200 text-xs truncate" title={tools.name}>{tools.name}</p>
          <p className="text-white/40 text-[10px] font-mono mt-0.5">plays {sec(span.startMs)} s → {sec(span.endMs)} s of the show · {sec(span.endMs - span.startMs)} s long</p>
        </div>
        <button onClick={() => selectMusic(false)} className="text-white/40 hover:text-white text-xs" title="Back to the effects (Esc)" aria-label="Close the music options">✕</button>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-3">
        <label>
          <p className={label}>START (S)</p>
          <input type="number" step="0.1" min={0} value={sec(e.startMs)} className={input}
            onChange={(ev) => tools.apply({ ...e, startMs: num(ev.target.value) })} title="Where the music starts on the show's timeline" />
        </label>
        <label>
          <p className={label}>CUT IN (S)</p>
          <input type="number" step="0.1" min={0} value={sec(e.inMs)} className={input}
            onChange={(ev) => { const inMs = num(ev.target.value); tools.apply({ ...e, inMs, startMs: Math.max(0, e.startMs + inMs - e.inMs) }) }}
            title="How much of the song's beginning is cut off (song time)" />
        </label>
        <label>
          <p className={label}>CUT OUT (S)</p>
          <input type="number" step="0.1" min={0} value={sec(e.outMs ?? tools.songMs)} className={input}
            onChange={(ev) => tools.apply({ ...e, outMs: num(ev.target.value) })} title="Where in the song it stops (song time)" />
        </label>
      </div>

      <p className={label}>CUT AT PLAYHEAD · {sec(timeMs)}s</p>
      <div className="grid grid-cols-3 gap-2 mb-3">
        <button disabled={!inside} className={toolBtn} onClick={() => tools.apply({ ...e, startMs: timeMs, inMs: songTime(music, timeMs) })}
          title={`Cut start: the music before the playhead is cut off; the rest stays where it is ( [ )${why}`}>⇤ Start</button>
        <button className={toolBtn} onClick={() => tools.apply({ ...e, startMs: timeMs })}
          title="Move the music so it starts at the playhead (or drag the waveform)">⇥ Starts here</button>
        <button disabled={!inside} className={toolBtn} onClick={() => tools.apply({ ...e, outMs: songTime(music, timeMs) })}
          title={`Cut end: the music stops at the playhead ( ] )${why}`}>End ⇥</button>
      </div>

      <button disabled={!isEdited(music)} className={`${toolBtn} w-full mb-3`} onClick={() => tools.apply(null)} title="Put the whole song back, starting at 0:00">⟲ Whole song from 0:00</button>

      <p className="text-white/35 text-[10px] leading-relaxed">
        Drag the waveform to move the music; drag its edges to cut. Ctrl+Z undoes. The light clips don&apos;t move with the music: check them after moving it.
      </p>
    </aside>
  )
}
