'use client'
import { useCostumeStore } from '@/store/useCostumeStore'
import { useShowStore } from '@/store/useShowStore'
import { zonesForDancer } from '@/lib/show/model'
import { checkPins, segmentPins } from '@/lib/show/esp32-pins'
import type { FirmwareState } from '@/lib/show/use-firmware-status'
import { MAX_DANCERS } from '@/components/costume/AddDancerDialog'

/**
 * Show Mode without the simulation: one card per real costume. What it is set up
 * with (segments, LEDs, pins), whether its firmware matches the show, and, on the
 * Wi-Fi link, whether it is online. Click a card to set its LED counts and pins.
 */
export default function CostumePanel({ firmware, onSetup, onAdd, onRemove }: { firmware: { dancer: number; state: FirmwareState }[]; onSetup: (dancer: number) => void; onAdd?: () => void; onRemove?: (dancer: number) => void }) {
  const dancers = useShowStore((s) => s.project.dancers)
  const { zones, perDancer, props, baseKind, costumes } = useCostumeStore()

  return (
    <div className="grid gap-2 p-3 content-start overflow-y-auto h-full" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
      {Array.from({ length: dancers }, (_, d) => {
        const zs = zonesForDancer(zones, perDancer, d, props)
        const leds = zs.reduce((n, z) => n + z.leds, 0)
        const pins = new Set(segmentPins(zs.map((z) => z.pin), zs.length)).size
        const pinErrors = checkPins(zs).filter((x) => x.level === 'error').length
        const own = Object.keys(perDancer[d] ?? {}).length
        const fw = firmware.find((f) => f.dancer === d)?.state ?? 'never'
        const c = costumes.find((x) => x.dancer === d + 1)
        return (
          <div
            key={d}
            role="button"
            tabIndex={0}
            onClick={() => onSetup(d)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSetup(d) } }}
            className="group relative text-left rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] hover:border-purple-500/40 p-3 transition-all cursor-pointer"
            title={`Set Dancer ${d + 1}'s LED counts and GPIO pins`}
          >
            <div className="flex items-center justify-between mb-2 gap-2">
              <span className="text-white text-sm font-semibold">Dancer {d + 1}</span>
              {baseKind === 'wifi' && (
                <span className={`text-[10px] font-mono ${c?.online ? (c.kind !== 'studio' && c.rssi < -75 ? 'text-yellow-300' : 'text-green-300') : 'text-red-300/70'}`}>
                  {c?.online ? `● ${c.state} · ${c.kind === 'studio' ? 'Studio suit' : `${c.rssi} dBm`}` : '○ not online'}
                </span>
              )}
            </div>
            <p className="text-white/70 text-[11px] font-mono">{zs.length} segments · {leds} LEDs · {pins} pin{pins === 1 ? '' : 's'}</p>
            <p className={`text-[10px] font-mono mt-0.5 ${own ? 'text-purple-300/80' : 'text-white/30'}`}>
              {own ? `own counts/pins on ${own} segment${own === 1 ? '' : 's'}` : 'same as all dancers'}
            </p>
            {pinErrors > 0 && <p className="text-red-400/90 text-[10px] font-mono mt-0.5">✕ wiring can&apos;t be built: check pins</p>}
            <p className={`text-[10px] font-mono mt-1 ${fw === 'ok' ? 'text-green-300/80' : fw === 'stale' ? 'text-yellow-300' : 'text-white/30'}`}>
              firmware: {fw === 'ok' ? 'matches this show ✓' : fw === 'stale' ? 'out of date: download again' : 'not downloaded yet'}
            </p>
            {baseKind === 'wifi' && c && <p className="text-white/25 text-[10px] font-mono mt-0.5">{c.ip}</p>}
            <div className="flex items-center justify-between mt-2">
              <p className="text-purple-300/60 text-[10px] font-mono">⚙ LEDs &amp; pins →</p>
              {onRemove && dancers > 1 && (
                <button
                  onClick={(e) => { e.stopPropagation(); onRemove(d) }}
                  className="text-[10px] font-mono text-white/25 hover:text-red-300 px-1"
                  title={`Remove Dancer ${d + 1} from the show`}
                  aria-label={`Remove Dancer ${d + 1}`}
                >
                  ✕ remove
                </button>
              )}
            </div>
          </div>
        )
      })}
      {onAdd && dancers < MAX_DANCERS && (
        <button
          onClick={onAdd}
          className="rounded-xl border border-dashed border-purple-500/40 bg-purple-500/[0.04] hover:bg-purple-500/[0.12] hover:border-purple-400/70 p-3 transition-all flex flex-col items-center justify-center gap-1 min-h-[150px] text-purple-200/80 hover:text-purple-100"
          title="Add a dancer: set up their suit (LED counts, GPIO pins) and flash its ESP32"
        >
          <span className="text-3xl leading-none">＋</span>
          <span className="text-sm font-semibold">Add dancer</span>
          <span className="text-[10px] font-mono text-white/40">LEDs, pins, then flash</span>
        </button>
      )}
    </div>
  )
}
