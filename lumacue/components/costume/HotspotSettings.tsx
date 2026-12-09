'use client'
import { useState } from 'react'
import { useCostumeStore } from '@/store/useCostumeStore'
import { useFirmwareStore } from '@/store/useFirmwareStore'
import { useShowStore } from '@/store/useShowStore'
import { hotspotProblems } from '@/lib/show/firmware-bundle'
import { hotspotStatus, type HotspotStatus } from '@/lib/show/hotspot'

/**
 * 📶 Show hotspot: the one Wi-Fi network (phone hotspot or router) every ESP32
 * costume joins, and this computer too. Set once per show; written into every
 * firmware LumaCue downloads or flashes, so those wait until it's filled in.
 * Saved in the signed-in person's workspace on this computer, password included.
 *
 * `advanced`: also offer ESP-NOW with a base station ESP32 (instead of Wi-Fi).
 * `dancers`: list each dancer with whether their last firmware joins this hotspot.
 */
export default function HotspotSettings({ advanced = false, dancers = false }: { advanced?: boolean; dancers?: boolean }) {
  const { link, wifiSsid, wifiPassword, wifiOpen, setLink, costumes } = useCostumeStore()
  const [show, setShow] = useState(false)
  const problems = hotspotProblems({ mode: link, ssid: wifiSsid, password: wifiPassword, open: wifiOpen })
  const field = 'bg-black/40 border border-white/15 rounded-md px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-cyan-400/60'

  return (
    <section aria-label="Show hotspot"
      className={`rounded-lg border p-3 mb-3 text-[11px] ${link === 'wifi' && problems.length ? 'border-amber-300/40 bg-amber-300/[0.07]' : 'border-cyan-400/30 bg-cyan-400/[0.06]'}`}>
      <div className="flex flex-wrap items-baseline gap-2 mb-2">
        <span className="text-white/80 text-xs font-semibold">📶 Show hotspot</span>
        <span className="text-white/40">one network for every costume and this computer: a phone hotspot or a router</span>
      </div>

      {link === 'wifi' ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input value={wifiSsid} onChange={(e) => setLink({ wifiSsid: e.target.value })} placeholder="Hotspot name (SSID)" maxLength={32}
              aria-label="Hotspot name" spellCheck={false} autoComplete="off" className={`w-48 ${field}`} />
            <input type={show ? 'text' : 'password'} value={wifiPassword} onChange={(e) => setLink({ wifiPassword: e.target.value })}
              placeholder={wifiOpen ? 'no password' : 'Hotspot password'} maxLength={63} autoComplete="off" disabled={wifiOpen}
              aria-label="Hotspot password" title="Written into the costume firmware and saved in your profile on this computer"
              className={`w-44 ${field} disabled:opacity-40`} />
            <button type="button" onClick={() => setShow((v) => !v)} className="text-white/40 hover:text-white underline">{show ? 'hide' : 'show'}</button>
            <label className="flex items-center gap-1.5 text-white/50">
              <input type="checkbox" checked={wifiOpen} onChange={(e) => setLink({ wifiOpen: e.target.checked, ...(e.target.checked ? { wifiPassword: '' } : {}) })} /> No password
            </label>
            {problems.length === 0 && <span className="text-green-300 font-mono">✓ costumes will join “{wifiSsid.trim()}”</span>}
          </div>
          {problems.map((m) => <p key={m} className="mt-1.5 text-amber-200 font-mono">⚠ {m}. Without it the costume can’t connect.</p>)}
          <p className="mt-1.5 text-white/35">
            Use 2.4 GHz: ESP32 boards can’t see 5 GHz (iPhone: Personal Hotspot → Maximize Compatibility). Join this computer to the same hotspot
            from its Wi-Fi menu, then Show Mode → CONNECT WI-FI. Saved in your profile on this computer, password included; changing it means
            flashing every costume again.
          </p>
        </>
      ) : (
        <p className="text-white/50">
          ESP-NOW: no hotspot. The costumes listen to a second ESP32, the <b>base station</b>, flashed with <code>base/base.ino</code> from the download and
          plugged into this computer by USB (Show Mode → CONNECT USB).
        </p>
      )}

      {dancers && <DancerStatus />}
      {dancers && link === 'wifi' && costumes.length === 0 && (
        <p className="mt-1 text-white/30">“● online” appears once a costume says hello after Show Mode → CONNECT WI-FI.</p>
      )}

      {advanced && (
        <details className="mt-2" open={link === 'espnow'}>
          <summary className="cursor-pointer text-white/40 hover:text-white/70">Advanced: costume link</summary>
          <label className="mt-1.5 flex flex-wrap items-center gap-2 text-white/50">
            How the costumes get the show commands:
            <select value={link} onChange={(e) => setLink({ link: e.target.value as 'wifi' | 'espnow' })} aria-label="How the costumes get the show commands"
              className="bg-black/40 border border-white/10 rounded-md px-2 py-1 text-white font-mono">
              <option value="wifi">Wi-Fi show hotspot (recommended)</option>
              <option value="espnow">ESP-NOW + a base station ESP32 on USB</option>
            </select>
          </label>
        </details>
      )}
    </section>
  )
}

const LABEL: Record<HotspotStatus['kind'], string> = {
  ok: '✓ ready',
  never: '— not flashed from LumaCue yet',
  unknown: '⚠ flash again (made before LumaCue tracked the hotspot)',
  espnow: '⚠ flash again: no hotspot in its firmware (ESP-NOW)',
  other: '⚠ flash again',
}

/** Each dancer: does their last firmware from this computer join the show hotspot, and are they online now? */
function DancerStatus() {
  const count = useShowStore((s) => s.project.dancers)
  const records = useFirmwareStore((s) => s.byDancer)
  const { link, wifiSsid, wifiPassword, wifiOpen, costumes } = useCostumeStore()
  const show = { link, ssid: wifiSsid, password: wifiPassword, open: wifiOpen }
  return (
    <ul aria-label="Each dancer's hotspot" className="mt-2 pt-2 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 font-mono">
      {Array.from({ length: count }, (_, d) => {
        const st = hotspotStatus(records[d], show)
        const online = costumes.find((c) => c.dancer === d + 1 && c.online)
        return (
          <li key={d} className="flex items-baseline gap-2">
            <span className="text-white/60 w-16 shrink-0">Dancer {d + 1}</span>
            <span className={st.kind === 'ok' ? 'text-green-300' : st.kind === 'never' ? 'text-white/35' : 'text-amber-200'}>
              {LABEL[st.kind]}{st.kind === 'other' && ` (its firmware joins “${st.ssid || 'none'}”)`}
            </span>
            {online && <span className="text-emerald-300" title={`${online.ip} · ${online.rssi} dBm`}>● online</span>}
          </li>
        )
      })}
    </ul>
  )
}
