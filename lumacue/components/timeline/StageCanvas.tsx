'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { buildLayout, drawSilhouette } from '@/lib/show/body'
import type { CostumeLayout } from '@/lib/show/body'
import { frameMilliamps, renderDancer } from '@/lib/show/render'
import { CURRENT_LIMIT_MA } from '@/lib/show/checklist'
import { zonesForDancer } from '@/lib/show/model'
import { drawPropBoard } from '@/lib/show/props'
import type { ShowProject } from '@/lib/show/model'
import { benchPixelCount, benchPositions, benchVisibleColor, benchZoneLeds, compileBenchCues, renderBench } from '@/lib/show/bench'
import { useCostumeStore } from '@/store/useCostumeStore'
import { useDesignStore } from '@/store/useDesignStore'
import type { BenchCue, BenchOutput, Board } from '@/lib/show/bench'

/** Which firmware the Costume view shows: the Nano bench (5 mm LEDs or a strip) or the ESP32 suit (every segment, exact LED counts). */
export type CostumeView = BenchOutput | 'esp32'
const viewOutput = (v: CostumeView): BenchOutput => (v === 'esp32' ? 'strip' : v)
const viewBoard = (v: CostumeView): Board => (v === 'esp32' ? 'esp32' : 'nano')


interface Props {
  project: ShowProject
  layout: CostumeLayout
  timeMs: number
  view: 'all' | 'single'
  focusDancer: number
  brightness: number
  xray: boolean
  dark?: boolean                         // show every LED off (blackout / not started)
  /** Show what the bench costume firmware will light instead of the editor preview. */
  bench?: CostumeView | null
  onPickDancer?: (dancer: number) => void
}

function grid(n: number, view: 'all' | 'single') {
  if (view === 'single') return { cols: 1, rows: 1 }
  const cols = n <= 6 ? n : Math.ceil(n / 2)
  return { cols, rows: Math.ceil(n / cols) }
}

/**
 * Fills `f` the way the bench costume would light this layout: its first 3
 * zones are the firmware's zones A–C (a strip with the same zone sizes, or
 * one 5 mm LED per zone).
 */
function renderBenchFrame(cues: BenchCue[], output: BenchOutput, layout: CostumeLayout, zoneLeds: number[], pos: Uint8Array, t: number, px: Uint8Array, f: Float32Array, board: Board = 'nano') {
  renderBench(cues, t, output, px, zoneLeds, pos, board)
  f.fill(0)
  const sizes = benchZoneLeds(zoneLeds, board)
  layout.zones.slice(0, sizes.length).forEach((z, zi) => {
    const first = sizes.slice(0, zi).reduce((a, b) => a + b, 0)
    for (let i = 0; i < z.count; i++) {
      // Sizes match unless the strip had to be scaled down to fit (250 LEDs on the Nano, 1,500 on the ESP32).
      const p = output === 'strip' ? first + Math.min(sizes[zi] - 1, Math.floor((i * sizes[zi]) / z.count)) : zi
      if (output === 'strip' && sizes[zi] === 0) continue
      const [r, g, b] = benchVisibleColor(px[p * 3], px[p * 3 + 1], px[p * 3 + 2], output)
      const o = (z.start + i) * 3
      f[o] = r; f[o + 1] = g; f[o + 2] = b
    }
  })
}

/** A sketch on white paper (mostly light pixels): drawn inverted, light lines on the dark stage. */
function mostlyLight(img: HTMLImageElement) {
  try {
    const c = document.createElement('canvas')
    c.width = 16; c.height = 32
    const g = c.getContext('2d')
    if (!g) return false
    g.drawImage(img, 0, 0, 16, 32)
    const d = g.getImageData(0, 0, 16, 32).data
    let sum = 0
    for (let i = 0; i < d.length; i += 4) sum += (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255
    return sum / (d.length / 4) > 0.6
  } catch {
    return false
  }
}

/** The costume picture fitted into the figure's 100 × 200 box, dimmed so the LEDs stand out. */
function drawDesign(ctx: CanvasRenderingContext2D, img: HTMLImageElement, invert: boolean) {
  const k = Math.min(100 / img.naturalWidth, 200 / img.naturalHeight)
  const w = img.naturalWidth * k, h = img.naturalHeight * k
  ctx.save()
  ctx.globalAlpha = invert ? 0.45 : 0.32
  if (invert) ctx.filter = 'invert(1)'
  ctx.drawImage(img, (100 - w) / 2, (200 - h) / 2, w, h)
  ctx.restore()
}

export default function StageCanvas({ project, layout, timeMs, view, focusDancer, brightness, xray, dark = false, bench = null, onPickDancer }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const frame = useRef(new Float32Array(0))
  const [size, setSize] = useState({ w: 0, h: 0 })
  // The costume's own picture (Costume setup → Your design), drawn in place of the plain figure.
  const designFront = useDesignStore((s) => s.front)
  const [designImg, setDesignImg] = useState<{ img: HTMLImageElement; invert: boolean } | null>(null)
  useEffect(() => {
    if (!designFront) { const t = setTimeout(() => setDesignImg(null), 0); return () => clearTimeout(t) }
    const img = new Image()
    let live = true
    img.onload = () => { if (live) setDesignImg({ img, invert: mostlyLight(img) }) }
    img.src = designFront
    return () => { live = false }
  }, [designFront])
  const zoneIds = useMemo(() => layout.zones.map((z) => z.id), [layout])
  // Each dancer's costume as set up (their own LED counts where they differ from the shared setup).
  const costumeZones = useCostumeStore((s) => s.zones)
  const perDancer = useCostumeStore((s) => s.perDancer)
  const props = useCostumeStore((s) => s.props)
  const dancerZones = useMemo(() => Array.from({ length: project.dancers }, (_, d) => zonesForDancer(costumeZones, perDancer, d, props)), [project.dancers, costumeZones, perDancer, props])
  const layouts = useMemo(
    () => dancerZones.map((zs) => (zs === costumeZones && costumeZones.length === layout.zones.length ? layout : buildLayout(zs))),
    [dancerZones, costumeZones, layout],
  )
  const zoneLeds = useMemo(() => layouts.map((l) => l.zones.map((z) => z.count)), [layouts])
  // Compile once per show edit, not per frame.
  const benchCues = useMemo(
    () => (bench ? Array.from({ length: project.dancers }, (_, d) => compileBenchCues(project, props[d] ? dancerZones[d].map((z) => z.id) : zoneIds, d, viewOutput(bench), viewBoard(bench)).cues) : null),
    [bench, project, zoneIds, props, dancerZones],
  )
  const benchPx = useMemo(
    () => new Uint8Array(Math.max(0, ...zoneLeds.map((zl) => benchPixelCount(viewOutput(bench ?? 'strip'), zl, viewBoard(bench ?? 'strip')))) * 3),
    [bench, zoneLeds],
  )
  // LED positions on the body, as written into the firmware (PIX_POS) for the canvas effects.
  const benchPos = useMemo(() => dancerZones.map((zs) => benchPositions(viewOutput(bench ?? 'strip'), zs, viewBoard(bench ?? 'strip'))), [bench, dancerZones])
  const ledRange = useMemo(() => {
    const t = layouts.map((l) => l.total)
    return t.length ? [Math.min(...t), Math.max(...t)] : [layout.total, layout.total]
  }, [layouts, layout])

  useEffect(() => {
    const el = canvas.current?.parentElement
    if (!el) return
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const c = canvas.current
    if (!c || !size.w || !size.h) return
    const dpr = window.devicePixelRatio || 1
    if (c.width !== Math.round(size.w * dpr)) c.width = Math.round(size.w * dpr)
    if (c.height !== Math.round(size.h * dpr)) c.height = Math.round(size.h * dpr)
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    // Stage floor
    const bg = ctx.createRadialGradient(size.w / 2, size.h * 0.95, 10, size.w / 2, size.h * 0.95, size.w * 0.7)
    bg.addColorStop(0, '#15121f')
    bg.addColorStop(1, '#070709')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, size.w, size.h)

    const maxTotal = Math.max(layout.total, ...layouts.map((l) => l.total))
    if (frame.current.length < maxTotal * 3) frame.current = new Float32Array(maxTotal * 3)
    const f = frame.current
    const dancers = view === 'single' ? [Math.min(focusDancer, project.dancers - 1)] : Array.from({ length: project.dancers }, (_, i) => i)
    const { cols, rows } = grid(dancers.length, view)
    // The stage toolbar floats over the top of the canvas; the captions sit along the bottom.
    const TOP = 40, BOTTOM = bench ? 30 : 16
    const cellW = size.w / cols
    const cellH = Math.max(60, size.h - TOP - BOTTOM) / rows
    const s = Math.min(cellW / 115, (cellH - 22) / 205)
    let peak = 0

    dancers.forEach((d, k) => {
      const L = layouts[d] ?? layout
      f.fill(0)
      if (dark) { /* all off */ }
      else if (bench && benchCues) renderBenchFrame(benchCues[d], viewOutput(bench), L, zoneLeds[d] ?? [], benchPos[d], timeMs, benchPx, f, viewBoard(bench))
      else renderDancer(project, L, d, timeMs, f)
      const mA = frameMilliamps(f.subarray(0, L.total * 3), brightness)
      peak = Math.max(peak, mA)

      const cx = (k % cols) * cellW + cellW / 2
      const top = TOP + Math.floor(k / cols) * cellH

      ctx.save()
      ctx.translate(cx - 50 * s, top)
      ctx.scale(s, s)
      if (!xray) {
        if (props[d]) drawPropBoard(ctx, dancerZones[d])
        else if (designImg) drawDesign(ctx, designImg.img, designImg.invert)
        else drawSilhouette(ctx)
      }

      // Dark LEDs first, then lit ones added on top so overlaps glow.
      ctx.globalCompositeOperation = 'source-over'
      for (const z of L.zones) {
        for (let i = 0; i < z.count; i++) {
          const o = (z.start + i) * 3
          if (f[o] + f[o + 1] + f[o + 2] > 12) continue
          if (z.points[i].back && !xray) continue // the 2D view is the front; X-ray shows the back too
          ctx.fillStyle = xray ? (z.points[i].back ? '#2e2e3a' : '#3a3a48') : '#2a2a34'
          ctx.beginPath()
          ctx.arc(z.points[i].x, z.points[i].y, 0.9, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.globalCompositeOperation = 'lighter'
      for (const z of L.zones) {
        for (let i = 0; i < z.count; i++) {
          const o = (z.start + i) * 3
          const r = f[o], g = f[o + 1], b = f[o + 2]
          if (r + g + b <= 12) continue
          const { x, y, back } = z.points[i]
          // Back LEDs glow through faintly (lit fabric shows at the edges); X-ray shows them fully.
          if (back && !xray) {
            ctx.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},0.07)`
            ctx.beginPath()
            ctx.arc(x, y, 3, 0, Math.PI * 2)
            ctx.fill()
            continue
          }
          ctx.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},0.16)`
          ctx.beginPath()
          ctx.arc(x, y, 3.6, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = `rgb(${Math.min(255, r + 40) | 0},${Math.min(255, g + 40) | 0},${Math.min(255, b + 40) | 0})`
          ctx.beginPath()
          ctx.arc(x, y, 1.2, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.restore()

      ctx.globalCompositeOperation = 'source-over'
      ctx.font = '10px ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.fillStyle = d === focusDancer && view === 'all' ? '#d8b4fe' : 'rgba(255,255,255,0.45)'
      ctx.fillText(props[d] ? props[d].name : `Dancer ${d + 1}`, cx, top + 205 * s + 10)
      ctx.fillStyle = mA > CURRENT_LIMIT_MA ? '#f87171' : 'rgba(255,255,255,0.25)'
      ctx.fillText(ledRange[0] !== ledRange[1] ? `${L.total} LEDs · ${Math.round(mA)} mA` : `${Math.round(mA)} mA`, cx, top + 205 * s + 21)
    })

    ctx.textAlign = 'left'
    ctx.font = '10px ui-monospace, monospace'
    ctx.fillStyle = peak > CURRENT_LIMIT_MA ? '#f87171' : 'rgba(255,255,255,0.35)'
    ctx.fillText(`${ledRange[0] === ledRange[1] ? ledRange[0] : `${ledRange[0]}–${ledRange[1]}`} LEDs/costume · peak draw now ≈ ${Math.round(peak)} mA at ${brightness}% cap`, 10, bench ? size.h - 20 : size.h - 6)
    if (bench) {
      // Counts of the dancer in focus (they can differ per dancer).
      const fd = Math.max(0, Math.min(focusDancer, project.dancers - 1))
      const zl = zoneLeds[fd] ?? []
      const who = ledRange[0] !== ledRange[1] ? `Dancer ${fd + 1}: ` : ''
      ctx.fillStyle = '#fde68a'
      ctx.fillText(bench === 'esp32'
        ? `COSTUME VIEW · what the ESP32 firmware lights: ${who}${benchZoneLeds(zl, 'esp32').length} segments, ${benchZoneLeds(zl, 'esp32').reduce((a, b) => a + b, 0)} LEDs (${benchZoneLeds(zl, 'esp32').join('/')})`
        : `COSTUME VIEW · what the bench firmware lights (${bench === '5mm' ? '5 mm red/green LEDs, 1 per zone' : `WS2812B, zones ${benchZoneLeds(zl).join('/')} LEDs`}; zones after the 3rd stay dark)`, 10, size.h - 8)
    }
  }, [project, layout, layouts, ledRange, timeMs, view, focusDancer, brightness, xray, dark, size, bench, benchCues, benchPx, zoneLeds, benchPos, designImg, props, dancerZones])

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (view === 'single' || !onPickDancer) return
    const rect = e.currentTarget.getBoundingClientRect()
    const { cols, rows } = grid(project.dancers, view)
    const col = Math.floor(((e.clientX - rect.left) / rect.width) * cols)
    const row = Math.floor(((e.clientY - rect.top) / rect.height) * rows)
    const d = row * cols + col
    if (d >= 0 && d < project.dancers) onPickDancer(d)
  }

  return (
    <canvas
      ref={canvas}
      onClick={handleClick}
      className={`absolute inset-0 w-full h-full ${onPickDancer ? 'cursor-pointer' : ''}`}
      style={{ width: size.w, height: size.h }}
      aria-label="Digital twin of the costumes, showing simulated LEDs"
    />
  )
}
