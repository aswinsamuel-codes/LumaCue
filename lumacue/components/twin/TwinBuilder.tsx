'use client'
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { MAX_PATHS, sampleZone, type Side } from '@/lib/show/body'
import { ESP32_LED_PINS } from '@/lib/show/esp32-pins'
import { COSTUME_TEMPLATES } from '@/lib/show/templates'
import {
  MAX_DRAFT_SEGMENTS, draftLeds, draftProblem, editablePaths, newZoneId, withPaths, type DraftZone,
} from '@/lib/show/twin-draft'
import { LineCanvas, addPointToPaths, undoPoint } from '@/components/costume/LineCanvas'
import { STRIP_PIECES, mirrorLine, placePiece, reverseLine, rotateLine, scaleLine } from '@/lib/show/strip-pieces'
import type { StripPath } from '@/lib/show/body'
import AiTwinChat from '@/components/twin/AiTwinChat'
import { useCostumeStore, type CostumeZone } from '@/store/useCostumeStore'
import { useDesignStore } from '@/store/useDesignStore'
import { confirmDialog } from '@/store/useConfirmStore'

type Tab = 'draw' | 'ai'

/** Where a segment's LEDs land; nothing until a drawn segment has a line (no placeholder belt). */
const ledsOf = (z: DraftZone) => (z.placement === 'custom' && !(z.paths ?? []).some((p) => p.points.length) ? [] : sampleZone(z))

const BTN = 'px-3 py-1.5 rounded-lg border text-xs transition-all disabled:opacity-30'
const IDLE = `${BTN} border-white/10 bg-white/5 text-white/70 hover:bg-white/10 hover:text-white`
const ON = `${BTN} border-purple-500/50 bg-purple-500/20 text-purple-100`
const INPUT = 'bg-black/40 border border-white/10 rounded-md px-2 py-1 text-white text-xs focus:outline-none focus:border-purple-500/50'

/**
 * Sketch → Twin: a full-screen place to build the costume's digital twin.
 *  - Draw: a plain dummy figure; add segments, set their LED counts and pins,
 *    click where each strip runs (front and back).
 *  - AI from sketch: upload sketches, chat with the AI (the key in the person's
 *    profile: Claude, GPT, Gemini…), and it draws the segments.
 * Both edit one working copy; "Use as the costume" puts it in Costume setup.
 */
export default function TwinBuilder({ onClose }: { onClose: () => void }) {
  const zones = useCostumeStore((s) => s.zones)
  const design = useDesignStore()
  const [tab, setTab] = useState<Tab>('draw')
  const [draft, setDraft] = useState<DraftZone[]>(() => zones.map((z) => ({ ...z })))
  const [active, setActive] = useState<string | null>(() => zones[0]?.id ?? null)
  const [newLine, setNewLine] = useState(false)
  const [usePicture, setUsePicture] = useState(true)
  const [history, setHistory] = useState<DraftZone[][]>([])
  const [mode, setMode] = useState<'draw' | 'arrange'>('draw')
  const [selLine, setSelLine] = useState<number | null>(null)
  const [pieceLeds, setPieceLeds] = useState(20)

  const seg = draft.find((z) => z.id === active) ?? null
  const segPaths = useMemo(() => (seg ? editablePaths(seg) : []), [seg])
  const segLeds = useMemo(() => (seg ? ledsOf(seg) : []), [seg])
  const others = useMemo(() => draft.filter((z) => z.id !== active).flatMap(ledsOf), [draft, active])
  const all = useMemo(() => draft.flatMap(ledsOf), [draft])
  const problem = draftProblem(draft)

  /** Change the draft; big changes (AI, blank, remove) can be undone with ↶ Undo change. */
  const change = (next: DraftZone[], keep = false) => {
    if (keep) setHistory((h) => [...h.slice(-19), draft])
    setDraft(next)
  }
  const patch = (id: string, p: Partial<DraftZone>) => change(draft.map((z) => (z.id === id ? { ...z, ...p } : z)))
  const setPaths = (id: string, paths: ReturnType<typeof editablePaths>) => change(draft.map((z) => (z.id === id ? withPaths(z, paths) : z)))

  const pick = (id: string | null) => { setActive(id); setSelLine(null); setNewLine(false) }

  /** Drop a ready-made strip piece: onto the chosen segment as a new line, or as a new segment. */
  const dropPiece = (side: Side) => (pieceId: string, at: { x: number; y: number }) => {
    const piece = STRIP_PIECES.find((p) => p.id === pieceId)
    if (!piece) return
    const line = placePiece(piece, at, side)
    if (seg && segPaths.length < MAX_PATHS) {
      const hadLines = segPaths.some((p) => p.points.length)
      change(draft.map((z) => (z.id === seg.id ? { ...withPaths(z, [...segPaths, line]), leds: Math.min(300, hadLines ? z.leds + pieceLeds : pieceLeds) } : z)), true)
      setSelLine(segPaths.length)
    } else {
      if (draft.length >= MAX_DRAFT_SEGMENTS) return
      const id = newZoneId(new Set(draft.map((z) => z.id)))
      change([...draft, { id, name: `${piece.label} strip ${draft.length + 1}`, leds: pieceLeds, placement: 'custom', paths: [line] }], true)
      setActive(id)
      setSelLine(0)
    }
    setMode('arrange')
  }

  const setLine = (i: number, path: StripPath) => {
    if (!seg) return
    setPaths(seg.id, segPaths.map((p, k) => (k === i ? path : p)))
  }
  const sel = selLine !== null && segPaths[selLine] ? selLine : null
  const editSel = (f: (p: StripPath) => StripPath) => { if (sel !== null) setLine(sel, f(segPaths[sel])) }

  const point = (side: Side) => (pt: { x: number; y: number }) => {
    if (!seg) return
    const next = addPointToPaths(segPaths, side, pt, newLine)
    if (!next) return
    setPaths(seg.id, next)
    setNewLine(false)
  }

  const addSegment = () => {
    if (draft.length >= MAX_DRAFT_SEGMENTS) return
    const id = newZoneId(new Set(draft.map((z) => z.id)))
    change([...draft, { id, name: `Segment ${draft.length + 1}`, leds: 30, placement: 'custom', paths: [] }])
    pick(id)
  }

  const removeSegment = (id: string) => {
    const rest = draft.filter((z) => z.id !== id)
    change(rest, true)
    if (active === id) pick(rest[0]?.id ?? null)
  }

  const blank = async () => {
    if (draft.length && !(await confirmDialog({ title: 'Start from a blank dummy?', body: ['All segments in this builder are cleared. Your Costume setup doesn’t change until you click “Use as the costume”. ↶ Undo change brings them back.'], confirmLabel: 'Start blank' }))) return
    change([], true)
    setActive(null)
  }

  const undoChange = () => {
    const prev = history[history.length - 1]
    if (!prev) return
    setHistory((h) => h.slice(0, -1))
    setDraft(prev)
    if (!prev.some((z) => z.id === active)) setActive(prev[0]?.id ?? null)
  }

  const fromAi = (next: DraftZone[]) => {
    change(next, true)
    if (!next.some((z) => z.id === active)) setActive(next[0]?.id ?? null)
  }

  const apply = async () => {
    if (problem) return
    const gone = zones.filter((z) => !draft.some((d) => d.id === z.id))
    const ok = await confirmDialog({
      title: `Use this twin as the costume?`,
      body: [
        `${draft.length} segments, ${draftLeds(draft)} LEDs replace the Costume setup${gone.length ? `. Removed: ${gone.map((z) => z.name).join(', ')} (their cues stop lighting anything)` : ''}.`,
        'Download or flash the costume firmware again afterwards so the suits know the new layout.',
      ],
      confirmLabel: 'Use as the costume',
    })
    if (!ok) return
    const s = useCostumeStore.getState()
    const ids = new Set(draft.map((z) => z.id))
    // Per-dancer LED counts and pins stay for segments that are still there.
    const perDancer = Object.fromEntries(Object.entries(s.perDancer).map(([d, own]) => [d, Object.fromEntries(Object.entries(own).filter(([id]) => ids.has(id)))]))
    s.setZones(draft.map((z) => ({ ...z }) as CostumeZone), 'Sketch → Twin', perDancer)
    onClose()
  }

  const leave = async () => {
    const changed = JSON.stringify(draft) !== JSON.stringify(zones)
    if (changed && !(await confirmDialog({ title: 'Close without using this twin?', body: ['The changes in this builder are lost. Your Costume setup stays as it was.'], confirmLabel: 'Close', tone: 'danger' }))) return
    onClose()
  }

  const pinsTaken = new Map(draft.filter((z) => z.pin !== undefined).map((z) => [z.pin!, z.name]))
  const front = usePicture ? design.front : undefined
  const back = usePicture ? design.back : undefined

  return createPortal(
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[55] flex flex-col bg-[#0A0A0A]">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-white/5 bg-black/40">
        <button type="button" onClick={() => { void leave() }} className={IDLE}>← Back</button>
        <div className="min-w-0">
          <h2 className="text-white font-semibold tracking-wide">✏️ Sketch → Twin</h2>
          <p className="text-white/40 text-[11px]">Draw the LED strips on the dummy, or let the AI read your sketches. Nothing changes until you click “Use as the costume”.</p>
        </div>
        <div className="flex gap-1 ml-4" role="tablist">
          <button role="tab" aria-selected={tab === 'draw'} onClick={() => setTab('draw')} className={tab === 'draw' ? ON : IDLE}>✏️ Draw on the dummy</button>
          <button role="tab" aria-selected={tab === 'ai'} onClick={() => setTab('ai')} className={tab === 'ai' ? ON : IDLE}>🤖 AI from your sketch</button>
        </div>
        <span className="flex-1" />
        <button type="button" onClick={undoChange} disabled={!history.length} className={IDLE}>↶ Undo change</button>
        <select value="" aria-label="Start from a template" className={`${INPUT} py-1.5`}
          onChange={(e) => {
            const t = COSTUME_TEMPLATES.find((x) => x.id === e.target.value)
            if (!t) return
            const next = t.zones.map((z) => ({ ...z }))
            change(next, true)
            pick(next[0]?.id ?? null)
          }}>
          <option value="">Start from a template…</option>
          {COSTUME_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <button type="button" onClick={() => { void blank() }} className={IDLE}>Blank dummy</button>
        <span className="text-white/40 text-xs font-mono">{draft.length} seg · {draftLeds(draft)} LEDs</span>
        <button type="button" onClick={() => { void apply() }} disabled={!!problem} title={problem ?? undefined}
          className="px-4 py-2 rounded-lg bg-gradient-to-r from-cyan-500 via-purple-500 to-pink-500 text-white text-sm font-semibold hover:opacity-90 active:scale-95 transition-all disabled:opacity-30">
          Use as the costume
        </button>
      </div>
      {problem && draft.length > 0 && <p className="px-4 py-1.5 text-amber-200/70 text-[11px] bg-amber-500/5 border-b border-amber-500/10">⚠ {problem}</p>}

      <div className="flex flex-1 min-h-0">
        {/* Segments */}
        <aside className="w-72 shrink-0 flex flex-col border-r border-white/5">
          <p className="text-white/25 text-[10px] font-mono tracking-widest px-4 pt-3 pb-2">SEGMENTS (ONE LED STRIP EACH)</p>
          <ul className="flex-1 overflow-y-auto px-2 space-y-1.5 pb-2">
            {draft.map((z) => (
              <li key={z.id}>
                <div onClick={() => { if (active !== z.id) pick(z.id) }}
                  className={`rounded-lg border p-2 space-y-1.5 cursor-pointer ${active === z.id ? 'border-purple-500/40 bg-purple-500/10' : 'border-white/5 bg-white/[0.02] hover:bg-white/5'}`}>
                  <div className="flex items-center gap-1.5">
                    <input value={z.name} onChange={(e) => patch(z.id, { name: e.target.value.slice(0, 40) })} aria-label="Segment name" className={`${INPUT} flex-1 min-w-0`} />
                    <button type="button" onClick={(e) => { e.stopPropagation(); removeSegment(z.id) }} aria-label={`Remove ${z.name}`} className="text-white/30 hover:text-red-300 text-xs px-1">✕</button>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-white/40">
                    <input type="number" min={1} max={300} value={z.leds} onChange={(e) => patch(z.id, { leds: Math.max(1, Math.min(300, Number(e.target.value) || 1)) })}
                      aria-label="LEDs" className={`${INPUT} w-16 font-mono`} /> LEDs
                    <select value={z.pin ?? ''} onChange={(e) => patch(z.id, { pin: e.target.value === '' ? undefined : Number(e.target.value) })} aria-label="GPIO pin" className={`${INPUT} ml-auto`}>
                      <option value="">no pin yet</option>
                      {ESP32_LED_PINS.map((p) => (
                        <option key={p.pin} value={p.pin}>GPIO {p.pin}{pinsTaken.has(p.pin) && pinsTaken.get(p.pin) !== z.name ? ` (${pinsTaken.get(p.pin)})` : ''}{p.caution ? ' ⚠' : ''}</option>
                      ))}
                    </select>
                  </div>
                  <p className="text-[10px] font-mono text-white/30">
                    {z.placement === 'custom' ? `${(z.paths ?? []).length} line${(z.paths ?? []).length === 1 ? '' : 's'} drawn` : 'ready-made shape (draw to change)'}
                  </p>
                </div>
              </li>
            ))}
            {!draft.length && <li className="text-white/30 text-xs px-2 py-4">No segments yet. Add one and draw it on the dummy, or use 🤖 AI from your sketch.</li>}
          </ul>
          <div className="p-2 border-t border-white/5">
            <button type="button" onClick={addSegment} disabled={draft.length >= MAX_DRAFT_SEGMENTS}
              className="w-full py-2 rounded-lg border border-dashed border-white/15 text-white/60 text-sm hover:bg-white/5 disabled:opacity-30">＋ Add segment</button>
          </div>
        </aside>

        {/* Both tabs stay mounted so the chat and its sketches survive switching */}
        <section className={tab === 'draw' ? 'flex-1 min-w-0 overflow-auto p-4' : 'hidden'}>
            {/* Ready-made strip pieces: drag onto the dummy (or click to drop one on the chest) */}
            <div className="mb-3 rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-white/30 text-[10px] font-mono tracking-widest mr-1">LED STRIP PIECES</span>
                {STRIP_PIECES.map((p) => (
                  <button key={p.id} type="button" draggable
                    onDragStart={(e) => { e.dataTransfer.setData('application/x-lumacue-piece', p.id); e.dataTransfer.effectAllowed = 'copy' }}
                    onClick={() => dropPiece('front')(p.id, { x: 50, y: 75 })}
                    title={`Drag the ${p.label.toLowerCase()} piece onto the dummy (${pieceLeds} LEDs), or click to drop it on the chest`}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-cyan-500/25 bg-cyan-500/5 text-cyan-100 text-xs hover:bg-cyan-500/15 cursor-grab active:cursor-grabbing">
                    <span className="text-base leading-none">{p.icon}</span>{p.label}
                  </button>
                ))}
                <label className="flex items-center gap-1.5 text-[11px] text-white/50 ml-auto">
                  <input type="number" min={1} max={300} value={pieceLeds} onChange={(e) => setPieceLeds(Math.max(1, Math.min(300, Number(e.target.value) || 1)))}
                    className={`${INPUT} w-16 font-mono`} aria-label="LEDs per piece" /> LEDs per piece
                </label>
              </div>
              <p className="text-white/30 text-[10px] mt-1.5">
                Drop a piece onto the dummy: it becomes a line of {seg ? `“${seg.name}”` : 'a new segment'} and adds its LEDs. Then drag it into place, pull the ■ corner to make it smaller or bigger, and the ● handle to turn it.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 mb-3">
              <p className="text-white text-sm font-semibold mr-2">{seg ? seg.name : 'Pick or add a segment on the left'}</p>
              <div className="flex gap-1">
                <button type="button" className={mode === 'draw' ? ON : IDLE} onClick={() => { setMode('draw'); setSelLine(null) }}>✏️ Draw points</button>
                <button type="button" className={mode === 'arrange' ? ON : IDLE} onClick={() => setMode('arrange')}>✋ Move &amp; resize</button>
              </div>
              {mode === 'draw' ? (<>
                <button type="button" className={newLine ? ON : IDLE} onClick={() => setNewLine(true)} disabled={!seg || !segPaths.length || segPaths.length >= MAX_PATHS}>＋ New line</button>
                <button type="button" className={IDLE} onClick={() => seg && setPaths(seg.id, undoPoint(segPaths))} disabled={!seg || !segPaths.length}>↶ Undo point</button>
              </>) : (<>
                <button type="button" className={IDLE} disabled={sel === null} onClick={() => editSel((p) => scaleLine(p, 0.85))} title="Make the selected line smaller">− Smaller</button>
                <button type="button" className={IDLE} disabled={sel === null} onClick={() => editSel((p) => scaleLine(p, 1.15))} title="Make the selected line bigger">＋ Bigger</button>
                <button type="button" className={IDLE} disabled={sel === null} onClick={() => editSel((p) => rotateLine(p, -15))}>⟲ 15°</button>
                <button type="button" className={IDLE} disabled={sel === null} onClick={() => editSel((p) => rotateLine(p, 15))}>⟳ 15°</button>
                <button type="button" className={IDLE} disabled={sel === null} onClick={() => editSel(mirrorLine)} title="Move it to the other half of the body (left ↔ right)">⇋ Mirror</button>
                <button type="button" className={IDLE} disabled={sel === null} onClick={() => editSel(reverseLine)} title="The data wire enters at the other end (green dot)">⇄ Flip direction</button>
                <button type="button" className={IDLE} disabled={sel === null || !seg || segPaths.length >= MAX_PATHS}
                  onClick={() => { if (seg && sel !== null) { setPaths(seg.id, [...segPaths, mirrorLine(segPaths[sel])]); setSelLine(segPaths.length) } }}
                  title="Add a mirrored copy on the other half of the body (the other sleeve, the other shoe)">⧉ Copy to other side</button>
                <button type="button" className={`${IDLE} hover:text-red-300`} disabled={sel === null}
                  onClick={() => { if (seg && sel !== null) { setPaths(seg.id, segPaths.filter((_, k) => k !== sel)); setSelLine(null) } }}>✕ Delete line</button>
              </>)}
              <button type="button" className={IDLE} onClick={() => { if (seg) { setPaths(seg.id, []); setSelLine(null) } }} disabled={!seg || !segPaths.length}>Clear lines</button>
              {(design.front || design.back) && (
                <label className="flex items-center gap-1.5 text-xs text-white/50 ml-2">
                  <input type="checkbox" checked={usePicture} onChange={(e) => setUsePicture(e.target.checked)} /> Trace over my costume picture
                </label>
              )}
            </div>
            <p className="text-white/40 text-xs mb-3 max-w-3xl">
              {mode === 'draw'
                ? <>Click along the dummy where the strip runs, starting where the data wire comes in (green dot). LEDs are spread evenly along the lines in the order you draw. Use <b>＋ New line</b> for another piece of the same strip (the other lapel, a second row). Front and back are separate drawings.</>
                : <>Click a line of {seg ? `“${seg.name}”` : 'the segment'} to pick it, drag it to move it, pull the ■ corner to resize and the ● handle to turn it. Other segments’ LEDs show faintly; pick their segment on the left to move them.</>}
            </p>
            <div className="flex flex-wrap gap-6">
              {(['front', 'back'] as const).map((side) => (
                <div key={side}>
                  <p className="text-white/30 text-[10px] font-mono tracking-widest mb-1.5">{side === 'front' ? 'FRONT (AS THE AUDIENCE SEES IT)' : 'BACK'}</p>
                  <LineCanvas side={side} paths={segPaths} leds={segLeds} others={others} picture={side === 'front' ? front : back}
                    onPoint={seg && mode === 'draw' ? point(side) : undefined} className="w-[280px] h-[560px]"
                    onDropPiece={dropPiece(side)}
                    arrange={mode === 'arrange' && seg ? { selected: sel, onSelect: setSelLine, onLine: setLine } : undefined}
                    label={`${side} of the dummy${seg ? `: ${mode === 'draw' ? 'click to draw' : 'drag to arrange'} ${seg.name}` : ''}`} />
                </div>
              ))}
            </div>
        </section>
        <div className={tab === 'ai' ? 'contents' : 'hidden'}>
            <AiTwinChat draft={draft} onCostume={fromAi} />
            <aside className="w-[300px] shrink-0 border-l border-white/5 p-3 overflow-y-auto">
              <p className="text-white/25 text-[10px] font-mono tracking-widest mb-2">THE TWIN NOW</p>
              <div className="flex gap-2">
                {(['front', 'back'] as const).map((side) => (
                  <LineCanvas key={side} side={side} paths={[]} leds={all} others={[]} picture={side === 'front' ? front : back}
                    className="w-[132px] h-[264px]" label={`${side} of the twin`} />
                ))}
              </div>
              <p className="text-white/30 text-[11px] mt-2">Fix any line by hand in ✏️ Draw on the dummy, then “Use as the costume”.</p>
            </aside>
        </div>
      </div>
    </div>,
    document.body,
  )
}
