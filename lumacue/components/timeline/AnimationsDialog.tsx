'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { create } from 'zustand'
import { ANIM_HELPERS, ANIM_INPUTS, checkAnimation, compileAnimation, EXAMPLES, MAX_ANIMATIONS, MAX_NAME_LENGTH, STARTER_CODE } from '@/lib/show/animation'
import type { AnimInput } from '@/lib/show/animation'
import { buildLayout } from '@/lib/show/body'
import { ALL_DANCERS, trackLabel, zonesForDancer } from '@/lib/show/model'
import { hexToRgb } from '@/lib/show/render'
import { useShowStore } from '@/store/useShowStore'
import { useCostumeStore } from '@/store/useCostumeStore'
import { confirmDialog } from '@/store/useConfirmStore'
import AnimationLibrary from '@/components/timeline/AnimationLibrary'
import { isLineWide, LIBRARY } from '@/lib/show/animation'

/** Opens the Animations dialog from anywhere (toolbar, Inspector). editId: open that animation; 'new': start a new one; none: the 📚 library. */
export const useAnimationsDialog = create<{ open: { editId: string | null } | null; show: (editId?: string | null) => void; close: () => void }>((set) => ({
  open: null,
  show: (editId = null) => set({ open: { editId } }),
  close: () => set({ open: null }),
}))

const input = 'bg-black/40 border border-white/10 rounded-md px-2 py-1 text-white text-xs focus:outline-none focus:border-purple-500/50'
const btn = 'px-2.5 py-1.5 rounded-md border text-[11px] font-mono transition-all disabled:opacity-30 disabled:cursor-not-allowed'
const btnIdle = `${btn} bg-white/5 border-white/10 text-white/60 hover:bg-white/10 hover:text-white`
const btnMain = `${btn} bg-purple-500/25 border-purple-500/50 text-purple-100 hover:bg-purple-500/35`
const label = 'text-white/30 text-[10px] font-mono tracking-widest mb-1'

/**
 * Custom animations: name it, write its code, add it to the timeline. The code
 * is checked as you type and previewed live on this costume's segments.
 */
export default function AnimationsDialog({ timeMs }: { timeMs: number }) {
  const { open, close } = useAnimationsDialog()
  if (!open) return null
  return <Dialog key={open.editId ?? 'new'} startId={open.editId} timeMs={timeMs} onClose={close} />
}

type Step = { kind: 'library' } | { kind: 'name' } | { kind: 'code'; id: string }

function Dialog({ startId, timeMs, onClose }: { startId: string | null; timeMs: number; onClose: () => void }) {
  const { project, selectedTrack, addAnimation, updateAnimation, deleteAnimation, addClip } = useShowStore()
  // An animation that uses the dancer number plays across the whole line: it goes on the All costumes track.
  const codeTrack = (id: string) => {
    const code = project.animations?.find((a) => a.id === id)?.code ?? ''
    return isLineWide(code) ? ALL_DANCERS : selectedTrack
  }
  const anims = project.animations ?? []
  const [step, setStep] = useState<Step>(() => (startId && anims.some((a) => a.id === startId) ? { kind: 'code', id: startId } : startId === 'new' ? { kind: 'name' } : { kind: 'library' }))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const uses = (id: string) => project.clips.filter((c) => c.anim === id).length

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6" onClick={onClose}>
      <div className="w-full max-w-6xl h-[88vh] rounded-xl border border-white/10 bg-[#0f0f0f] p-5 flex flex-col" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Animations">
        <div className="flex items-center justify-between mb-1">
          <h4 className="text-white font-semibold">Animations</h4>
          <button className={btnIdle} onClick={onClose}>Done</button>
        </div>
        <p className="text-white/40 text-[11px] mb-4">
          Light effects for the costumes. Pick a ready-made one from the 📚 Library, or give a new one a name and write its code; then add it to
          the timeline like any other effect. The same code plays on the stage preview and on the ESP32 costume.
        </p>

        <div className="flex gap-4 flex-1 min-h-0">
          {/* The show's animations */}
          <div className="w-40 lg:w-52 shrink-0 flex flex-col gap-1 overflow-y-auto">
            <button
              className={`${step.kind === 'library' ? btnMain : btnIdle} w-full text-left`}
              onClick={() => setStep({ kind: 'library' })}
              title="Ready-made animations, cyberpunk and multi-costume ones too: preview them on every dancer, add them in one click"
            >
              📚 Library <span className="text-white/40">{LIBRARY.length}</span>
            </button>
            <button
              className={`${step.kind === 'name' ? btnMain : btnIdle} w-full text-left mb-2`}
              onClick={() => setStep({ kind: 'name' })}
              disabled={anims.length >= MAX_ANIMATIONS}
              title={anims.length >= MAX_ANIMATIONS ? `A show can have up to ${MAX_ANIMATIONS} animations` : 'Name a new animation, then write its code'}
            >
              + New animation
            </button>
            <p className={`${label} mt-1 px-1`}>THIS SHOW&apos;S ANIMATIONS</p>
            {!anims.length && <p className="text-white/30 text-[11px] font-mono px-1">None yet: add some from the 📚 Library.</p>}
            {anims.map((a) => {
              const bad = checkAnimation(a.code).problems.length > 0
              const on = step.kind === 'code' && step.id === a.id
              return (
                <button
                  key={a.id}
                  onClick={() => setStep({ kind: 'code', id: a.id })}
                  className={`text-left px-2.5 py-2 rounded-md border text-xs ${on ? 'bg-purple-500/20 border-purple-500/50 text-white' : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'}`}
                >
                  <span className="block truncate">{a.name}</span>
                  <span className={`block text-[10px] font-mono ${bad ? 'text-red-300' : 'text-white/35'}`}>
                    {bad ? 'code has a problem' : `${uses(a.id)} clip${uses(a.id) === 1 ? '' : 's'} on the timeline`}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="flex-1 min-w-0 flex flex-col">
            {step.kind === 'library' ? (
              <AnimationLibrary timeMs={timeMs} onOpen={(id) => setStep({ kind: 'code', id })} onAdded={onClose} />
            ) : step.kind === 'name' ? (
              <NameStep
                taken={anims.map((a) => a.name.toLowerCase())}
                onNext={(name, code) => {
                  const id = addAnimation(name, code)
                  if (id) setStep({ kind: 'code', id })
                }}
              />
            ) : (
              <CodeStep
                key={step.id}
                id={step.id}
                timeMs={timeMs}
                trackText={trackLabel(codeTrack(step.id))}
                onSave={(patch) => updateAnimation(step.id, patch)}
                onAdd={() => { addClip(codeTrack(step.id), timeMs, 'custom', step.id); onClose() }}
                onDelete={async () => {
                  const n = uses(step.id)
                  const name = anims.find((a) => a.id === step.id)?.name ?? ''
                  if (!(await confirmDialog({
                    title: `Delete “${name}”?`,
                    body: n ? [`Its ${n} clip${n === 1 ? '' : 's'} on the timeline will be removed too.`] : undefined,
                    confirmLabel: 'Delete', tone: 'danger',
                  }))) return
                  deleteAnimation(step.id)
                  const rest = anims.filter((a) => a.id !== step.id)
                  setStep(rest.length ? { kind: 'code', id: rest[0].id } : { kind: 'library' })
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Step 1: the name, and what to start from. */
function NameStep({ taken, onNext }: { taken: string[]; onNext: (name: string, code: string) => void }) {
  const [name, setName] = useState('')
  const [from, setFrom] = useState(0)
  const clash = taken.includes(name.trim().toLowerCase())
  const ok = !!name.trim() && !clash
  return (
    <form className="max-w-lg" onSubmit={(e) => { e.preventDefault(); if (ok) onNext(name.trim(), EXAMPLES[from]?.code ?? STARTER_CODE) }}>
      <p className="text-white text-sm font-semibold mb-3">Step 1 of 2 · Name the animation</p>
      <p className={label}>NAME</p>
      <input
        autoFocus
        aria-label="Animation name"
        className={`${input} w-full text-sm py-2`}
        placeholder="e.g. Chorus sparkle"
        maxLength={MAX_NAME_LENGTH}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      {clash && <p className="text-yellow-300/80 text-[11px] mt-1">There is already an animation with this name.</p>}
      <p className={`${label} mt-4`}>START FROM</p>
      <div className="flex flex-wrap gap-1.5">
        {EXAMPLES.map((ex, k) => (
          <button type="button" key={ex.name} onClick={() => setFrom(k)} className={k === from ? btnMain : btnIdle}>{ex.name}</button>
        ))}
      </div>
      <p className="text-white/35 text-[11px] mt-2">You can change all of its code in the next step.</p>
      <button type="submit" className={`${btnMain} mt-5 px-4 py-2`} disabled={!ok}>Next: write the code →</button>
    </form>
  )
}

/** Step 2: the code, checked as you type, with a live preview on the costume. */
function CodeStep({ id, timeMs, trackText, onSave, onAdd, onDelete }: {
  id: string; timeMs: number; trackText: string
  onSave: (patch: { name?: string; code?: string }) => void; onAdd: () => void; onDelete: () => void
}) {
  const anim = useShowStore((s) => s.project.animations?.find((a) => a.id === id))
  const [code, setCode] = useState(anim?.code ?? '')
  const [name, setName] = useState(anim?.name ?? '')
  const [help, setHelp] = useState(false)
  const checked = useMemo(() => checkAnimation(code), [code])
  const dirty = !!anim && (code !== anim.code || name.trim() !== anim.name)
  const ok = checked.problems.length === 0
  const lines = code.split('\n').length
  const numbers = useRef<HTMLPreElement>(null)

  if (!anim) return null
  const save = () => onSave({ code, ...(name.trim() ? { name: name.trim() } : {}) })

  return (
    <div className="flex flex-col xl:flex-row gap-4 flex-1 min-h-0 overflow-y-auto">
      <div className="flex-1 min-w-0 min-h-[360px] flex flex-col">
        <div className="flex items-center gap-2 mb-2">
          <span className="shrink-0 text-white/30 text-[10px] font-mono tracking-widest">STEP 2 OF 2 · CODE FOR</span>
          <input aria-label="Animation name" className={`${input} flex-1 text-sm font-semibold`} maxLength={MAX_NAME_LENGTH} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex flex-1 min-h-0 rounded-md border border-white/10 bg-black/50 overflow-hidden focus-within:border-purple-500/50">
          <pre ref={numbers} aria-hidden className="select-none text-right text-white/20 text-xs font-mono leading-5 py-2 px-2 overflow-hidden">
            {Array.from({ length: lines }, (_, k) => {
              const bad = checked.problems.some((p) => p.line === k + 1)
              return <span key={k} className={bad ? 'text-red-400' : ''}>{k + 1}{'\n'}</span>
            })}
          </pre>
          <textarea
            aria-label="Animation code"
            spellCheck={false}
            className="flex-1 resize-none bg-transparent text-white text-xs font-mono leading-5 py-2 pr-2 focus:outline-none whitespace-pre"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onScroll={(e) => { if (numbers.current) numbers.current.scrollTop = e.currentTarget.scrollTop }}
            onKeyDown={(e) => {
              // Tab indents instead of leaving the box.
              if (e.key === 'Tab') {
                e.preventDefault()
                const el = e.currentTarget, s = el.selectionStart
                setCode(code.slice(0, s) + '  ' + code.slice(el.selectionEnd))
                requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = s + 2 })
              }
              if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); save() }
            }}
          />
        </div>
        <div className="mt-2 min-h-[44px] max-h-24 overflow-y-auto" aria-live="polite">
          {ok
            ? <p className="text-emerald-300/90 text-[11px] font-mono">✓ Code OK: it plays on the stage preview and builds into the ESP32 costume firmware.</p>
            : checked.problems.slice(0, 4).map((p, k) => <p key={k} className="text-red-300 text-[11px] font-mono">Line {p.line}: {p.message}</p>)}
        </div>
        <div className="flex flex-wrap gap-1.5 mt-2 [&>button]:whitespace-nowrap">
          <button className={btnIdle} onClick={save} disabled={!dirty}>{dirty ? 'Save' : 'Saved'}</button>
          <button
            className={btnMain}
            disabled={!ok}
            onClick={() => { save(); onAdd() }}
            title={ok ? `Adds a clip of this animation to ${trackText} at the playhead` : 'Fix the code first'}
          >
            + Add to timeline · {trackText} @ {(timeMs / 1000).toFixed(1)} s
          </button>
          <button className={btnIdle} onClick={() => setHelp((h) => !h)}>{help ? 'Hide' : 'Show'} what the code can use</button>
          <button className={`${btnIdle} ml-auto hover:!text-red-300`} onClick={onDelete}>Delete animation</button>
        </div>
      </div>

      <div className="w-full xl:w-80 shrink-0 flex flex-col gap-3 xl:overflow-y-auto">
        <Preview code={checked.problems.length ? null : code} />
        {help && <Reference />}
        {!help && (
          <div className="text-white/40 text-[11px] leading-relaxed">
            <p className="text-white/60 mb-1">How it works</p>
            The code runs once for every LED, about 100 times a second. Read <code className="text-purple-200">i</code>, <code className="text-purple-200">t</code>, <code className="text-purple-200">x</code>, <code className="text-purple-200">y</code>… and set <code className="text-purple-200">r</code>, <code className="text-purple-200">g</code>, <code className="text-purple-200">b</code> (0–255).
            Colours 1 and 2 and the speed come from the clip, so one animation can be reused in different colours.
          </div>
        )}
      </div>
    </div>
  )
}

/** The animation running on this costume's segments, one row of LEDs per segment. */
function Preview({ code }: { code: string | null }) {
  const zones = useCostumeStore((s) => s.zones)
  const perDancer = useCostumeStore((s) => s.perDancer)
  const props = useCostumeStore((s) => s.props)
  const track = useShowStore((s) => s.selectedTrack)
  const dancer = track === ALL_DANCERS ? 0 : track
  const own = useMemo(() => zonesForDancer(zones, perDancer, dancer, props), [zones, perDancer, dancer, props])
  const layout = useMemo(() => buildLayout(own), [own])
  const [c1, setC1] = useState('#FF0055')
  const [c2, setC2] = useState('#00E5FF')
  const [speed, setSpeed] = useState(50)
  const [durS, setDurS] = useState(4)
  const canvas = useRef<HTMLCanvasElement>(null)
  const settings = useRef({ c1, c2, speed, durS })
  useEffect(() => { settings.current = { c1, c2, speed, durS } }, [c1, c2, speed, durS])

  const ROW = 18, LABEL = 70, W = 320
  const height = Math.max(1, layout.zones.length) * ROW + 4

  useEffect(() => {
    const fn = code ? compileAnimation(code) : null
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    let raf = 0
    const t0 = performance.now()
    const rgb = [0, 0, 0]
    const inp: AnimInput = { i: 0, n: 0, seg: 0, t: 0, dur: 0, x: 0, y: 0, speed: 0, c1: [0, 0, 0], c2: [0, 0, 0] }
    const draw = () => {
      const s = settings.current
      const dur = s.durS * 1000
      inp.t = Math.floor((performance.now() - t0) % dur); inp.dur = dur; inp.speed = s.speed
      inp.c1 = hexToRgb(s.c1); inp.c2 = hexToRgb(s.c2)
      ctx.clearRect(0, 0, W, height)
      layout.zones.forEach((z, seg) => {
        const y0 = 2 + seg * ROW
        ctx.fillStyle = 'rgba(255,255,255,0.4)'
        ctx.font = '10px ui-monospace, monospace'
        ctx.fillText((own[seg]?.name ?? z.id).slice(0, 10), 0, y0 + 12)
        const cell = Math.min(8, (W - LABEL) / Math.max(1, z.count))
        inp.seg = seg; inp.n = z.count
        for (let i = 0; i < z.count; i++) {
          rgb[0] = 0; rgb[1] = 0; rgb[2] = 0
          if (fn) {
            const p = z.points[i]
            inp.i = i
            inp.x = p ? Math.max(0, Math.min(255, Math.round((p.x / 100) * 255))) : 128
            inp.y = p ? Math.max(0, Math.min(255, Math.round((p.y / 200) * 255))) : 128
            fn(inp, rgb)
          }
          ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`
          ctx.fillRect(LABEL + i * cell, y0 + 3, Math.max(1, cell - (cell > 3 ? 1 : 0)), 11)
        }
      })
      raf = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [code, layout, own, height])

  return (
    <div className="rounded-md border border-white/10 bg-black/40 p-2.5">
      <p className={label}>PREVIEW · {track === ALL_DANCERS ? 'DANCER 1' : `DANCER ${track + 1}`}&apos;S COSTUME</p>
      {code === null && <p className="text-red-300/80 text-[10px] font-mono mb-1">Fix the code to see it play.</p>}
      <canvas ref={canvas} width={W} height={height} className="w-full" style={{ imageRendering: 'pixelated' }} />
      <div className="grid grid-cols-2 gap-2 mt-2 text-[10px] text-white/40 font-mono">
        <label className="flex items-center gap-1.5">COLOUR 1 <input type="color" value={c1} onChange={(e) => setC1(e.target.value.toUpperCase())} className="w-7 h-5 bg-transparent" /></label>
        <label className="flex items-center gap-1.5">COLOUR 2 <input type="color" value={c2} onChange={(e) => setC2(e.target.value.toUpperCase())} className="w-7 h-5 bg-transparent" /></label>
        <label className="flex items-center gap-1.5 col-span-2">SPEED <input type="range" min={0} max={100} value={speed} onChange={(e) => setSpeed(+e.target.value)} className="flex-1" /> {speed}</label>
        <label className="flex items-center gap-1.5 col-span-2">CLIP <input type="range" min={1} max={20} value={durS} onChange={(e) => setDurS(+e.target.value)} className="flex-1" /> {durS} s, looping</label>
      </div>
    </div>
  )
}

function Reference() {
  return (
    <div className="rounded-md border border-white/10 bg-black/30 p-2.5 text-[11px] font-mono leading-5">
      <p className={label}>READ</p>
      {ANIM_INPUTS.map((v) => <p key={v.name}><span className="text-purple-200">{v.name}</span> <span className="text-white/40">{v.help}</span></p>)}
      <p className={`${label} mt-2`}>SET</p>
      <p><span className="text-purple-200">r g b</span> <span className="text-white/40">the LED colour, 0–255 (start as the colour already there)</span></p>
      <p className={`${label} mt-2`}>HELPERS</p>
      {Object.entries(ANIM_HELPERS).filter(([, h]) => h.help).map(([k, h]) => <p key={k}><span className="text-purple-200">{k}</span> <span className="text-white/40">{h.help}</span></p>)}
      <p><span className="text-purple-200">PI</span> <span className="text-white/40">3.14159…</span></p>
      <p className={`${label} mt-2`}>WRITE IT LIKE ARDUINO C</p>
      <p className="text-white/40">float / int variables, if / else, for, while, + − * / and comparisons. Use fmod(a, b) instead of %. No strings, arrays or #include.</p>
    </div>
  )
}
