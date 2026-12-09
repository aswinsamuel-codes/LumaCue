/**
 * Ready-made LED strip pieces for the Sketch → Twin builder: drag one onto
 * the dummy, then move, resize, rotate or mirror it. Each placed piece is one
 * line of the segment (points in the twin's 100 × 200 front-view box).
 */
import type { Pt, Side, StripPath } from '@/lib/show/body'

export interface StripPiece {
  id: string
  label: string
  icon: string
  /** Shape in a unit box (-1…1), in strip order. */
  shape: { x: number; y: number }[]
}

const arc = (from: number, to: number, n: number) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n
    return { x: Math.cos(a), y: Math.sin(a) }
  })

export const STRIP_PIECES: StripPiece[] = [
  { id: 'straight', label: 'Straight', icon: '━', shape: [{ x: -1, y: 0 }, { x: 1, y: 0 }] },
  { id: 'vertical', label: 'Upright', icon: '┃', shape: [{ x: 0, y: -1 }, { x: 0, y: 1 }] },
  { id: 'curve', label: 'Curve', icon: '◠', shape: arc(Math.PI, 2 * Math.PI, 10) },
  { id: 'ring', label: 'Ring', icon: '◯', shape: arc(-Math.PI / 2, (3 * Math.PI) / 2, 16) },
  { id: 'l', label: 'L corner', icon: '└', shape: [{ x: -1, y: -1 }, { x: -1, y: 1 }, { x: 1, y: 1 }] },
  { id: 'u', label: 'U', icon: '⊔', shape: [{ x: -1, y: -1 }, { x: -1, y: 1 }, { x: 1, y: 1 }, { x: 1, y: -1 }] },
  { id: 'v', label: 'V', icon: '∨', shape: [{ x: -1, y: -1 }, { x: 0, y: 1 }, { x: 1, y: -1 }] },
  { id: 'zigzag', label: 'Zigzag', icon: '⩘', shape: [{ x: -1, y: 0.5 }, { x: -0.5, y: -0.5 }, { x: 0, y: 0.5 }, { x: 0.5, y: -0.5 }, { x: 1, y: 0.5 }] },
]

export const W = 100, H = 200
/** A new piece is this many units from its centre to its edge. */
export const PIECE_HALF_SIZE = 12

const r1 = (v: number) => Math.round(v * 10) / 10
const clampPt = (p: { x: number; y: number }) => ({ x: r1(Math.max(0, Math.min(W, p.x))), y: r1(Math.max(0, Math.min(H, p.y))) })

/** The piece as a line centred on `at`, `half` units from centre to edge. */
export function placePiece(piece: StripPiece, at: { x: number; y: number }, side: Side, half = PIECE_HALF_SIZE): StripPath {
  return { side, points: piece.shape.map((q) => clampPt({ x: at.x + q.x * half, y: at.y + q.y * half })) }
}

export function bbox(points: { x: number; y: number }[]) {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y)
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 }
}

/** Move a line, keeping all of it inside the box. */
export function moveLine(path: StripPath, dx: number, dy: number): StripPath {
  const b = bbox(path.points)
  const ddx = Math.max(-b.minX, Math.min(W - b.maxX, dx))
  const ddy = Math.max(-b.minY, Math.min(H - b.maxY, dy))
  return { ...path, points: path.points.map((p) => ({ x: r1(p.x + ddx), y: r1(p.y + ddy) })) }
}

/** Grow (k > 1) or shrink (k < 1) a line about its centre. Never shrinks below 1 unit across. */
export function scaleLine(path: StripPath, k: number): StripPath {
  const b = bbox(path.points)
  const span = Math.max(b.maxX - b.minX, b.maxY - b.minY)
  const kk = span * k < 1 ? 1 / Math.max(span, 1e-6) : k
  return { ...path, points: path.points.map((p) => clampPt({ x: b.cx + (p.x - b.cx) * kk, y: b.cy + (p.y - b.cy) * kk })) }
}

/** Turn a line about its centre (degrees, clockwise on screen for the front view). */
export function rotateLine(path: StripPath, deg: number): StripPath {
  const b = bbox(path.points)
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  return { ...path, points: path.points.map((p) => clampPt({ x: b.cx + (p.x - b.cx) * c - (p.y - b.cy) * s, y: b.cy + (p.x - b.cx) * s + (p.y - b.cy) * c })) }
}

/** The same line on the other half of the body (left ↔ right): handy for the second sleeve or shoe. */
export function mirrorLine(path: StripPath): StripPath {
  return { ...path, points: path.points.map((p) => ({ x: r1(W - p.x), y: p.y })) }
}

/** Run the strip the other way (the data wire enters at the other end). */
export function reverseLine(path: StripPath): StripPath {
  return { ...path, points: [...path.points].reverse() }
}

function distToSegment(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x, dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/** Which line on this side is under the pointer (within `tol` units), nearest first; -1 if none. */
export function lineAt(paths: StripPath[], side: Side, p: { x: number; y: number }, tol = 3): number {
  let best = -1, bestD = tol
  paths.forEach((path, i) => {
    if (path.side !== side) return
    const pts = path.points
    const d = pts.length === 1 ? Math.hypot(p.x - pts[0].x, p.y - pts[0].y)
      : Math.min(...pts.slice(1).map((q, j) => distToSegment(p, pts[j], q)))
    if (d <= bestD) { best = i; bestD = d }
  })
  return best
}
