'use client'
import { useRef, useState } from 'react'
import { useCostumeStore } from '@/store/useCostumeStore'
import { useDesignStore } from '@/store/useDesignStore'
import { useShowStore } from '@/store/useShowStore'
import { designFileJson, designImageFromFile, parseDesignFile } from '@/lib/show/costume-design'
import { downloadBlob, safeFileName } from '@/lib/download'
import { confirmDialog } from '@/store/useConfirmStore'

/**
 * Your own costume design in Costume setup: pictures of the sketch or costume
 * (front and back) for the twin and for tracing the LED lines, and a design
 * file to share the whole costume (segments, lines, counts, pins, pictures).
 */
export default function CostumeDesignSection() {
  const { zones, perDancer, brightness, setZones, setBrightness } = useCostumeStore()
  const { front, back, setDesign } = useDesignStore()
  const showName = useShowStore((s) => s.project.name)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const frontInput = useRef<HTMLInputElement>(null)
  const backInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const upload = async (side: 'front' | 'back', file: File | undefined) => {
    if (!file) return
    try {
      setDesign({ [side]: await designImageFromFile(file) })
      setMsg({ ok: true, text: `${side === 'front' ? 'Front' : 'Back'} picture added. The twin shows the front one; trace the strips over it with ✎ on each segment.` })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    }
  }

  const importDesign = async (file: File | undefined) => {
    if (!file) return
    if (file.size > 30 * 1024 * 1024) { setMsg({ ok: false, text: 'That file is too big to be a costume design.' }); return }
    const res = parseDesignFile(await file.text())
    if (!res.ok) { setMsg({ ok: false, text: res.error }); return }
    const { costume, design, name } = res.file
    const leds = costume.zones.reduce((n, z) => n + z.leds, 0)
    if (!(await confirmDialog({
      title: `Use the costume “${name ?? file.name}”?`,
      body: [`${costume.zones.length} segments, ${leds} LEDs.`, 'This replaces the current Costume setup (segments, LED lines, counts and pins).'],
      confirmLabel: 'Use this costume',
    }))) return
    setZones(costume.zones.map((z) => ({ ...z })), name ?? file.name, costume.perDancer ?? {})
    setBrightness(costume.brightness)
    if (design.front || design.back) setDesign({ front: design.front ?? null, back: design.back ?? null })
    setMsg({ ok: true, text: `Costume "${name ?? file.name}" loaded: ${costume.zones.length} segments, ${leds} LEDs${design.front || design.back ? ', with its pictures' : ''}.` })
  }

  const exportDesign = () => {
    const name = `${showName} costume`
    downloadBlob(new Blob([designFileJson(name, { zones, brightness, perDancer }, { front, back })], { type: 'application/json' }), `${safeFileName(name)}.lumacue-costume.json`)
    setMsg({ ok: true, text: 'Design saved as a .lumacue-costume.json file. Import it on another laptop, or send it to someone with the same suit.' })
  }

  const thumb = (side: 'front' | 'back', src: string | undefined, input: React.RefObject<HTMLInputElement | null>) => (
    <div className="flex items-center gap-1.5">
      <button
        onClick={() => input.current?.click()}
        className="relative w-10 h-16 rounded border border-white/10 bg-black/40 overflow-hidden hover:border-purple-400/60 flex items-center justify-center text-white/30 text-lg"
        title={src ? `Change the ${side} picture` : `Upload a picture of the ${side} of the costume (sketch or photo)`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src ? <img src={src} alt={`${side} of the costume`} className="w-full h-full object-contain" /> : '＋'}
      </button>
      <div className="flex flex-col text-[10px] font-mono">
        <span className="text-white/60">{side === 'front' ? 'FRONT' : 'BACK'}</span>
        {src && <button onClick={() => setDesign({ [side]: null })} className="text-left text-white/35 hover:text-red-300">remove</button>}
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void upload(side, e.target.files?.[0]); e.target.value = '' }} />
    </div>
  )

  return (
    <div className="mb-3 rounded-lg border border-white/10 bg-black/20 p-2.5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-white/30 text-[10px] font-mono">YOUR DESIGN</span>
        {thumb('front', front, frontInput)}
        {thumb('back', back, backInput)}
        <div className="flex flex-wrap gap-1.5 ml-auto">
          <button onClick={() => fileInput.current?.click()} className={btn} title="Load a costume someone shared: a .lumacue-costume.json design file, or the costume inside a .lumacue.json show file">⬆ Import design</button>
          <button onClick={exportDesign} className={btn} title="Save this costume (segments, LED lines, counts, pins and pictures) as one file to share">⬇ Export design</button>
          <input ref={fileInput} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { void importDesign(e.target.files?.[0]); e.target.value = '' }} />
        </div>
      </div>
      <p className="text-white/35 text-[10px] mt-1.5">
        Have your own costume? Upload a sketch or photo of it (front and back), then draw each strip over it with ✎, or open <b>✏️ Sketch → Twin</b> (Show Studio, above the twin) to draw on a dummy or let Claude read your sketches. Or import a design file someone shared.
      </p>
      {msg && <p className={`text-[10px] font-mono mt-1 ${msg.ok ? 'text-green-300/80' : 'text-red-300'}`}>{msg.text}</p>}
    </div>
  )
}

const btn = 'text-[10px] px-2 py-1 rounded bg-white/5 border border-white/10 text-white/70 hover:bg-white/10 hover:text-white transition-all font-mono'
