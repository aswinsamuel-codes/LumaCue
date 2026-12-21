'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { compileAnimation, LIBRARY, LIBRARY_KINDS, MAX_ANIMATIONS, isLineWide, shortAnimName, type AnimInput, type LibraryKind } from '@/lib/show/animation'
import { buildLayout, type CostumeLayout } from '@/lib/show/body'
import { ALL_DANCERS, trackLabel, zonesForDancer } from '@/lib/show/model'
import { hexToRgb } from '@/lib/show/render'
import { useShowStore } from '@/store/useShowStore'
import { useCostumeStore } from '@/store/useCostumeStore'

const btn = 'px-2.5 py-1.5 rounded-md border text-[11px] font-mono transition-all disabled:opacity-30 disabled:cursor-not-allowed'
const btnIdle = `${btn} bg-white/5 border-white/10 text-white/60 hover:bg-white/10 hover:text-white`
const btnMain = `${btn} bg-purple-500/25 border-purple-500/50 text-purple-100 hover:bg-purple-500/35`

/**
 * 📚 The ready-made animations, always there: pick one, watch it play on every
 * dancer of the line at once, then add it to the show or straight onto the
 * timeline. Added ones can be changed like any animation of the show.
 */
export default function AnimationLibrary({ timeMs, onOpen, onAdded }: {
  timeMs: number
  /** Open a show animation in the code editor. */
  onOpen: (id: string) => void
  /** A clip went onto the timeline (the dialog closes). */
  onAdded: () => void
}) {
  const { project, selectedTrack, addAnimation, addClip } = useShowStore()
  const anims = useMemo(() => project.animations ?? [], [project.animations])
  const [kind, setKind] = useState<LibraryKind>('cyber')
  const items = LIBRARY.filter((a) => a.kind === kind)
  const [pick, setPick] = useState(items[0].name)
  const item = LIBRARY.find((a) => a.name === pick) ?? items[0]
  const inShow = (name: string) => anims.find((a) => a.name.toLowerCase() === name.toLowerCase())
  const added = inShow(item.name)
  const room = MAX_ANIMATIONS - anims.length
  const missing = items.filter((a) => !inShow(a.name))

  const ensure = () => added?.id ?? addAnimation(item.name, item.code)
  const track = isLineWide(item.code) ? ALL_DANCERS : selectedTrack

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex flex-wrap items-center gap-1.5 mb-2" role="tablist" aria-label="Animation groups">
        {LIBRARY_KINDS.map((k) => (
          <button key={k.id} role="tab" aria-selected={k.id === kind} className={k.id === kind ? btnMain : btnIdle}
            onClick={() => { setKind(k.id); setPick(LIBRARY.find((a) => a.kind === k.id)!.name) }}>
            {k.label} <span className="text-white/40">{LIBRARY.filter((a) => a.kind === k.id).length}</span>
          </button>
        ))}
      </div>
      <p className="text-white/40 text-[11px] mb-3">{LIBRARY_KINDS.find((k) => k.id === kind)!.help}.</p>

      <div className="flex flex-col lg:flex-row gap-4 flex-1 min-h-0">
        <ul className="lg:w-60 shrink-0 overflow-y-auto flex flex-col gap-1 max-h-48 lg:max-h-none" aria-label="Ready-made animations">
          {items.map((a) => (
            <li key={a.name}>
              <button onClick={() => setPick(a.name)}
                className={`w-full text-left px-2.5 py-1.5 rounded-md border text-xs ${a.name === item.name ? 'bg-purple-500/20 border-purple-500/50 text-white' : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'}`}>
                {shortAnimName(a.name)}
                {inShow(a.name) && <span className="ml-1.5 text-emerald-300/80 text-[10px]">✓ in show</span>}
              </button>
            </li>
          ))}
        </ul>

        <div className="flex-1 min-w-0 flex flex-col gap-2 overflow-y-auto">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-white text-sm font-semibold">{item.name}</span>
            <span className="text-white/45 text-[11px]">{item.code.split('\n')[0].replace(/^\/\/\s*/, '')}</span>
          </div>
          <div className="flex flex-wrap gap-1.5 [&>button]:whitespace-nowrap">
            <button className={btnMain} disabled={!added && room <= 0}
              title={`Adds a clip of it to ${trackLabel(track)} at the playhead (and the animation to this show)${track !== selectedTrack ? ': it plays across the whole line' : ''}`}
              onClick={() => { const id = ensure(); if (id) { addClip(track, timeMs, 'custom', id); onAdded() } }}>
              + Add to timeline · {trackLabel(track)} @ {(timeMs / 1000).toFixed(1)} s
            </button>
            {added
              ? <button className={btnIdle} onClick={() => onOpen(added.id)}>✓ In this show · open its code</button>
              : <button className={btnIdle} disabled={room <= 0} onClick={() => { const id = ensure(); if (id) onOpen(id) }}>+ Add to show and edit its code</button>}
            <button className={`${btnIdle} ml-auto`} disabled={!missing.length || room <= 0}
              title={room < missing.length ? `A show can hold ${MAX_ANIMATIONS} animations: ${room} more fit` : undefined}
              onClick={() => { for (const a of missing.slice(0, room)) addAnimation(a.name, a.code) }}>
              {missing.length ? `+ Add all ${Math.min(missing.length, room)} in this group to the show` : '✓ All of this group are in the show'}
            </button>
          </div>
          <StagePreview code={item.code} />
          {room <= 0 && !added && <p className="text-yellow-300/80 text-[11px] font-mono">This show already has {MAX_ANIMATIONS} animations: delete one to add more.</p>}
          <p className="text-white/30 text-[11px]">
            Colours 1 and 2 and the speed come from the clip, so you can recolour it on the timeline. Stage and cyberpunk ones follow the dancers&apos; numbers:
            Dancer 1 at the audience&apos;s left. Beat ones fit a one-bar clip.
          </p>
        </div>
      </div>
    </div>
  )
}

/** The animation on every dancer of the line at once, LEDs at their places on the body. */
function StagePreview({ code }: { code: string }) {
  const dancers = Math.max(1, useShowStore((s) => s.project.dancers))
  const zones = useCostumeStore((s) => s.zones)
  const perDancer = useCostumeStore((s) => s.perDancer)
  const props = useCostumeStore((s) => s.props)
  const layouts = useMemo<CostumeLayout[]>(
    () => Array.from({ length: dancers }, (_, d) => buildLayout(zonesForDancer(zones, perDancer, d, props))),
    [dancers, zones, perDancer, props])
  const [c1, setC1] = useState('#FF00AA')
  const [c2, setC2] = useState('#00F0FF')
  const [speed, setSpeed] = useState(50)
  const [durS, setDurS] = useState(4)
  const settings = useRef({ c1, c2, speed, durS })
  useEffect(() => { settings.current = { c1, c2, speed, durS } }, [c1, c2, speed, durS])
  const canvas = useRef<HTMLCanvasElement>(null)
  const W = 720, H = 200

  useEffect(() => {
    const fn = compileAnimation(code)
    const ctx = canvas.current?.getContext('2d')
    if (!ctx || !fn) return
    let raf = 0
    const t0 = performance.now()
    const rgb = [0, 0, 0]
    const inp: AnimInput = { i: 0, n: 0, seg: 0, t: 0, dur: 0, x: 0, y: 0, speed: 0, c1: [0, 0, 0], c2: [0, 0, 0], dancer: 0, dancers }
    const slot = W / dancers
    const scale = Math.min((slot * 0.8) / 100, (H - 16) / 200)
    const draw = () => {
      const s = settings.current
      const dur = s.durS * 1000
      inp.t = (performance.now() - t0) % dur; inp.dur = dur; inp.speed = s.speed
      inp.c1 = hexToRgb(s.c1); inp.c2 = hexToRgb(s.c2)
      ctx.fillStyle = '#050508'
      ctx.fillRect(0, 0, W, H)
      const dot = Math.max(2, Math.min(4, scale * 3))
      layouts.forEach((layout, d) => {
        inp.dancer = d
        const ox = d * slot + (slot - 100 * scale) / 2, oy = 8
        ctx.fillStyle = 'rgba(255,255,255,0.25)'
        ctx.font = '10px ui-monospace, monospace'
        ctx.fillText(`D${d + 1}`, d * slot + 4, H - 4)
        layout.zones.forEach((z, seg) => {
          inp.seg = seg; inp.n = z.count
          for (let i = 0; i < z.count; i++) {
            const p = z.points[i]
            if (!p) continue
            inp.i = i
            inp.x = Math.max(0, Math.min(255, Math.round((p.x / 100) * 255)))
            inp.y = Math.max(0, Math.min(255, Math.round((p.y / 200) * 255)))
            rgb[0] = 0; rgb[1] = 0; rgb[2] = 0
            fn(inp, rgb)
            if (rgb[0] + rgb[1] + rgb[2] < 6) { ctx.fillStyle = '#23232e' } else { ctx.fillStyle = `rgb(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0})` }
            ctx.fillRect(ox + p.x * scale - dot / 2, oy + p.y * scale - dot / 2, dot, dot)
          }
        })
      })
      raf = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [code, layouts, dancers])

  return (
    <div className="rounded-md border border-white/10 bg-black/40 p-2.5">
      <p className="text-white/30 text-[10px] font-mono tracking-widest mb-1">PREVIEW · ALL {dancers} DANCER{dancers === 1 ? '' : 'S'}, AUDIENCE VIEW</p>
      <canvas ref={canvas} width={W} height={H} className="w-full rounded" aria-label="Animation preview on every dancer" />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-[10px] text-white/40 font-mono">
        <label className="flex items-center gap-1.5">COLOUR 1 <input type="color" value={c1} onChange={(e) => setC1(e.target.value.toUpperCase())} className="w-7 h-5 bg-transparent" /></label>
        <label className="flex items-center gap-1.5">COLOUR 2 <input type="color" value={c2} onChange={(e) => setC2(e.target.value.toUpperCase())} className="w-7 h-5 bg-transparent" /></label>
        <label className="flex items-center gap-1.5">SPEED <input type="range" min={0} max={100} value={speed} onChange={(e) => setSpeed(+e.target.value)} /> {speed}</label>
        <label className="flex items-center gap-1.5">CLIP <input type="range" min={1} max={20} value={durS} onChange={(e) => setDurS(+e.target.value)} /> {durS} s, looping</label>
      </div>
    </div>
  )
}
