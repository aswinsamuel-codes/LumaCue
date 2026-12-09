'use client'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { maskKey, setAiKey, useAiKeyStore } from '@/store/useAiKeyStore'
import { PROVIDERS, detectProvider, type ProviderId } from '@/lib/ai/providers'
import { signOut, useSessionStore } from '@/store/useSessionStore'
import { confirmDialog } from '@/store/useConfirmStore'

/**
 * 👤 My profile: the signed-in person's own settings. For now, the AI key
 * (Anthropic, OpenAI, Google, OpenRouter, Groq or xAI, recognised by its
 * prefix) and model that ✏️ Sketch → Twin's AI uses. Saved for this person only.
 */
export default function ProfilePanel() {
  const open = useSessionStore((s) => s.profileOpen)
  const user = useSessionStore((s) => s.user)
  // Mounted only while open, so the pasted text is gone when it closes.
  return open && user ? <Panel user={user} /> : null
}

const close = () => useSessionStore.setState({ profileOpen: false })

interface ModelList { provider: ProviderId; models: string[]; suggested: string | null }

async function checkKey(key: string): Promise<ModelList | { error: string }> {
  try {
    const res = await fetch('/api/ai/models', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) })
    const out = await res.json().catch(() => ({ error: `LumaCue’s server answered ${res.status}.` }))
    return res.ok && !out.error ? out as ModelList : { error: String(out.error ?? 'Couldn’t check the key.') }
  } catch {
    return { error: 'Couldn’t reach LumaCue’s server. Is it still running?' }
  }
}

function Panel({ user }: { user: { name: string; role: string } }) {
  const { key, provider, model } = useAiKeyStore()
  const [draft, setDraft] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null)
  const [list, setList] = useState<ModelList | null>(null)
  const [pick, setPick] = useState(model)
  const detected = draft.trim() ? detectProvider(draft) : null

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const save = async () => {
    if (!draft.trim()) { setMsg({ text: 'Paste the key first.', bad: true }); return }
    if (!detected) { setMsg({ text: `LumaCue doesn’t recognise that key. It reads ${Object.values(PROVIDERS).map((p) => `${p.label.split(' (')[0]} (${p.looks})`).join(', ')}.`, bad: true }); return }
    setBusy(true); setMsg({ text: `Checking the key with ${PROVIDERS[detected].label}… (free: no AI call)` })
    const out = await checkKey(draft.trim())
    setBusy(false)
    if ('error' in out) { setMsg({ text: out.error, bad: true }); return }
    setAiKey(draft, out.suggested ?? '')
    setList(out); setPick(out.suggested ?? '')
    setDraft(''); setShow(false)
    setMsg({ text: out.provider === 'anthropic'
      ? 'Saved. ✏️ Sketch → Twin’s AI will use Claude with this key.'
      : `Saved. ${PROVIDERS[out.provider].label}: ${out.models.length} models can read sketches${out.suggested ? `; using ${out.suggested}. Change it below if you like.` : '. Pick one below.'}` })
  }

  const loadModels = async () => {
    setBusy(true); setMsg(null)
    const out = await checkKey(key)
    setBusy(false)
    if ('error' in out) { setMsg({ text: out.error, bad: true }); return }
    setList(out)
  }

  const chooseModel = () => {
    const m = pick.trim()
    if (!m) { setMsg({ text: 'Type or pick a model.', bad: true }); return }
    if (!setAiKey(key, m) || useAiKeyStore.getState().model !== m) { setMsg({ text: 'That isn’t a model name.', bad: true }); return }
    setMsg({ text: `Using ${m}.` })
  }

  const remove = async () => {
    const ok = await confirmDialog({ title: 'Remove your API key?', body: ['The AI in ✏️ Sketch → Twin stops working for you until you paste a key again.'], confirmLabel: 'Remove key', tone: 'danger' })
    if (ok) { setAiKey(''); setList(null); setPick(''); setMsg({ text: 'Key removed.' }) }
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <section role="dialog" aria-modal="true" aria-labelledby="profile-title" className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#111] shadow-2xl">
        <header className="flex items-center gap-3 px-5 py-4 border-b border-white/5">
          <span className="w-9 h-9 rounded-full bg-gradient-to-br from-cyan-500/40 via-purple-500/40 to-pink-500/40 border border-white/10 flex items-center justify-center text-white text-sm font-bold">
            {user.name.trim()[0]?.toUpperCase() ?? '?'}
          </span>
          <div className="flex-1 min-w-0">
            <h2 id="profile-title" className="text-white font-semibold truncate">{user.name}</h2>
            <p className="text-white/40 text-[11px] font-mono tracking-wider">{user.role === 'admin' ? 'ADMIN' : 'PERSON'} · MY PROFILE</p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="text-white/40 hover:text-white text-lg px-2">✕</button>
        </header>

        <div className="p-5 space-y-3">
          <div>
            <p className="text-white/80 text-sm font-semibold">🤖 AI model API key</p>
            <p className="text-white/40 text-xs mt-1">
              Used by <b>✏️ Sketch → Twin → AI</b> to turn your sketches into a digital twin. Paste a key from any of these and LumaCue
              recognises which one it is: {Object.values(PROVIDERS).map((p) => p.label).join(', ')}.
              It’s saved on this computer for you only, sent only to LumaCue here and on to that service, and usage is billed to it.
            </p>
          </div>

          <div className={`rounded-lg border px-3 py-2 text-xs ${key ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-100' : 'border-amber-300/30 bg-amber-300/10 text-amber-100'}`}>
            {key && provider
              ? <>🔑 {PROVIDERS[provider].label} key saved: <span className="font-mono">{maskKey(key)}</span>{model && <> · model <span className="font-mono">{model}</span></>}</>
              : '⚠ No API key yet. Paste one below.'}
          </div>

          <form onSubmit={(e) => { e.preventDefault(); void save() }} className="space-y-1.5">
            <div className="flex gap-2">
              <input type={show ? 'text' : 'password'} value={draft} onChange={(e) => { setDraft(e.target.value); setMsg(null) }} disabled={busy}
                autoComplete="off" spellCheck={false} aria-label="AI API key" placeholder={key ? 'Paste a new key to replace it' : 'sk-ant-…, sk-…, AIza…, sk-or-…, gsk_…, xai-…'}
                className="flex-1 min-w-0 bg-black/40 border border-white/10 rounded-md px-3 py-2 text-white text-xs font-mono focus:outline-none focus:border-purple-500/50 disabled:opacity-50" />
              <button type="button" onClick={() => setShow((v) => !v)} className="text-white/40 hover:text-white text-[11px] underline">{show ? 'hide' : 'show'}</button>
              <button type="submit" disabled={busy} className="px-4 rounded-md bg-gradient-to-r from-cyan-500 via-purple-500 to-pink-500 text-white text-xs font-semibold disabled:opacity-40">{busy ? 'Checking…' : 'Save key'}</button>
            </div>
            {draft.trim() && (
              <p className={`text-[11px] ${detected ? 'text-cyan-200' : 'text-white/40'}`}>
                {detected ? <>Detected: <b>{PROVIDERS[detected].label}</b></> : 'Not recognised yet…'}
              </p>
            )}
          </form>

          {key && provider && provider !== 'anthropic' && (
            <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3 space-y-2">
              <p className="text-white/60 text-xs">Model to use <span className="text-white/30">(it must be able to read pictures)</span></p>
              <form onSubmit={(e) => { e.preventDefault(); chooseModel() }} className="flex gap-2">
                <input list="lc-ai-models" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="AI model" placeholder="model name"
                  className="flex-1 min-w-0 bg-black/40 border border-white/10 rounded-md px-3 py-1.5 text-white text-xs font-mono focus:outline-none focus:border-purple-500/50" />
                <datalist id="lc-ai-models">{list?.models.map((m) => <option key={m} value={m} />)}</datalist>
                <button type="submit" className="px-3 rounded-md border border-white/15 bg-white/10 hover:bg-white/15 text-white text-xs">Use model</button>
              </form>
              {!list && <button type="button" onClick={() => { void loadModels() }} disabled={busy} className="text-white/40 hover:text-white text-[11px] underline disabled:opacity-40">↻ List {PROVIDERS[provider].label} models</button>}
              {list && <p className="text-white/30 text-[10px]">{list.models.length} models listed. Click the box to choose.</p>}
            </div>
          )}
          {key && provider === 'anthropic' && <p className="text-white/30 text-[11px]">Model: <span className="font-mono">{model}</span> (LumaCue’s tested Claude model).</p>}

          {msg && <p role={msg.bad ? 'alert' : 'status'} className={`text-[11px] ${msg.bad ? 'text-red-300' : 'text-emerald-300'}`}>{msg.text}</p>}
          {key && <button type="button" onClick={() => { void remove() }} className="text-red-300/70 hover:text-red-300 text-[11px] underline">Remove my key</button>}
          <p className="text-white/25 text-[10px]">No key? If this computer ran <code>ant auth login</code>, the AI uses that Claude sign-in instead.</p>
        </div>

        <footer className="flex justify-end gap-2 px-5 py-3 border-t border-white/5">
          <button type="button" onClick={() => { close(); void signOut() }} className="px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-white/60 text-xs">Sign out</button>
          <button type="button" onClick={close} className="px-4 py-1.5 rounded-lg border border-white/15 bg-white/10 hover:bg-white/15 text-white text-xs">Done</button>
        </footer>
      </section>
    </div>,
    document.body,
  )
}
