'use client'
import { useState } from 'react'
import { useCostumeStore } from '@/store/useCostumeStore'
import { PLACEMENTS, PLACEMENT_LABELS } from '@/lib/show/body'
import type { Placement } from '@/lib/show/body'
import PathEditor from '@/components/timeline/PathEditor'
import CostumeDesignSection from '@/components/costume/CostumeDesignSection'
import { COSTUME_TEMPLATES } from '@/lib/show/templates'
import { CURRENT_LIMIT_MA, MA_FULL_WHITE, MA_ONE_COLOUR } from '@/lib/show/checklist'
import { checkPins, DEFAULT_PIN, ESP32_LED_PINS, segmentPins, stripRuns } from '@/lib/show/esp32-pins'
import { BOARD_LIMITS } from '@/lib/show/bench'
import { zonesForDancer } from '@/lib/show/model'
import { useShowStore } from '@/store/useShowStore'
import { useRemoveDancer } from '@/lib/show/use-remove-dancer'

const POWER_BANK_MAH = 5000
const USABLE_FRACTION = 0.8   // conversion losses and cut-off, assumed

/**
 * dancer null: the shared setup (segments, body positions, default LED counts and pins, brightness).
 * dancer N: that dancer's own costume: the LED count counted on each strip and the pin it is wired to.
 */
export default function CostumeSetup({ dancer = null, onDancer }: { dancer?: number | null; onDancer?: (d: number | null) => void }) {
  const { zones: shared, perDancer, props, brightness, addZone, addGloves, updateZone, deleteZone, setBrightness, setZones, setDancerSegment, resetDancer } = useCostumeStore()
  const dancers = useShowStore((s) => s.project.dancers)
  const removeDancer = useRemoveDancer()
  const own = dancer === null ? null : perDancer[dancer] ?? {}
  // What this costume really has: the shared setup, or this dancer's own counts and pins.
  const prop = dancer === null ? undefined : props[dancer]
  // A prop's own values are compared with its ready-made segments; a suit's with the shared setup.
  const baseZones = prop ? prop.zones : shared
  const zones = dancer === null ? shared : zonesForDancer(shared, perDancer, dancer, props)
  const ownCount = (d: number) => Object.keys(perDancer[d] ?? {}).length
  const [newName, setNewName] = useState('')
  const [drawing, setDrawing] = useState<string | null>(null) // zone id whose LED lines are being drawn
  const drawingZone = zones.find((z) => z.id === drawing) ?? null

  const totalLeds = zones.reduce((n, z) => n + z.leds, 0)
  const worstMa = Math.round(totalLeds * MA_FULL_WHITE * (brightness / 100))
  const typicalMa = Math.round(totalLeds * MA_ONE_COLOUR * (brightness / 100))
  const runtimeH = typicalMa > 0 ? (POWER_BANK_MAH * USABLE_FRACTION) / typicalMa : 0
  const overLimit = worstMa > CURRENT_LIMIT_MA
  // ESP32 wiring: which segments share a data pin, and anything that can't be wired.
  const pins = segmentPins(zones.map((z) => z.pin), zones.length)
  const runs = stripRuns(zones.map((z) => z.leds), pins)
  const pinIssues = checkPins(zones)
  const [showWiring, setShowWiring] = useState(false)

  const handleAdd = () => {
    if (!newName.trim()) return
    addZone(newName.trim(), 15)
    setNewName('')
  }

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm p-4">
      {onDancer && (
        <div className="flex flex-wrap items-center gap-1 mb-3" role="tablist" aria-label="Whose costume">
          <button role="tab" aria-selected={dancer === null} onClick={() => onDancer(null)} className={tab(dancer === null)} title="Segments, body positions and the LED counts and pins every costume starts with">
            ALL DANCERS
          </button>
          {Array.from({ length: dancers }, (_, d) => (
            <button key={d} role="tab" aria-selected={dancer === d} onClick={() => onDancer(d)} className={tab(dancer === d)} title={ownCount(d) ? `Dancer ${d + 1} has their own LED count or pin on ${ownCount(d)} segment(s)` : `Dancer ${d + 1} uses the shared setup`}>
              {props[d] ? props[d].name.toUpperCase() : `DANCER ${d + 1}`}{ownCount(d) ? ' •' : ''}
            </button>
          ))}
        </div>
      )}
      {dancer !== null && (
        <div className="mb-3 rounded-lg border border-purple-500/30 bg-purple-500/10 px-3 py-2 text-[11px] text-purple-100/90 flex items-start justify-between gap-3">
          <span>
            <b>{prop ? `${prop.name} (prop, performer ${dancer + 1})` : `Dancer ${dancer + 1}'s costume`}.</b> Count the LEDs on each strip and pick the GPIO pin its data wire goes to.
            Both are written into this dancer&apos;s firmware. Purple = this dancer&apos;s own value; the rest are the same as all dancers.
          </span>
          <span className="shrink-0 flex flex-col items-end gap-1">
            {own && Object.keys(own).length > 0 && (
              <button onClick={() => resetDancer(dancer)} className="text-[10px] font-mono text-purple-200/70 hover:text-white underline" title="Forget this dancer's own counts and pins">
                reset
              </button>
            )}
            {onDancer && dancers > 1 && dancer < dancers && (
              <button
                onClick={() => { void removeDancer(dancer).then((ok) => { if (ok) onDancer(null) }) }}
                className="text-[10px] font-mono text-red-300/70 hover:text-red-200 underline"
                title={`Remove Dancer ${dancer + 1} from the show`}
              >
                remove dancer
              </button>
            )}
          </span>
        </div>
      )}
      {/* Ready-made costumes: zone ids stay a, b, c… so sections keep pointing at the same parts */}
      {dancer === null && <div className="flex flex-wrap items-center gap-1.5 mb-3">
        <span className="text-white/30 text-[10px] font-mono mr-1">TEMPLATE</span>
        {COSTUME_TEMPLATES.map((t) => (
          <button
            key={t.id}
            onClick={() => setZones(t.zones.map((z) => ({ ...z })), t.label)}
            title={`${t.hint} · ${t.zones.map((z) => `${z.name} ${z.leds}`).join(', ')}`}
            className="text-[10px] px-2 py-1 rounded bg-white/5 border border-white/10 text-white/60 hover:bg-white/10 hover:text-white transition-all font-mono"
          >
            {t.label}
          </button>
        ))}
      </div>}
      {dancer === null && <CostumeDesignSection />}
      {dancer === null && zones.length > 3 && (
        <p className="text-yellow-300/70 text-[10px] font-mono mb-2">
          The Nano bench firmware drives the first 3 segments only. The ESP32 firmware drives up to {BOARD_LIMITS.esp32.maxZones}, each on its GPIO pin below.
        </p>
      )}

      {/* Zones (segments) of one costume: name, body position, LED count, ESP32 data pin */}
      <div className="flex items-center gap-2 mb-1 text-white/30 text-[10px] font-mono">
        <span className="flex-1">SEGMENT</span>
        <span className="w-28">ON THE BODY</span>
        <span className="w-7" />
        <span className="w-16">LEDS</span>
        <span className="w-20">ESP32 PIN</span>
        <span className="w-20">STRIP INDEX</span>
        <span className="w-6" />
      </div>
      <div className="flex flex-col gap-1.5 mb-3">
        {zones.map((zone, i) => {
          const first = zones.slice(0, i).reduce((n, z) => n + z.leds, 0)
          const ownLeds = own?.[zone.id]?.leds !== undefined
          const ownPin = own?.[zone.id]?.pin !== undefined
          if (dancer !== null) {
            const base = baseZones[i]
            return (
              <div key={zone.id} className="flex items-center gap-2">
                <span className="flex-1 min-w-0 px-2 py-1.5 text-white text-xs truncate">{zone.name}</span>
                <span className="w-28 px-1 text-white/40 text-[11px] truncate">{PLACEMENT_LABELS[zone.placement] ?? zone.placement}</span>
                <span className="w-7" />
                <input
                  type="number"
                  min={1}
                  max={300}
                  autoFocus={i === 0}
                  value={zone.leds}
                  onChange={(e) => {
                    const v = Math.max(1, Math.min(300, Number(e.target.value) || 1))
                    setDancerSegment(dancer, zone.id, { leds: v === base.leds ? null : v })
                  }}
                  className={`w-16 bg-black/40 border rounded-md px-2 py-1.5 text-xs font-mono focus:outline-none focus:border-purple-400 ${ownLeds ? 'border-purple-500/60 text-purple-200' : 'border-white/10 text-white/60'}`}
                  aria-label={`Dancer ${dancer + 1} ${zone.name} LED count`}
                  title={`LEDs on Dancer ${dancer + 1}'s ${zone.name} strip (all dancers: ${base.leds})`}
                />
                <select
                  value={zone.pin ?? ''}
                  onChange={(e) => {
                    const v = e.target.value === '' ? DEFAULT_PIN : Number(e.target.value)
                    setDancerSegment(dancer, zone.id, { pin: v === (base.pin ?? DEFAULT_PIN) ? null : v })
                  }}
                  className={`w-20 bg-black/40 border rounded-md px-1 py-1.5 text-xs font-mono focus:outline-none focus:border-purple-400 ${pinIssues.some((x) => x.level === 'error' && x.message.includes(`GPIO ${pins[i]} `)) ? 'border-red-500/60 text-white' : ownPin ? 'border-purple-500/60 text-purple-200' : 'border-white/10 text-white/60'}`}
                  aria-label={`Dancer ${dancer + 1} ${zone.name} ESP32 data pin`}
                  title={`GPIO pin of Dancer ${dancer + 1}'s ${zone.name} data wire (all dancers: GPIO ${base.pin ?? DEFAULT_PIN})`}
                >
                  <option value="">GPIO {DEFAULT_PIN}*</option>
                  {ESP32_LED_PINS.map((p) => (
                    <option key={p.pin} value={p.pin}>GPIO {p.pin}{p.caution ? ' ⚠' : ''}</option>
                  ))}
                </select>
                <span className="w-20 text-white/30 text-[11px] font-mono tabular-nums">
                  LED {first}–{first + zone.leds - 1}
                </span>
                <button
                  onClick={() => setDancerSegment(dancer, zone.id, { leds: null, pin: null })}
                  disabled={!ownLeds && !ownPin}
                  className="w-6 h-6 rounded text-purple-300/60 hover:text-white hover:bg-purple-500/10 transition-all text-xs disabled:opacity-0"
                  title="Same as all dancers"
                >
                  ↺
                </button>
              </div>
            )
          }
          return (
            <div key={zone.id} className="flex items-center gap-2">
              <input
                value={zone.name}
                onChange={(e) => updateZone(zone.id, { name: e.target.value })}
                className="flex-1 min-w-0 bg-black/40 border border-white/10 rounded-md px-2 py-1.5 text-white text-xs focus:outline-none focus:border-purple-500/50"
              />
              <select
                value={zone.placement}
                onChange={(e) => {
                  const placement = e.target.value as Placement
                  updateZone(zone.id, { placement })
                  if (placement === 'custom') setDrawing(zone.id)
                }}
                className="w-28 bg-black/40 border border-white/10 rounded-md px-1 py-1.5 text-white text-xs focus:outline-none focus:border-purple-500/50"
                aria-label={`${zone.name} position on the body`}
              >
                {PLACEMENTS.map((pl) => <option key={pl.id} value={pl.id}>{pl.label}</option>)}
                <option value="custom">{PLACEMENT_LABELS.custom}</option>
              </select>
              <button
                onClick={() => {
                  if (zone.placement !== 'custom') updateZone(zone.id, { placement: 'custom', paths: zone.paths ?? [] })
                  setDrawing(zone.id)
                }}
                className={`w-7 h-7 rounded-md border text-xs transition-all ${zone.placement === 'custom' ? 'border-purple-500/50 bg-purple-500/20 text-purple-200' : 'border-white/10 bg-white/5 text-white/50 hover:text-white'}`}
                title="Draw where this strip runs on the costume (front and back)"
                aria-label={`Draw ${zone.name} on the costume`}
              >
                ✎
              </button>
              <input
                type="number"
                min={1}
                max={300}
                value={zone.leds}
                onChange={(e) => updateZone(zone.id, { leds: Math.max(1, Math.min(300, Number(e.target.value) || 1)) })}
                className="w-16 bg-black/40 border border-white/10 rounded-md px-2 py-1.5 text-white text-xs font-mono focus:outline-none focus:border-purple-500/50"
                aria-label={`${zone.name} LED count`}
                title="How many LEDs are on this segment's strip: count them on the costume. Written into the firmware automatically"
              />
              <select
                value={zone.pin ?? ''}
                onChange={(e) => updateZone(zone.id, { pin: e.target.value === '' ? undefined : Number(e.target.value) })}
                className={`w-20 bg-black/40 border rounded-md px-1 py-1.5 text-white text-xs font-mono focus:outline-none focus:border-purple-500/50 ${pinIssues.some((x) => x.level === 'error' && x.message.includes(`GPIO ${pins[i]} `)) ? 'border-red-500/60' : 'border-white/10'}`}
                aria-label={`${zone.name} ESP32 data pin`}
                title="ESP32 GPIO pin this segment's data wire goes to (through ~330 Ω). Segments on the same pin are chained in list order"
              >
                <option value="">GPIO {DEFAULT_PIN}*</option>
                {ESP32_LED_PINS.map((p) => (
                  <option key={p.pin} value={p.pin}>GPIO {p.pin}{p.caution ? ' ⚠' : ''}</option>
                ))}
              </select>
              <span className="w-20 text-white/30 text-[11px] font-mono tabular-nums">
                LED {first}–{first + zone.leds - 1}
              </span>
              <button
                onClick={() => deleteZone(zone.id)}
                className="w-6 h-6 rounded text-red-400/40 hover:text-red-400 hover:bg-red-500/10 transition-all text-xs"
                title="Remove zone"
              >
                ✕
              </button>
            </div>
          )
        })}
      </div>

      {/* ESP32 wiring plan from the pins above */}
      {pinIssues.length > 0 && (
        <ul className="mb-2 flex flex-col gap-0.5">
          {pinIssues.map((x, k) => (
            <li key={k} className={`text-[10px] font-mono ${x.level === 'error' ? 'text-red-400/90' : 'text-yellow-300/70'}`}>{x.level === 'error' ? '✕' : '⚠'} {x.message}</li>
          ))}
        </ul>
      )}
      <button onClick={() => setShowWiring(!showWiring)} className="text-[10px] font-mono text-white/40 hover:text-white mb-2">
        {showWiring ? '▾' : '▸'} ESP32 wiring: {runs.length} strip{runs.length === 1 ? '' : 's'} on {new Set(pins).size} pin{new Set(pins).size === 1 ? '' : 's'}, {totalLeds} LEDs
      </button>
      {showWiring && (
        <table className="w-full mb-3 text-[11px] font-mono text-white/70">
          <thead>
            <tr className="text-white/30 text-[10px]"><th className="text-left font-normal">PIN</th><th className="text-left font-normal">SEGMENTS (chained in this order)</th><th className="text-right font-normal">LEDS</th></tr>
          </thead>
          <tbody>
            {runs.map((r, k) => (
              <tr key={k} className="border-t border-white/5">
                <td className="py-0.5">GPIO {r.pin}</td>
                <td>{r.zones.map((z) => zones[z].name).join(' → ')}</td>
                <td className="text-right tabular-nums">{r.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {dancer !== null && (
        <p className="text-white/30 text-[10px] font-mono mb-4">Segment names, body positions and the brightness cap are shared: change them under ALL DANCERS.</p>
      )}
      {dancer === null && <GlovesSection zones={zones} onAdd={addGloves} onRemove={deleteZone} />}
      {dancer === null && <>
      <div className="flex gap-2 mb-4">
        <input
          placeholder="New zone (e.g. Zone D — back)"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
          className="flex-1 bg-black/40 border border-white/10 rounded-md px-2 py-1.5 text-white text-xs focus:outline-none focus:border-purple-500/50"
        />
        <button
          onClick={handleAdd}
          className="text-[10px] px-3 rounded bg-blue-500/20 border border-blue-500/30 text-blue-400 hover:bg-blue-500/30 transition-all font-mono"
        >
          + ADD ZONE
        </button>
      </div>

      {/* Brightness */}
      <div className="mb-4">
        <div className="flex justify-between text-xs text-white/40 mb-1">
          <span>Brightness cap</span>
          <span className="font-mono">{brightness}%</span>
        </div>
        <input
          type="range"
          min={5}
          max={100}
          step={5}
          value={brightness}
          onChange={(e) => setBrightness(Number(e.target.value))}
          className="w-full h-1 rounded-full appearance-none cursor-pointer accent-purple-500"
          style={{ background: `linear-gradient(to right, #a855f7 ${brightness}%, #ffffff15 ${brightness}%)` }}
        />
      </div>
      </>}

      {/* Power estimate */}
      <div className="grid grid-cols-4 gap-2">
        <Stat label="LEDs" value={String(totalLeds)} />
        <Stat label="Full white" value={`${worstMa} mA`} warn={overLimit} />
        <Stat label="One colour" value={`${typicalMa} mA`} />
        <Stat label={`${POWER_BANK_MAH} mAh bank`} value={runtimeH ? `~${runtimeH.toFixed(1)} h` : '—'} />
      </div>
      {drawingZone && (
        <PathEditor
          zone={drawingZone}
          allZones={zones}
          onChange={(paths) => updateZone(drawingZone.id, { placement: 'custom', paths })}
          onLeds={(leds) => updateZone(drawingZone.id, { leds })}
          onClose={() => setDrawing(null)}
        />
      )}
      <p className={`text-[10px] font-mono mt-3 ${overLimit ? 'text-red-400/80' : 'text-white/20'}`}>
        {overLimit
          ? `Full white would draw over ${CURRENT_LIMIT_MA} mA: lower the brightness cap or the firmware must limit current.`
          : 'Estimates only (60 mA/LED full white, 20 mA one colour, 80 % of the bank usable). Measure on the bench.'}
      </p>
    </div>
  )
}

const GLOVE_PLACEMENTS: Placement[] = ['glove-l', 'glove-r']

/**
 * Gloves are planned but not built yet: set each glove's LED count and data pin here,
 * then add them as two more segments when they are wired.
 */
function GlovesSection({ zones, onAdd, onRemove }: {
  zones: { id: string; name: string; leds: number; placement: Placement; pin?: number }[]
  onAdd: (left: { leds: number; pin: number }, right: { leds: number; pin: number }) => void
  onRemove: (id: string) => void
}) {
  const gloves = zones.filter((z) => GLOVE_PLACEMENTS.includes(z.placement))
  const used = new Set(zones.filter((z) => !GLOVE_PLACEMENTS.includes(z.placement)).map((z) => z.pin ?? DEFAULT_PIN))
  const free = ESP32_LED_PINS.filter((p) => !used.has(p.pin) && !p.caution).map((p) => p.pin)
  const [left, setLeft] = useState({ leds: 12, pin: free[0] ?? DEFAULT_PIN })
  const [right, setRight] = useState({ leds: 12, pin: free.find((p) => p !== (free[0] ?? DEFAULT_PIN)) ?? DEFAULT_PIN })
  const clash = left.pin === right.pin || used.has(left.pin) || used.has(right.pin)

  if (gloves.length) {
    return (
      <div className="mb-4 rounded-lg border border-white/10 bg-black/20 px-3 py-2 flex items-center justify-between gap-3">
        <span className="text-[11px] text-white/60">
          <b className="text-white/80">Gloves</b> added: {gloves.map((g) => `${g.name} ${g.leds} LEDs on GPIO ${g.pin ?? DEFAULT_PIN}`).join(' · ')}. Edit them in the list above.
        </span>
        <button onClick={() => gloves.forEach((g) => onRemove(g.id))} className="shrink-0 text-[10px] font-mono text-red-300/60 hover:text-red-300 underline">
          remove gloves
        </button>
      </div>
    )
  }
  const side = (label: string, v: { leds: number; pin: number }, set: (v: { leds: number; pin: number }) => void) => (
    <label className="flex items-center gap-2 text-[11px] text-white/60">
      <span className="w-20">{label}</span>
      <input
        type="number" min={1} max={300} value={v.leds}
        onChange={(e) => set({ ...v, leds: Math.max(1, Math.min(300, Number(e.target.value) || 1)) })}
        className="w-16 bg-black/40 border border-white/10 rounded-md px-2 py-1 text-white text-xs font-mono focus:outline-none focus:border-purple-500/50"
        aria-label={`${label} LED count`}
      />
      <span className="text-white/30">LEDs on</span>
      <select
        value={v.pin}
        onChange={(e) => set({ ...v, pin: Number(e.target.value) })}
        className="w-20 bg-black/40 border border-white/10 rounded-md px-1 py-1 text-white text-xs font-mono focus:outline-none focus:border-purple-500/50"
        aria-label={`${label} ESP32 data pin`}
      >
        {ESP32_LED_PINS.map((p) => (
          <option key={p.pin} value={p.pin}>GPIO {p.pin}{used.has(p.pin) ? ' (used)' : p.caution ? ' ⚠' : ''}</option>
        ))}
      </select>
    </label>
  )
  return (
    <div className="mb-4 rounded-lg border border-dashed border-white/15 bg-black/20 px-3 py-2">
      <p className="text-[11px] text-white/70 mb-2">
        <b>Gloves</b> <span className="text-white/40">(not wired yet)</span>: once the LEDs are on the gloves, count each glove&apos;s LEDs and pick the pin its data wire goes to, then add them.
      </p>
      <div className="flex flex-col gap-1.5">
        {side('Glove left', left, setLeft)}
        {side('Glove right', right, setRight)}
      </div>
      <div className="flex items-center gap-3 mt-2">
        <button
          onClick={() => onAdd(left, right)}
          disabled={clash}
          className="text-[10px] px-3 py-1 rounded bg-blue-500/20 border border-blue-500/30 text-blue-400 hover:bg-blue-500/30 transition-all font-mono disabled:opacity-40"
        >
          + ADD GLOVES
        </button>
        {clash && <span className="text-[10px] font-mono text-yellow-300/70">Each glove needs its own free pin</span>}
      </div>
    </div>
  )
}

const tab = (on: boolean) =>
  `text-[10px] px-2 py-1 rounded font-mono border transition-all ${on ? 'bg-purple-500/25 border-purple-500/50 text-purple-100' : 'bg-white/5 border-white/10 text-white/50 hover:text-white hover:bg-white/10'}`

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className={`rounded-lg border px-2 py-2 ${warn ? 'border-red-500/40 bg-red-500/10' : 'border-white/5 bg-black/30'}`}>
      <p className="text-white/30 text-[10px] font-mono truncate">{label}</p>
      <p className={`font-mono text-sm tabular-nums ${warn ? 'text-red-300' : 'text-white'}`}>{value}</p>
    </div>
  )
}
