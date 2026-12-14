'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { clampEdit, MIN_MUSIC_MS, musicSpan, NO_EDIT } from '@/lib/show/music-edit'
import type { MusicEdit } from '@/lib/show/music-edit'
import { ALL_DANCERS, EFFECT_BY_ID, clipLabel, formatShowTime, trackLabel } from '@/lib/show/model'
import { useCostumeStore } from '@/store/useCostumeStore'
import { useRemoveDancer } from '@/lib/show/use-remove-dancer'
import type { Clip } from '@/lib/show/model'
import type { AudioAnalysis } from '@/lib/show/analyze'
import { useShowStore } from '@/store/useShowStore'

const HEADER_W = 140
const ROW_H = 34
const MIN_CLIP_MS = 100
const AUDIO_H = 40

export type SnapMode = 'off' | 'grid' | 'beat'

const SECTION_COLORS = { low: '#3b82f6', mid: '#a855f7', high: '#ec4899' }

function nearest(sorted: number[], x: number) {
  let lo = 0, hi = sorted.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (sorted[mid] < x) lo = mid + 1
    else hi = mid
  }
  const a = sorted[lo], b = sorted[lo - 1]
  return b !== undefined && Math.abs(b - x) < Math.abs(a - x) ? b : a
}

interface Props {
  timeMs: number
  pxPerSec: number
  snap: SnapMode
  analysis: AudioAnalysis | null
  following: boolean
  peaks: Float32Array | null
  peaksMs: number
  audioName: string | null
  /** Where the music sits on the timeline (moved or cut), and how to change it. */
  music?: MusicEdit
  onMusic?: (next: MusicEdit) => void
  onSeek: (ms: number) => void
  /** Open a dancer's costume setup (their LED counts and pins). */
  onDancerSetup?: (dancer: number) => void
}

function tickStep(pxPerSec: number) {
  for (const s of [0.5, 1, 2, 5, 10, 30, 60]) if (s * pxPerSec >= 70) return s
  return 120
}

function clipBackground(c: Clip) {
  if (c.effect === 'rainbow') return 'linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)'
  if (c.effect === 'blackout') return 'repeating-linear-gradient(45deg,#1a1a1a 0 6px,#262626 6px 12px)'
  if (c.effect === 'custom') return `repeating-linear-gradient(135deg,${c.color} 0 6px,${c.color2} 6px 12px)`
  if (c.effect === 'fade') return `linear-gradient(90deg,${c.color},${c.color2})`
  if (c.effect === 'strobe') return `repeating-linear-gradient(90deg,${c.color} 0 5px,#111 5px 10px)`
  if (c.effect === 'wipe') return `linear-gradient(90deg,#111,${c.color})`
  if (c.effect === 'chase' || c.effect === 'twinkle') return `repeating-linear-gradient(90deg,${c.color}cc 0 3px,#111 3px 9px)`
  return c.color
}

/** Mirrored waveform as an SVG path, downsampled so long songs stay light. */
function waveformPath(peaks: Float32Array, points: number) {
  const n = Math.min(points, peaks.length)
  const per = peaks.length / n
  const top: string[] = []
  const bottom: string[] = []
  for (let i = 0; i < n; i++) {
    let m = 0
    for (let j = Math.floor(i * per); j < Math.floor((i + 1) * per); j++) m = Math.max(m, peaks[j])
    const h = Math.min(1, m) * 48
    top.push(`${i},${50 - h}`)
    bottom.unshift(`${i},${50 + h}`)
  }
  return { d: `M0,50 L${top.join(' L')} L${bottom.join(' L')} Z`, n }
}

export default function Timeline({ timeMs, pxPerSec, snap, analysis, following, peaks, peaksMs, audioName, music, onMusic, onSeek, onDancerSetup }: Props) {
  // Prop performers (logo, 40…) are named on their rows.
  const props = useCostumeStore((s) => s.props)
  const { project, selectedClipId, selectedTrack, selectClip, selectTrack, addClip, updateClip, checkpoint, musicSelected, selectMusic } = useShowStore()
  const removeDancer = useRemoveDancer()
  const scroller = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: string; mode: 'move' | 'l' | 'r'; x: number; y: number; startMs: number; durationMs: number; trackIdx: number; moved: boolean } | null>(null)

  const pps = pxPerSec / 1000
  const contentW = Math.max(200, project.lengthMs * pps)
  const tracks = useMemo(() => [ALL_DANCERS, ...Array.from({ length: project.dancers }, (_, i) => i)], [project.dancers])
  const snapMs = (ms: number) => {
    if (snap === 'beat' && analysis?.beats.length) return Math.round(nearest(analysis.beats, ms))
    return snap === 'off' ? Math.round(ms) : Math.round(ms / 100) * 100
  }
  const showBeats = !!analysis && analysis.beatMs * pps >= 6
  const step = tickStep(pxPerSec)
  const wave = useMemo(() => (peaks ? waveformPath(peaks, 4000) : null), [peaks])

  // Keep the playhead in view while playing.
  useEffect(() => {
    const el = scroller.current
    if (!el || !following) return
    const x = timeMs * pps
    const visible = el.clientWidth - HEADER_W
    if (x < el.scrollLeft || x > el.scrollLeft + visible - 60) el.scrollLeft = Math.max(0, x - 80)
  }, [timeMs, pps, following])

  // ---- Ruler scrubbing ----
  const seekFromEvent = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    onSeek(snapMs((e.clientX - rect.left) / pps))
  }

  // ---- Clip drag / resize ----
  const onClipDown = (e: React.PointerEvent<HTMLDivElement>, c: Clip) => {
    e.stopPropagation()
    selectClip(c.id)
    const handle = (e.target as HTMLElement).dataset.handle as 'l' | 'r' | undefined
    drag.current = { id: c.id, mode: handle ?? 'move', x: e.clientX, y: e.clientY, startMs: c.startMs, durationMs: c.durationMs, trackIdx: tracks.indexOf(c.track), moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onClipMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const dms = (e.clientX - d.x) / pps
    if (!d.moved) {
      if (Math.abs(e.clientX - d.x) < 3 && Math.abs(e.clientY - d.y) < 3) return
      d.moved = true
      checkpoint()
    }
    const end = d.startMs + d.durationMs
    if (d.mode === 'move') {
      const startMs = Math.max(0, Math.min(project.lengthMs - d.durationMs, snapMs(d.startMs + dms)))
      const idx = Math.max(0, Math.min(tracks.length - 1, d.trackIdx + Math.round((e.clientY - d.y) / ROW_H)))
      updateClip(d.id, { startMs, track: tracks[idx] })
    } else if (d.mode === 'l') {
      const startMs = Math.max(0, Math.min(end - MIN_CLIP_MS, snapMs(d.startMs + dms)))
      updateClip(d.id, { startMs, durationMs: end - startMs })
    } else {
      const durationMs = Math.max(MIN_CLIP_MS, Math.min(project.lengthMs - d.startMs, snapMs(d.durationMs + dms)))
      updateClip(d.id, { durationMs })
    }
  }

  const onClipUp = () => { drag.current = null }

  return (
    <div ref={scroller} className="relative flex-1 min-h-0 overflow-auto rounded-xl border border-white/10 bg-black/30 select-none">
      <div className="relative" style={{ width: HEADER_W + contentW }}>
        {/* Ruler */}
        <div className="sticky top-0 z-20 flex h-6 bg-[#0d0d10] border-b border-white/10">
          <div className="sticky left-0 z-30 shrink-0 bg-[#0d0d10] border-r border-white/10 px-2 text-[10px] font-mono text-white/30 leading-6" style={{ width: HEADER_W }}>
            {formatShowTime(timeMs)}
          </div>
          <div className="relative cursor-ew-resize" style={{ width: contentW }}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); seekFromEvent(e) }}
            onPointerMove={(e) => { if (e.buttons & 1) seekFromEvent(e) }}
          >
            {/* Sections as bands behind the time labels */}
            {project.sections?.map((s, i) => (
              <div key={s.id} className="absolute bottom-0 h-2.5 border-l border-amber-300/60 overflow-hidden pointer-events-none"
                style={{ left: s.startMs * pps, width: Math.max(2, (s.endMs - s.startMs) * pps), background: i % 2 ? 'rgba(251,191,36,0.18)' : 'rgba(251,191,36,0.30)' }}
                title={s.name}>
                <span className="absolute left-1 -top-px text-[8px] leading-[10px] font-mono text-amber-100/90 whitespace-nowrap">§ {s.name}</span>
              </div>
            ))}
            {Array.from({ length: Math.floor(project.lengthMs / 1000 / step) + 1 }, (_, i) => (
              <div key={i} className="absolute top-0 bottom-0 border-l border-white/15" style={{ left: i * step * pxPerSec }}>
                <span className="absolute left-1 top-1 text-[9px] font-mono text-white/35 whitespace-nowrap">{formatShowTime(i * step * 1000)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Audio */}
        <div className="flex border-b border-white/10" style={{ height: AUDIO_H }}>
          <div className="sticky left-0 z-10 shrink-0 bg-[#0d0d10] border-r border-white/10 px-2 flex flex-col justify-center text-[10px] font-mono text-cyan-300/60 overflow-hidden" style={{ width: HEADER_W }} title={audioName ?? undefined}>
            <span className="truncate">♪ {audioName ?? 'No music loaded'}</span>
            {analysis && <span className="text-white/40">≈ {analysis.bpm.toFixed(1)} BPM</span>}
          </div>
          <div className="relative" style={{ width: contentW }}>
            {analysis && (
              <>
                {/* Energy sections along the bottom of the waveform */}
                {analysis.sections.map((s, i) => (
                  <div key={i} className="absolute bottom-0 h-1.5" title={`${s.level} energy${s.drop ? ' · drop' : ''}`}
                    style={{ left: s.startMs * pps, width: (s.endMs - s.startMs) * pps, background: SECTION_COLORS[s.level], opacity: 0.7 }} />
                ))}
                {analysis.sections.filter((s) => s.drop).map((s, i) => (
                  <span key={i} className="absolute top-0.5 text-[9px] font-mono text-pink-300 pointer-events-none" style={{ left: s.startMs * pps + 2 }}>▼ DROP</span>
                ))}
              </>
            )}
            {wave && (
              <MusicBar wave={wave} songMs={peaksMs} pps={pps} music={music} onMusic={onMusic}
                selected={musicSelected} onSelect={() => selectMusic(true)}
                snap={(ms) => (snap === 'off' ? Math.round(ms) : Math.round(ms / 100) * 100)} />
            )}
          </div>
        </div>

        {/* Beat grid behind the clips: bars brighter than beats */}
        {showBeats && analysis && (
          <svg className="absolute pointer-events-none" style={{ left: HEADER_W, top: 24 + AUDIO_H, width: contentW, height: tracks.length * ROW_H }} aria-hidden>
            {analysis.beats.map((b, i) => (
              <line key={i} x1={b * pps} x2={b * pps} y1={0} y2="100%" stroke="#ffffff" strokeOpacity={0.05} />
            ))}
            {analysis.downbeats.map((b, i) => (
              <line key={`d${i}`} x1={b * pps} x2={b * pps} y1={0} y2="100%" stroke="#a855f7" strokeOpacity={0.25} />
            ))}
          </svg>
        )}

        {/* Tracks */}
        {tracks.map((track) => {
          const selected = track === selectedTrack
          return (
            <div key={track} className={`flex border-b border-white/5 ${track === ALL_DANCERS ? 'bg-purple-500/[0.04]' : ''}`} style={{ height: ROW_H }}>
              <div
                className={`sticky left-0 z-10 shrink-0 flex items-stretch border-r border-white/10 ${selected ? 'bg-purple-500/20 text-purple-200' : 'bg-[#0d0d10] text-white/50'}`}
                style={{ width: HEADER_W }}
              >
                <button
                  onClick={() => { selectTrack(track); selectClip(null) }}
                  className="flex-1 min-w-0 text-left px-2 text-[11px] font-mono truncate hover:text-white/80"
                >
                  {track === ALL_DANCERS ? '★ ' : ''}{trackLabel(track, props)}
                </button>
                {track !== ALL_DANCERS && onDancerSetup && (
                  <button
                    onClick={() => { selectTrack(track); onDancerSetup(track) }}
                    className="px-1.5 text-[11px] text-white/30 hover:text-purple-200"
                    title={`${trackLabel(track, props)}'s costume: LED count and GPIO pin of each segment`}
                    aria-label={`${trackLabel(track, props)} costume setup`}
                  >
                    ⚙
                  </button>
                )}
                {track !== ALL_DANCERS && project.dancers > 1 && (
                  <button
                    onClick={() => { void removeDancer(track) }}
                    className="px-1.5 text-[11px] text-white/25 hover:text-red-300"
                    title={`Remove ${trackLabel(track, props)} from the show`}
                    aria-label={`Remove ${trackLabel(track, props)}`}
                  >
                    ✕
                  </button>
                )}
              </div>
              <div
                className="relative"
                style={{ width: contentW }}
                onPointerDown={() => { selectTrack(track); selectClip(null) }}
                onDoubleClick={(e) => addClip(track, snapMs((e.clientX - e.currentTarget.getBoundingClientRect().left) / pps))}
                title="Double-click to add a clip"
              >
                {project.clips.filter((c) => c.track === track).map((c) => (
                  <div
                    key={c.id}
                    onPointerDown={(e) => onClipDown(e, c)}
                    onPointerMove={onClipMove}
                    onPointerUp={onClipUp}
                    onPointerCancel={onClipUp}
                    onDoubleClick={(e) => e.stopPropagation()}
                    className={`absolute top-1 bottom-1 rounded-md overflow-hidden cursor-grab active:cursor-grabbing ${c.id === selectedClipId ? 'ring-2 ring-white z-10' : 'ring-1 ring-black/60'}`}
                    style={{ left: c.startMs * pps, width: Math.max(4, c.durationMs * pps), background: clipBackground(c) }}
                    title={`${clipLabel(c, project)} · ${(c.durationMs / 1000).toFixed(1)} s`}
                  >
                    <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold text-white whitespace-nowrap [text-shadow:0_0_3px_#000,0_0_2px_#000] pointer-events-none">
                      {c.effect === 'custom' ? clipLabel(c, project) : EFFECT_BY_ID[c.effect].short} {(c.durationMs / 1000).toFixed(1)}s
                    </span>
                    <div data-handle="l" className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/50" />
                    <div data-handle="r" className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/50" />
                  </div>
                ))}
              </div>
            </div>
          )
        })}

        {/* Playhead */}
        <div className="absolute top-0 bottom-0 w-px bg-red-500 z-20 pointer-events-none" style={{ left: HEADER_W + timeMs * pps }}>
          <div className="absolute -top-0 -left-1.5 w-3 h-3 bg-red-500 rotate-45 -translate-y-1/2" />
        </div>
      </div>
    </div>
  )
}

/**
 * The song's waveform where it plays on the timeline: drag it to move the
 * music, drag an edge to cut the start or the end. One undo step per drag.
 */
function MusicBar({ wave, songMs, pps, music, onMusic, snap, selected, onSelect }: {
  selected: boolean
  onSelect: () => void
  wave: { d: string; n: number }
  songMs: number
  pps: number
  music?: MusicEdit
  onMusic?: (next: MusicEdit) => void
  snap: (ms: number) => number
}) {
  const [draft, setDraft] = useState<MusicEdit | null>(null)
  const drag = useRef<{ mode: 'move' | 'l' | 'r'; x: number; from: MusicEdit } | null>(null)
  const s = musicSpan(draft ?? music, songMs)

  const down = (e: ReactPointerEvent, mode: 'move' | 'l' | 'r') => {
    if (!onMusic || e.button !== 0) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    onSelect()
    drag.current = { mode, x: e.clientX, from: music ?? NO_EDIT }
  }
  const move = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d) return
    const dm = (e.clientX - d.x) / pps
    const f = d.from
    const out = f.outMs ?? songMs
    let next: MusicEdit
    if (d.mode === 'move') next = { ...f, startMs: snap(f.startMs + dm) }
    else if (d.mode === 'l') {
      // Cutting the start: the rest of the song stays where it was on the timeline.
      const shift = Math.max(-f.inMs, -f.startMs, Math.min(out - MIN_MUSIC_MS - f.inMs, snap(f.startMs + dm) - f.startMs))
      next = { ...f, startMs: f.startMs + shift, inMs: f.inMs + shift }
    } else next = { ...f, outMs: Math.max(f.inMs + MIN_MUSIC_MS, Math.min(songMs, snap(f.startMs + (out - f.inMs) + dm) - f.startMs + f.inMs)) }
    setDraft(clampEdit(next, songMs))
  }
  const up = () => {
    if (drag.current && draft && onMusic) onMusic(draft)
    drag.current = null
    setDraft(null)
  }

  const edge = 'absolute top-0 h-full w-2 cursor-ew-resize bg-cyan-300/30 hover:bg-cyan-300/70 z-[1]'
  return (
    <div className="absolute top-0 h-full group" style={{ left: s.startMs * pps, width: Math.max(2, (s.endMs - s.startMs) * pps) }}
      onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div
        className={`absolute inset-0 overflow-hidden rounded-sm border ${selected ? 'border-cyan-300 bg-cyan-400/[0.12] ring-1 ring-cyan-300/60' : 'border-cyan-400/25 bg-cyan-400/[0.05]'} ${onMusic ? 'cursor-grab active:cursor-grabbing' : ''}`}
        onPointerDown={(e) => down(e, 'move')}
        title={onMusic ? 'Music: click to select it (cut options in the side panel) · drag to move it · drag an edge to cut' : undefined}
      >
        <svg className="absolute top-0 h-full pointer-events-none" style={{ left: -s.inMs * pps, width: songMs * pps }} viewBox={`0 0 ${wave.n} 100`} preserveAspectRatio="none" aria-hidden>
          <path d={wave.d} fill="#22d3ee" fillOpacity={0.35} />
        </svg>
      </div>
      {onMusic && <>
        <div className={`${edge} left-0 rounded-l-sm`} onPointerDown={(e) => down(e, 'l')} title="Drag to cut the start of the music" aria-label="Cut the start of the music" />
        <div className={`${edge} right-0 rounded-r-sm`} onPointerDown={(e) => down(e, 'r')} title="Drag to cut the end of the music" aria-label="Cut the end of the music" />
      </>}
      {draft && (
        <span className="absolute -top-0.5 left-1 text-[9px] font-mono text-cyan-100 pointer-events-none whitespace-nowrap">
          {formatShowTime(s.startMs)} → {formatShowTime(s.endMs)}
        </span>
      )}
    </div>
  )
}
