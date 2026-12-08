'use client'
import { useRef } from 'react'
import { MAX_PATHS, MAX_PATH_POINTS } from '@/lib/show/body'
import { bbox, lineAt, moveLine, rotateLine, scaleLine } from '@/lib/show/strip-pieces'
import type { Pt, Side, StripPath } from '@/lib/show/body'

export const W = 100, H = 200

/** The figure outline (same shape as the twin's silhouette), in the 100 × 200 box. */
export function Figure() {
  const limb = 'stroke-[#22222c] fill-none'
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <circle cx={50} cy={21} r={13} className="fill-[#16161d] stroke-[#2a2a36]" strokeWidth={1} />
      <polygon points="33,41 67,41 63,110 37,110" className="fill-[#16161d] stroke-[#2a2a36]" strokeWidth={1} />
      <polyline points="35,46 22,78 13,110" className={limb} strokeWidth={9} />
      <polyline points="65,46 78,78 87,110" className={limb} strokeWidth={9} />
      <polyline points="44,108 41,152 39,192" className={limb} strokeWidth={11} />
      <polyline points="56,108 59,152 61,192" className={limb} strokeWidth={11} />
    </g>
  )
}

/**
 * Adds a clicked point: to the last line if it's on this side, else as a new line.
 * Returns null when the segment is full (MAX_PATHS lines / MAX_PATH_POINTS points).
 */
export function addPointToPaths(paths: StripPath[], side: Side, pt: { x: number; y: number }, newLine: boolean): StripPath[] | null {
  const last = paths[paths.length - 1]
  if (!last || newLine || last.side !== side) {
    if (paths.length >= MAX_PATHS) return null
    return [...paths, { side, points: [pt] }]
  }
  if (last.points.length >= MAX_PATH_POINTS) return null
  return [...paths.slice(0, -1), { ...last, points: [...last.points, pt] }]
}

/** Takes the last point off (and the line, when it was its only point). */
export function undoPoint(paths: StripPath[]): StripPath[] {
  const last = paths[paths.length - 1]
  if (!last) return paths
  return last.points.length > 1 ? [...paths.slice(0, -1), { ...last, points: last.points.slice(0, -1) }] : paths.slice(0, -1)
}

/**
 * One side of the costume to draw LED lines on: the figure (or the costume
 * picture), the other segments' LEDs faintly, the active segment's lines and
 * where its LEDs land. Clicks become points in front-view coordinates.
 */
/** Move / resize / rotate the lines of one segment (the Sketch → Twin builder's arrange mode). */
export interface ArrangeProps {
  selected: number | null
  onSelect: (index: number | null) => void
  onLine: (index: number, path: StripPath) => void
}

type Drag = { kind: 'move' | 'scale' | 'rotate'; index: number; start: { x: number; y: number }; orig: StripPath }

const HANDLE = 2.4

export function LineCanvas({ side, paths, leds, others, picture, onPoint, className, label, arrange, onDropPiece }: {
  side: Side
  paths: StripPath[]
  leds: Pt[]
  others: Pt[]
  picture?: string
  onPoint?: (pt: { x: number; y: number }) => void
  className?: string
  label: string
  arrange?: ArrangeProps
  /** A strip piece dragged from the palette and dropped here (its id, where it landed). */
  onDropPiece?: (pieceId: string, pt: { x: number; y: number }) => void
}) {
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const shown = (x: number) => (side === 'back' ? W - x : x) // the back view is seen from behind: mirror x
  const onSide = (p: Pt) => (side === 'back' ? !!p.back : !p.back)

  /** Pointer position in the twin's front-view coordinates. */
  const toModel = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect()
    const x = Math.max(0, Math.min(W, ((e.clientX - r.left) / r.width) * W))
    const y = Math.max(0, Math.min(H, ((e.clientY - r.top) / r.height) * H))
    return { x: Math.round(shown(x) * 10) / 10, y: Math.round(y * 10) / 10 }
  }

  const click = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onPoint || arrange) return
    onPoint(toModel(e))
  }

  const sel = arrange && arrange.selected !== null && paths[arrange.selected]?.side === side ? arrange.selected : null
  const box = sel !== null ? bbox(paths[sel].points) : null
  const scaleHandle = box ? { x: box.maxX + 2, y: box.maxY + 2 } : null
  const rotateHandle = box ? { x: box.cx, y: Math.max(0, box.minY - 7) } : null
  const near = (a: { x: number; y: number }, b: { x: number; y: number } | null) => !!b && Math.hypot(a.x - b.x, a.y - b.y) <= HANDLE + 1.5

  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!arrange) return
    const pt = toModel(e)
    let kind: Drag['kind'] = 'move'
    let index = sel !== null && near(pt, scaleHandle) ? sel : -1
    if (index >= 0) kind = 'scale'
    else if (sel !== null && near(pt, rotateHandle)) { index = sel; kind = 'rotate' }
    else index = lineAt(paths, side, pt)
    if (index < 0) { arrange.onSelect(null); return }
    arrange.onSelect(index)
    drag.current = { kind, index, start: pt, orig: paths[index] }
    svg.current?.setPointerCapture(e.pointerId)
  }

  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current
    if (!d || !arrange) return
    const pt = toModel(e)
    const b = bbox(d.orig.points)
    if (d.kind === 'move') arrange.onLine(d.index, moveLine(d.orig, pt.x - d.start.x, pt.y - d.start.y))
    else if (d.kind === 'scale') {
      const k = Math.hypot(pt.x - b.cx, pt.y - b.cy) / Math.max(0.5, Math.hypot(d.start.x - b.cx, d.start.y - b.cy))
      arrange.onLine(d.index, scaleLine(d.orig, Math.max(0.05, Math.min(20, k))))
    } else {
      const deg = ((Math.atan2(pt.y - b.cy, pt.x - b.cx) - Math.atan2(d.start.y - b.cy, d.start.x - b.cx)) * 180) / Math.PI
      arrange.onLine(d.index, rotateLine(d.orig, deg))
    }
  }

  const up = (e: React.PointerEvent<SVGSVGElement>) => {
    drag.current = null
    if (svg.current?.hasPointerCapture(e.pointerId)) svg.current.releasePointerCapture(e.pointerId)
  }

  return (
    <svg ref={svg} viewBox={`0 0 ${W} ${H}`} onClick={click} role="img" aria-label={label}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onDragOver={onDropPiece ? (e) => { if (e.dataTransfer.types.includes('application/x-lumacue-piece')) e.preventDefault() } : undefined}
      onDrop={onDropPiece ? (e) => {
        const id = e.dataTransfer.getData('application/x-lumacue-piece')
        if (!id) return
        e.preventDefault()
        onDropPiece(id, toModel(e))
      } : undefined}
      style={arrange ? { touchAction: 'none' } : undefined}
      className={`rounded-lg bg-black/50 border border-white/10 select-none ${arrange ? 'cursor-grab' : onPoint ? 'cursor-crosshair' : ''} ${className ?? ''}`}>
      {picture ? <image href={picture} x={0} y={0} width={W} height={H} preserveAspectRatio="xMidYMid meet" opacity={0.75} /> : <Figure />}
      {others.filter(onSide).map((p, i) => <circle key={`o${i}`} cx={shown(p.x)} cy={p.y} r={0.9} className="fill-white/15" />)}
      {paths.map((path, k) => path.side === side && (
        <g key={k}>
          <polyline points={path.points.map((p) => `${shown(p.x)},${p.y}`).join(' ')}
            className={`fill-none ${k === sel ? 'stroke-amber-300' : 'stroke-purple-400/60'}`} strokeWidth={k === sel ? 1.4 : 0.8} />
          {path.points.map((p, i) => (
            <circle key={i} cx={shown(p.x)} cy={p.y} r={k === 0 && i === 0 ? 2.2 : 1.3} className={k === 0 && i === 0 ? 'fill-green-400' : 'fill-purple-300'} />
          ))}
        </g>
      ))}
      {leds.filter(onSide).map((p, i) => <circle key={`l${i}`} cx={shown(p.x)} cy={p.y} r={1.1} className="fill-cyan-300" />)}
      {box && scaleHandle && rotateHandle && (
        <g pointerEvents="none">
          <rect x={Math.min(shown(box.minX), shown(box.maxX)) - 1.5} y={box.minY - 1.5} width={box.maxX - box.minX + 3} height={box.maxY - box.minY + 3}
            className="fill-none stroke-amber-300/60" strokeWidth={0.4} strokeDasharray="1.5 1" />
          <line x1={shown(box.cx)} y1={box.minY - 1.5} x2={shown(rotateHandle.x)} y2={rotateHandle.y} className="stroke-amber-300/60" strokeWidth={0.4} />
          <circle cx={shown(rotateHandle.x)} cy={rotateHandle.y} r={HANDLE} className="fill-amber-300 stroke-black" strokeWidth={0.4} />
          <rect x={shown(scaleHandle.x) - HANDLE} y={scaleHandle.y - HANDLE} width={HANDLE * 2} height={HANDLE * 2} className="fill-amber-300 stroke-black" strokeWidth={0.4} />
        </g>
      )}
    </svg>
  )
}
