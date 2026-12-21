'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FlashEvent, FlasherStatus } from '@/lib/flash/flasher'
import { readZip } from '@/lib/zip'
import { costumeFromFirmware, firmwareFromZip, type FirmwareFile } from '@/lib/flash/firmware-file'
import { COSTUME_TEMPLATES } from '@/lib/show/templates'
import { confirmDialog } from '@/store/useConfirmStore'
import { useCostumeStore } from '@/store/useCostumeStore'
import { sameHotspot } from '@/lib/show/hotspot'

/**
 * Flash the costume on USB straight from the firmware dialog: pick the board's
 * port, click Flash, and LumaCue builds and uploads the firmware (see /api/flash).
 * `makeFiles` builds the sketch for the chosen dancer (it throws with a message
 * if the show or settings can't be built); `onFlashed` runs after a good upload.
 * A firmware downloaded earlier can be picked from disk and flashed as it is.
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
  const [picked, setPicked] = useState<(FirmwareFile & { fileName: string }) | null>(null)
  const [pickError, setPickError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const link = useCostumeStore((s) => s.link)
  const wifiSsid = useCostumeStore((s) => s.wifiSsid)
  const zones = useCostumeStore((s) => s.zones)
  const [used, setUsed] = useState<string | null>(null)

  // Take the picked file's LED counts and pins into Costume setup (for the dancer the file is for).
  const takeSetup = async (fw: FirmwareFile & { fileName: string }) => {
    const d = fw.dancerId - 1
    const plan = costumeFromFirmware(fw, zones, COSTUME_TEMPLATES)
    const { setDancerSegment, setZones } = useCostumeStore.getState()
    if (plan.mode === 'dancer') {
      for (const [i, p] of plan.patches.entries()) {
        const shared = zones[i]
        setDancerSegment(d, p.zoneId, { leds: p.leds === shared.leds ? null : p.leds, pin: p.pin === (shared.pin ?? null) ? null : p.pin })
      }
      setUsed(`Dancer ${fw.dancerId} now has this file's LED counts and pins.`)
      return
    }
    const ok = await confirmDialog({
      title: `Use the costume layout from ${fw.fileName}?`,
      body: [
        `The file has ${fw.segments.length} segments (${fw.leds} LEDs); this show's costume has ${zones.length}.`,
        'The costume layout changes for every dancer: segment names, LED counts and pins become the file’s, and each dancer’s own counts and pins are cleared. Clips stay on the timeline.',
      ],
      confirmLabel: 'Use this layout',
    })
    if (!ok) return
    setZones(plan.zones, `from ${fw.fileName}`)
    setUsed(`Costume layout now from this file: ${fw.segments.length} segments, ${fw.leds} LEDs.`)
  }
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

  const pickFile = async (f: File) => {
    setPickError(null); setPicked(null); setResult(null); setUsed(null)
    if (f.size > 20_000_000) { setPickError('That file is too big to be a LumaCue firmware.'); return }
    try {
      const fw = firmwareFromZip(await readZip(new Uint8Array(await f.arrayBuffer())))
      if ('error' in fw) setPickError(fw.error)
      else setPicked({ ...fw, fileName: f.name })
    } catch (e) {
      setPickError((e as Error).message)
    }
  }

  // `fromFile`: flash the picked download as it is; otherwise build this dancer's firmware now.
  // `overWifi`: send it to the costume over the hotspot instead of the USB port.
  const flash = async (fromFile: boolean, overWifi = false) => {
    setRunning(true); setLines([]); setPct(null); setResult(null)
    try {
      const files = fromFile && picked ? picked.files : await makeFiles()
      const res = await fetch('/api/flash', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(overWifi ? { wifi: true, files } : { port, files }) })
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
          else if (e.stage === 'done') { ended = true; setPct(100); setResult({ ok: true, text: e.text }); if (!fromFile) onFlashed() }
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
  // Flash over Wi-Fi: the costume must be online in Show Mode and not playing the show.
  const wifiCostume = status?.wifi?.costumes.find((c) => c.dancer === dancer + 1 && c.online)
  const wifiWhyNot = !status ? 'Checking the flasher'
    : !status.ready ? 'LumaCue can\'t build firmware here (see above)'
    : !status.wifi ? 'The Wi-Fi link is off here'
    : !status.wifi.open ? 'Press CONNECT WI-FI in Show Mode first, then ↻ Refresh'
    : !wifiCostume ? `Dancer ${dancer + 1} isn't online over Wi-Fi: switch the costume on, wait for it in Show Mode, then ↻ Refresh`
    : wifiCostume.kind === 'studio' ? `Dancer ${dancer + 1} runs LED Dance Studio's firmware (no Wi-Fi updates): flash it by USB`
    : wifiCostume.state === 'running' ? `Dancer ${dancer + 1} is playing the show: BLACKOUT first`
    : null
  return (
    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.07] p-3 mb-3 text-[11px]">
      <div className="flex flex-wrap items-center gap-2">
        <button
          className="rounded-md border border-emerald-500/60 bg-emerald-500/25 px-4 py-2 text-xs text-emerald-100 hover:bg-emerald-500/35 disabled:opacity-40 disabled:cursor-not-allowed"
          onClick={() => void flash(false)}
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
      <div className="mt-2 pt-2 border-t border-emerald-500/20 flex flex-wrap items-center gap-2">
        <button
          className="rounded-md border border-sky-400/60 bg-sky-500/20 px-4 py-2 text-xs text-sky-50 hover:bg-sky-500/30 disabled:opacity-40 disabled:cursor-not-allowed"
          onClick={() => void flash(false, true)}
          disabled={running || !!blocked || !!wifiWhyNot}
          title={blocked ?? wifiWhyNot ?? `Build this firmware and send it to Dancer ${dancer + 1} over the hotspot (${wifiCostume?.ip})`}
        >
          {running ? 'Flashing…' : `📶 Flash Dancer ${dancer + 1} over Wi-Fi`}
        </button>
        <span className="text-white/45">
          {wifiCostume && !wifiWhyNot ? <>Online at <span className="font-mono text-sky-200">{wifiCostume.ip}</span>. </> : wifiWhyNot ? <>{wifiWhyNot}. </> : null}
          Needs firmware with Wi-Fi updates on the costume already (flash it by USB once). The first time, allow <span className="font-mono">espota</span> in the Windows firewall prompt.
        </span>
      </div>
      <div className="mt-2 pt-2 border-t border-emerald-500/20 flex flex-wrap items-center gap-2">
        <span className="text-white/45">Or flash a firmware you downloaded:</span>
        <button type="button" onClick={() => fileInput.current?.click()} disabled={running}
          className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-white/80 hover:bg-white/10 disabled:opacity-40">📂 Choose firmware .zip…</button>
        <input ref={fileInput} type="file" accept=".zip,application/zip" className="hidden" aria-label="Downloaded firmware zip"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void pickFile(f); e.target.value = '' }} />
        {picked && (
          <>
            <span className="font-mono text-cyan-200 truncate max-w-[20rem]" title={picked.fileName}>{picked.fileName}</span>
            <button type="button" onClick={() => void flash(true)} disabled={running || !status?.ready || !port}
              className="rounded-md border border-cyan-400/60 bg-cyan-500/20 px-3 py-1 text-cyan-50 hover:bg-cyan-500/30 disabled:opacity-40">
              {running ? 'Flashing…' : `⚡ Flash this file (Dancer ${picked.dancerId})`}
            </button>
            <button type="button" onClick={() => void takeSetup(picked)} disabled={running}
              title="Copy this file's segment names, LED counts and GPIO pins into Costume setup"
              className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-white/80 hover:bg-white/10 disabled:opacity-40">
              ⤓ Use its LED counts and pins
            </button>
            <button type="button" onClick={() => setPicked(null)} disabled={running} aria-label="Forget the chosen file" className="text-white/40 hover:text-white">✕</button>
          </>
        )}
      </div>
      {picked && (
        <p className="mt-1 text-white/45 font-mono">
          Dancer {picked.dancerId} · {picked.segments.length} segments · {picked.leds} LEDs: {picked.segments.map((z) => `${z.name} ${z.leds} @ GPIO ${z.pin}`).join(' · ')}
          {picked.dancerId !== dancer + 1 && <span className="text-yellow-300/90"> ⚠ This file is for Dancer {picked.dancerId}, not Dancer {dancer + 1}. The board becomes Dancer {picked.dancerId}.</span>}
          <span className="block">
            {picked.link === 'espnow'
              ? <span className="text-yellow-300/90">⚠ No hotspot in this file (ESP-NOW): the costume only works with a base station ESP32.{link === 'wifi' && ' Use ⚡ Flash Dancer above instead to put the show hotspot in.'}</span>
              : link === 'wifi' && wifiSsid.trim() && !sameHotspot(picked.ssid, wifiSsid)
                ? <span className="text-yellow-300/90">⚠ This file joins “{picked.ssid}”, not the show hotspot “{wifiSsid.trim()}”. Use ⚡ Flash Dancer above to put the show hotspot in.</span>
                : <span className="text-white/45">📶 Joins “{picked.ssid}”</span>}
          </span>
          <span className="block text-white/30">It is flashed exactly as downloaded, with the show and Wi-Fi it was made with.</span>
          {used && <span className="block text-emerald-300">✓ {used}</span>}
        </p>
      )}
      {pickError && <p className="mt-1 text-red-300 font-mono">✕ {pickError}</p>}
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
