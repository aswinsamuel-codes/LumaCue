/**
 * Turns a show into LED colours at a moment in time. The digital twin draws
 * exactly what this returns, and the costume firmware will run the same rules.
 */
import type { CostumeLayout, Pt } from '@/lib/show/body'
import { bandLevel, canvasCoord, isCanvasEffect, toCanvas } from '@/lib/show/canvas'
import { ALL_DANCERS, darkZonesAt } from '@/lib/show/model'
import type { Clip, ShowProject } from '@/lib/show/model'
import { compileAnimation } from '@/lib/show/animation'
import type { AnimInput } from '@/lib/show/animation'

type RGB = [number, number, number]

const rgbCache = new Map<string, RGB>()
export function hexToRgb(hex: string): RGB {
  let c = rgbCache.get(hex)
  if (!c) {
    const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16) || 0
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    rgbCache.set(hex, c)
  }
  return c
}

/** Speed 0–100 → 0.25–8 Hz, on a log scale so the slider feels even. */
export function speedHz(speed: number) {
  return 0.25 * 2 ** ((speed / 100) * 5)
}

function hsv(h: number, s: number, v: number): RGB {
  const i = Math.floor(h * 6), f = h * 6 - i
  const P = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s)
  const [r, g, b] = [[v, t, P], [q, v, P], [P, v, t], [P, q, v], [t, P, v], [v, P, q]][((i % 6) + 6) % 6]
  return [r * 255, g * 255, b * 255]
}

function rand(a: number, b: number) {
  let h = (a * 374761393 + b * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Lap time of a moving effect (chase, canvas effects): ms for one pass. */
export function lapMs(speed: number) {
  return 2000 / speedHz(speed)
}

/**
 * Colour and opacity of LED `i` (of `n` in the zone, at position `pos` on the
 * body) for one clip. tl = ms since the clip started. Writes into out[0..3]
 * (r, g, b, alpha).
 */
function evalEffect(c: Clip, tl: number, i: number, n: number, pos: Pt | undefined, out: Float32Array) {
  if (isCanvasEffect(c.effect)) {
    // Same integer maths as the firmware: the band blends over what's below.
    const [r, g, b] = hexToRgb(c.color)
    const [x, y] = pos ? toCanvas(pos) : [128, 128]
    const k = bandLevel(Math.max(0, Math.floor(tl)), Math.round(lapMs(c.speed)), canvasCoord(c.effect, x, y))
    out[0] = r; out[1] = g; out[2] = b; out[3] = k / 255
    return
  }
  const [r, g, b] = hexToRgb(c.color)
  const hz = speedHz(c.speed)
  const t = tl / 1000
  let k = 1   // brightness 0..1
  let a = 1   // opacity 0..1
  let col: RGB = [r, g, b]

  switch (c.effect) {
    case 'solid':
      break
    case 'fade': {
      const u = Math.min(1, tl / Math.max(1, c.durationMs))
      const [r2, g2, b2] = hexToRgb(c.color2)
      col = [r + (r2 - r) * u, g + (g2 - g) * u, b + (b2 - b) * u]
      break
    }
    case 'pulse':
      k = 0.5 - 0.5 * Math.cos(2 * Math.PI * (hz / 2) * t)
      break
    case 'strobe':
      a = (t * hz * 2) % 1 < 0.25 ? 1 : 0
      break
    case 'chase': {
      const head = ((t * hz) / 2 % 1) * n
      const tail = Math.max(1, n / 6)
      const d = (head - i + n) % n
      k = d < tail ? 1 - d / tail : 0
      a = k
      break
    }
    case 'wipe': {
      const u = Math.min(1, tl / Math.max(1, c.durationMs))
      a = (i + 0.5) / n <= u ? 1 : 0
      break
    }
    case 'rainbow':
      col = hsv((i / n + t * hz / 4) % 1, 1, 1)
      break
    case 'twinkle': {
      const step = Math.floor(t * hz * 4)
      const v = rand(i, step)
      k = v > 0.7 ? (v - 0.7) / 0.3 : 0
      a = k
      break
    }
    case 'blackout':
      col = [0, 0, 0]
      break
  }
  out[0] = col[0] * k
  out[1] = col[1] * k
  out[2] = col[2] * k
  out[3] = a
}

/** Clips that light `dancer` at time t, bottom layer first. */
export function activeClips(project: ShowProject, dancer: number, t: number): Clip[] {
  const hit = (c: Clip) => t >= c.startMs && t < c.startMs + c.durationMs
  const all = project.clips.filter((c) => c.track === ALL_DANCERS && hit(c))
  const own = project.clips.filter((c) => c.track === dancer && hit(c))
  const byStart = (x: Clip, y: Clip) => x.startMs - y.startMs
  return [...all.sort(byStart), ...own.sort(byStart)]
}

const px = new Float32Array(4)
const cur = new Float32Array(3)
const animIn: AnimInput = { i: 0, n: 0, seg: 0, t: 0, dur: 0, x: 0, y: 0, speed: 0, c1: [0, 0, 0], c2: [0, 0, 0] }

/** A custom-animation clip: its code sets every LED, starting from the colour already there. */
function renderCustom(project: ShowProject, clip: Clip, layout: CostumeLayout, tl: number, frame: Float32Array, dancer = 0) {
  const anim = project.animations?.find((a) => a.id === clip.anim)
  const fn = anim ? compileAnimation(anim.code) : null
  if (!fn) return
  animIn.t = Math.floor(tl); animIn.dur = clip.durationMs; animIn.speed = clip.speed
  animIn.dancer = dancer; animIn.dancers = Math.max(1, project.dancers)
  animIn.c1 = hexToRgb(clip.color); animIn.c2 = hexToRgb(clip.color2)
  layout.zones.forEach((zone, seg) => {
    if (clip.zones.length && !clip.zones.includes(zone.id)) return
    animIn.seg = seg; animIn.n = zone.count
    for (let i = 0; i < zone.count; i++) {
      const [x, y] = zone.points[i] ? toCanvas(zone.points[i]) : [128, 128]
      animIn.i = i; animIn.x = x; animIn.y = y
      const o = (zone.start + i) * 3
      cur[0] = frame[o]; cur[1] = frame[o + 1]; cur[2] = frame[o + 2]
      fn(animIn, cur)
      frame[o] = cur[0]; frame[o + 1] = cur[1]; frame[o + 2] = cur[2]
    }
  })
}

/** Fills `frame` (layout.total × 3, 0–255) with dancer's LED colours at time t. */
export function renderDancer(project: ShowProject, layout: CostumeLayout, dancer: number, t: number, frame: Float32Array) {
  frame.fill(0)
  for (const clip of activeClips(project, dancer, t)) {
    const tl = t - clip.startMs
    if (clip.effect === 'custom') { renderCustom(project, clip, layout, tl, frame, dancer); continue }
    for (const zone of layout.zones) {
      if (clip.zones.length && !clip.zones.includes(zone.id)) continue
      for (let i = 0; i < zone.count; i++) {
        evalEffect(clip, tl, i, zone.count, zone.points[i], px)
        const a = px[3]
        if (a <= 0) continue
        const o = (zone.start + i) * 3
        frame[o] += (px[0] - frame[o]) * a
        frame[o + 1] += (px[1] - frame[o + 1]) * a
        frame[o + 2] += (px[2] - frame[o + 2]) * a
      }
    }
  }
  // Sections keep some zones dark, whatever the clips say.
  const dark = darkZonesAt(project, t)
  if (dark) for (const zone of layout.zones) if (dark.has(zone.id)) frame.fill(0, zone.start * 3, (zone.start + zone.count) * 3)
}

/** Rough current for one frame: ~20 mA per colour channel at full, scaled by the brightness cap. */
export function frameMilliamps(frame: Float32Array, brightnessPct: number) {
  let sum = 0
  for (let i = 0; i < frame.length; i++) sum += frame[i]
  return (sum / 255) * 20 * (brightnessPct / 100)
}
