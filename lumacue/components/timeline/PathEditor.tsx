'use client'
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { MAX_PATHS, PLACEMENTS, sampleZone, zonePaths } from '@/lib/show/body'
import type { Side, StripPath } from '@/lib/show/body'
import { LineCanvas, addPointToPaths, undoPoint } from '@/components/costume/LineCanvas'
import type { CostumeZone } from '@/store/useCostumeStore'
import { useDesignStore } from '@/store/useDesignStore'

/**
 * Draw where a zone's LED strip runs on the costume: click to place points
 * along the strip, front and back. LumaCue spaces the zone's LEDs evenly along
 * the lines, in drawing order (= wiring order: start where the data wire enters).
 */
export default function PathEditor({ zone, allZones, onChange, onLeds, onClose }: {
  zone: CostumeZone
  allZones: CostumeZone[]
  onChange: (paths: StripPath[]) => void
  onLeds: (leds: number) => void
  onClose: () => void
}) {
  const [side, setSide] = useState<Side>('front')
  const design = useDesignStore()
  // The costume picture for this side (uploaded in Costume setup), to trace the strips over.
  const picture = side === 'front' ? design.front : design.back
  const [newLine, setNewLine] = useState(false)
  const paths = useMemo(() => (zone.placement === 'custom' ? zone.paths ?? [] : []), [zone])

  const leds = useMemo(() => (paths.length ? sampleZone({ ...zone, placement: 'custom', paths }) : []), [zone, paths])
  const others = useMemo(
    () => allZones.filter((z) => z.id !== zone.id).flatMap((z) => sampleZone(z)),
    [allZones, zone.id],
  )

  const addPoint = (pt: { x: number; y: number }) => {
    const next = addPointToPaths(paths, side, pt, newLine)
    if (!next) return
    onChange(next)
    setNewLine(false)
  }

  const undo = () => onChange(undoPoint(paths))

  const btn = 'px-2.5 py-1.5 rounded-md border text-[11px] font-mono transition-all disabled:opacity-30'
  const idle = `${btn} bg-white/5 border-white/10 text-white/60 hover:bg-white/10 hover:text-white`
  const on = `${btn} bg-purple-500/25 border-purple-500/50 text-purple-100`
  const frontCount = leds.filter((p) => !p.back).length

  // Portal to <body>: the Costume setup panel's backdrop blur would otherwise trap this fixed dialog.
  return createPortal(
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 overflow-auto" onClick={onClose}>
      <div className="w-full max-w-2xl rounded-xl border border-white/10 bg-[#0f0f0f] p-4 flex gap-4" onClick={(e) => e.stopPropagation()}>
        <div className="shrink-0">
          <div className="flex gap-1 mb-2">
            <button className={side === 'front' ? on : idle} onClick={() => setSide('front')}>Front</button>
            <button className={side === 'back' ? on : idle} onClick={() => setSide('back')}>Back</button>
          </div>
          <LineCanvas side={side} paths={paths} leds={leds} others={others} picture={picture} onPoint={addPoint}
            className="w-[230px] h-[460px]" label={`${side} of the costume: click to draw the LED line`} />
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-3">
          <div>
            <p className="text-white font-semibold text-sm">Draw the LEDs: {zone.name}</p>
            <p className="text-white/40 text-xs mt-1">
              {picture ? 'Your costume picture is behind the lines: ' : ''}Click along the costume where this strip runs. Start where the data wire comes in (green dot). Use <b>New line</b> for a second strip piece (e.g. the other arm), and switch to <b>Back</b> for the back of the dress.
            </p>
          </div>

          <label className="flex items-center gap-2 text-xs text-white/60">
            LEDs on this strip
            <input
              type="number" min={1} max={300} value={zone.leds}
              onChange={(e) => onLeds(Math.max(1, Math.min(300, Number(e.target.value) || 1)))}
              className="w-20 bg-black/40 border border-white/10 rounded-md px-2 py-1 text-white text-xs font-mono"
            />
          </label>

          <div className="flex flex-wrap gap-1.5">
            <button className={newLine ? on : idle} onClick={() => setNewLine(true)} disabled={!paths.length || paths.length >= MAX_PATHS}>+ New line</button>
            <button className={idle} onClick={undo} disabled={!paths.length}>↶ Undo point</button>
            <button className={idle} onClick={() => onChange([])} disabled={!paths.length}>Clear</button>
          </div>

          <label className="flex items-center gap-2 text-xs text-white/50">
            Start from
            <select
              value=""
              onChange={(e) => {
                const preset = PLACEMENTS.find((p) => p.id === e.target.value)
                if (preset) onChange(zonePaths({ leds: zone.leds, placement: preset.id }).map((p) => ({ side: 'front' as const, points: p.points.map((q) => ({ x: q.x, y: q.y })) })))
              }}
              className="bg-black/40 border border-white/10 rounded-md px-1 py-1 text-white text-xs"
            >
              <option value="">a ready-made shape…</option>
              {PLACEMENTS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>

          <div className="rounded-lg border border-white/5 bg-black/30 p-2 text-[11px] font-mono text-white/50 leading-relaxed">
            {paths.length
              ? <>{paths.length} line{paths.length > 1 ? 's' : ''} · {paths.reduce((n, p) => n + p.points.length, 0)} points · {zone.leds} LEDs: {frontCount} front, {zone.leds - frontCount} back</>
              : 'Nothing drawn yet: the twin uses a belt line until you draw.'}
          </div>

          <p className="text-white/25 text-[10px] font-mono mt-auto">
            LEDs are spread evenly along the lines in the order drawn, which is the order on the strip. The firmware download writes these positions in, so Rise / Sweep / Ripple follow your pattern.
          </p>
          <button className={`${btn} bg-green-500/20 border-green-500/40 text-green-200 hover:bg-green-500/30 self-end`} onClick={onClose}>Done</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
