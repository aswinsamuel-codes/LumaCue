'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FlashEvent, FlasherStatus } from '@/lib/flash/flasher'

/**
 * Flash the costume on USB straight from the firmware dialog: pick the board's
 * port, click Flash, and LumaCue builds and uploads the firmware (see /api/flash).
 * `makeFiles` builds the sketch for the chosen dancer (it throws with a message
 * if the show or settings can't be built); `onFlashed` runs after a good upload.
 */
export default function FlashPanel({ dancer, makeFiles, onFlashed, blocked }: {
  dancer: number
  makeFiles: () => Promise<{ path: string; text: string }[]>
  onFlashed: () => void
  /** Why flashing can't start yet (e.g. Wi-Fi details missing), or null. */
  blocked: string | null
}) {
  const [status, setStatus] = useState<FlasherStatus | null>(null)
  const [port, setPort] = useState('')
  const [running, setRunning] = useState(false)
  const [lines, setLines] = useState<string[]>([])
  const [pct, setPct] = useState<number | null>(null)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const alive = useRef(true)
  // Set again on mount: React's development mode mounts, unmounts and mounts again.
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/flash', { cache: 'no-store' })
      if (!res.ok) { setStatus({ ready: false, ports: [], problems: [await res.text()], busy: false }); return }
      const s = (await res.json()) as FlasherStatus
      if (!alive.current) return
      setStatus(s)
      setPort((p) => (s.ports.some((x) => x.address === p) ? p : s.ports[0]?.address ?? ''))
    } catch {
      setStatus({ ready: false, ports: [], problems: ['Couldn\'t reach LumaCue\'s flasher.'], busy: false })
    }
  }, [])
  useEffect(() => {
    // Ask once when the dialog opens; the Refresh button asks again after plugging a board in.
    const t = setTimeout(() => void refresh(), 0)
    return () => clearTimeout(t)
  }, [refresh])

  const flash = async () => {
    setRunning(true); setLines([]); setPct(null); setResult(null)
    try {
      const files = await makeFiles()
      const res = await fetch('/api/flash', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ port, files }) })
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}))
        throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`)
      }
      const reader = res.body.getReader()
      const dec = new TextDecoder()
      let buf = '', ended = false
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        const parts = buf.split('\n')
        buf = parts.pop() ?? ''
        for (const p of parts) {
          if (!p.trim()) continue
          const e = JSON.parse(p) as FlashEvent
          if ('pct' in e) setPct(e.pct)
          else if (e.stage === 'done') { ended = true; setPct(100); setResult({ ok: true, text: e.text }); onFlashed() }
          else if (e.stage === 'error') { ended = true; setResult({ ok: false, text: e.text }) }
          else setLines((l) => [...l.slice(-5), e.text])
        }
      }
      if (!ended) setResult({ ok: false, text: 'The flasher stopped without saying how it went. Check the board and try again.' })
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message })
    } finally {
      setRunning(false)
      void refresh()
    }
  }

  const noPorts = status?.ready && status.ports.length === 0
  return (
    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.07] p-3 mb-3 text-[11px]">
      <div className="flex flex-wrap items-center gap-2">
        <button
          className="rounded-md border border-emerald-500/60 bg-emerald-500/25 px-4 py-2 text-xs text-emerald-100 hover:bg-emerald-500/35 disabled:opacity-40 disabled:cursor-not-allowed"
          onClick={() => void flash()}
          disabled={running || !status?.ready || !port || !!blocked}
          title={blocked ?? 'Build this firmware and upload it to the board on USB'}
        >
          {running ? 'Flashing…' : `⚡ Flash Dancer ${dancer + 1} to USB board`}
        </button>
        <select
          value={port}
          onChange={(e) => setPort(e.target.value)}
          disabled={running || !status?.ports.length}
          aria-label="USB port of the board"
          className="bg-black/40 border border-white/10 rounded-md px-2 py-1 text-white font-mono disabled:opacity-50"
        >
          {!status?.ports.length && <option value="">{status ? 'no board on USB' : 'looking for boards…'}</option>}
          {status?.ports.map((p) => <option key={p.address} value={p.address}>{p.label}{p.chip ? ` (${p.chip})` : ''}</option>)}
        </select>
        <button className="rounded-md border border-white/10 px-2 py-1 text-white/70 hover:bg-white/10 disabled:opacity-40" onClick={() => void refresh()} disabled={running}>↻ Refresh</button>
        <span className="text-white/45">Plug the costume&apos;s ESP32 into this computer by USB, then Flash. No download or Arduino IDE needed.</span>
      </div>
      {blocked && <p className="mt-2 text-yellow-300/90 font-mono">⚠ {blocked}</p>}
      {status && !status.ready && status.problems.map((p) => <p key={p} className="mt-2 text-yellow-300/90 font-mono">⚠ {p}</p>)}
      {noPorts && !running && <p className="mt-2 text-white/50 font-mono">No board found. Plug it in with a data USB cable (not charge-only), then ↻ Refresh.</p>}
      {(running || lines.length > 0) && (
        <div className="mt-2 rounded-md bg-black/40 p-2 font-mono text-white/60 space-y-0.5">
          {lines.map((l, k) => <p key={k} className="truncate">{l}</p>)}
          {pct !== null && (
            <div className="h-1.5 rounded bg-white/10 overflow-hidden mt-1">
              <div className="h-full bg-emerald-400 transition-all" style={{ width: `${pct}%` }} />
            </div>
          )}
        </div>
      )}
      {result && <p className={`mt-2 font-mono ${result.ok ? 'text-green-300' : 'text-red-300'}`}>{result.ok ? '✓ ' : '✕ '}{result.text}</p>}
    </div>
  )
}
