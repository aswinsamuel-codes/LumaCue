'use client'
import { useEffect, useRef, useState } from 'react'
import { MAX_SKETCHES, aiCostumeToZones, type AiReply, type ChatTurn, type Sketch } from '@/lib/ai/twin'
import { sketchFromFile } from '@/lib/ai/sketch-image'
import { maskKey, useAiKeyStore } from '@/store/useAiKeyStore'
import { PROVIDERS } from '@/lib/ai/providers'
import { useSessionStore } from '@/store/useSessionStore'
import { draftLeds, mergeAiZones, type DraftZone } from '@/lib/show/twin-draft'

interface Shown extends ChatTurn { note?: string; error?: boolean }

const QUICK = [
  'Make the digital twin from my sketches.',
  'Use the LED counts and pins I tell you: ',
  'Split it into one segment per garment.',
]

/**
 * The AI half of Sketch → Twin: the person's Anthropic API key (from their
 * profile: any supported service), their sketches, and a chat with the AI, which returns the segments and LED lines.
 */
export default function AiTwinChat({ draft, onCostume }: { draft: DraftZone[]; onCostume: (zones: DraftZone[]) => void }) {
  const { key, provider, model } = useAiKeyStore()
  const aiName = provider ? PROVIDERS[provider].label : 'Claude'
  const needsModel = !!provider && provider !== 'anthropic' && !model
  const [sketches, setSketches] = useState<(Sketch & { name: string; url: string })[]>([])
  const [chat, setChat] = useState<Shown[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [chat, busy])

  const addFiles = async (files: FileList | File[]) => {
    setUploadError(null)
    const list = Array.from(files).slice(0, MAX_SKETCHES - sketches.length)
    const added: typeof sketches = []
    for (const f of list) {
      try { added.push(await sketchFromFile(f)) } catch (e) { setUploadError((e as Error).message) }
    }
    if (Array.from(files).length > list.length) setUploadError(`Up to ${MAX_SKETCHES} sketches at a time.`)
    setSketches((s) => [...s, ...added].slice(0, MAX_SKETCHES))
  }

  const send = async (message: string) => {
    const m = message.trim()
    if (!m || busy || needsModel) return
    const turns: ChatTurn[] = [...chat.filter((t) => !t.error).map(({ role, text }) => ({ role, text })), { role: 'user', text: m }]
    setChat((c) => [...c, { role: 'user', text: m }])
    setText('')
    setBusy(true)
    try {
      const res = await fetch('/api/ai/twin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key,
          model,
          sketches: sketches.map(({ media_type, data }) => ({ media_type, data })),
          chat: turns,
          draft: { zones: draft },
        }),
      })
      const out = (await res.json().catch(() => ({ error: `LumaCue’s server answered ${res.status}.` }))) as AiReply & { error?: string }
      if (!res.ok || out.error) {
        // The failed question stays on screen but isn't sent again as history.
        setChat((c) => [...c.slice(0, -1), { role: 'user', text: m, error: true }, { role: 'assistant', text: out.error ?? 'Something went wrong.', error: true }])
        return
      }
      let note: string | undefined
      if (out.costume) {
        const zones = aiCostumeToZones(out.costume)
        if (zones.length) {
          const next = mergeAiZones(draft, zones)
          onCostume(next)
          note = `Twin updated: ${next.length} segments, ${draftLeds(next)} LEDs. ↶ Undo change goes back.`
        } else note = 'The AI’s twin had no usable LED lines, so nothing changed.'
      }
      setChat((c) => [...c, { role: 'assistant', text: out.reply, note }])
    } catch {
      setChat((c) => [...c.slice(0, -1), { role: 'user', text: m, error: true }, { role: 'assistant', text: 'Couldn’t reach LumaCue’s server. Is it still running?', error: true }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex-1 min-w-0 flex flex-col min-h-0">
      {/* Key + sketches */}
      <div className="p-4 border-b border-white/5 space-y-3">
        {!key && (
          <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-amber-300/30 bg-amber-300/10 px-3 py-2">
            <span className="text-amber-100 text-xs">⚠ The API key for the AI isn’t pasted in your profile. Add it there to generate the twin from your sketches.</span>
            <button type="button" onClick={() => useSessionStore.setState({ profileOpen: true })}
              className="px-2.5 py-1 rounded-md border border-amber-300/40 bg-amber-300/15 text-amber-50 text-[11px] font-semibold hover:bg-amber-300/25">👤 Open my profile</button>
            <span className="text-amber-100/50 text-[10px] w-full">If this computer already ran <code>ant auth login</code>, you can send without a key.</span>
          </div>
        )}
        {needsModel && (
          <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300/30 bg-amber-300/10 px-3 py-2">
            <span className="text-amber-100 text-xs">⚠ Pick which {aiName} model to use in your profile.</span>
            <button type="button" onClick={() => useSessionStore.setState({ profileOpen: true })}
              className="px-2.5 py-1 rounded-md border border-amber-300/40 bg-amber-300/15 text-amber-50 text-[11px] font-semibold hover:bg-amber-300/25">👤 Open my profile</button>
          </div>
        )}
        {key && (
          <p className="text-white/35 text-[11px]">
            🔑 Using {aiName}{model ? ` (${model})` : ''} with the key from your profile ({maskKey(key)}). Usage is billed to that key.{' '}
            <button type="button" onClick={() => useSessionStore.setState({ profileOpen: true })} className="underline hover:text-white">Change</button>
          </p>
        )}

        <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void addFiles(e.dataTransfer.files) }}
          className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-3 flex items-center gap-3 overflow-x-auto">
          {sketches.map((s, i) => (
            <div key={i} className="relative shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element -- local data URL thumbnail */}
              <img src={s.url} alt={s.name} className="h-20 w-auto rounded-md border border-white/10 bg-white" />
              <button type="button" onClick={() => setSketches((x) => x.filter((_, j) => j !== i))} aria-label={`Remove ${s.name}`}
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-black border border-white/20 text-white/70 text-[10px] hover:text-red-300">✕</button>
            </div>
          ))}
          {sketches.length < MAX_SKETCHES && (
            <button type="button" onClick={() => fileInput.current?.click()}
              className="shrink-0 h-20 px-4 rounded-md border border-white/10 bg-white/5 text-white/60 text-xs hover:bg-white/10">
              ⬆ Upload sketches<br /><span className="text-white/30">or drop them here · up to {MAX_SKETCHES}</span>
            </button>
          )}
          <input ref={fileInput} type="file" accept="image/*" multiple className="hidden"
            onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = '' }} />
          {!sketches.length && <p className="text-white/30 text-[11px]">Photos or drawings of the cap, jacket, belt, pants, shoes… one picture per piece is fine.</p>}
        </div>
        {uploadError && <p className="text-red-300 text-[11px]" role="alert">⚠ {uploadError}</p>}
      </div>

      {/* Chat */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
        {!chat.length && (
          <div className="text-white/40 text-sm max-w-xl space-y-2">
            <p>Upload your sketches, then ask {aiName} to make the twin. Tell it what you know: LED counts per strip, which GPIO pin each strip uses, which parts are one strip.</p>
            <p className="text-white/25 text-xs">The AI draws every segment on the twin; you can keep chatting (“the belt has two rows”, “add gloves, no pin yet”) or fix lines by hand in ✏️ Draw on the dummy.</p>
          </div>
        )}
        {chat.map((t, i) => (
          <div key={i} className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap ${t.role === 'user'
              ? `bg-purple-500/20 border border-purple-500/30 text-white ${t.error ? 'opacity-50' : ''}`
              : t.error ? 'bg-red-500/10 border border-red-500/20 text-red-200' : 'bg-white/5 border border-white/10 text-white/85'}`}>
              {t.text}
              {t.note && <p className="mt-2 text-emerald-300 text-xs font-mono">✓ {t.note}</p>}
            </div>
          </div>
        ))}
        {busy && <p className="text-white/40 text-xs font-mono animate-pulse">{aiName} is looking at the sketches…</p>}
        <div ref={end} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); void send(text) }} className="p-3 border-t border-white/5 space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {QUICK.map((q) => (
            <button key={q} type="button" onClick={() => (q.endsWith(': ') ? setText(q) : void send(q))} disabled={busy || needsModel}
              className="px-2.5 py-1 rounded-full border border-white/10 bg-white/5 text-white/60 text-[11px] hover:bg-white/10 disabled:opacity-30">{q.replace(/: $/, '…')}</button>
          ))}
        </div>
        <div className="flex gap-2">
          <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 4000))} rows={2} disabled={busy}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(text) } }}
            placeholder="e.g. Hat 63 LEDs on GPIO 16, belt has two rows, 58 LEDs on GPIO 13…"
            className="flex-1 resize-none bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-purple-500/50 disabled:opacity-50" />
          <button type="submit" disabled={busy || !text.trim() || needsModel}
            className="px-5 rounded-lg bg-gradient-to-r from-cyan-500 via-purple-500 to-pink-500 text-white text-sm font-semibold disabled:opacity-30">Send</button>
        </div>
      </form>
    </section>
  )
}
