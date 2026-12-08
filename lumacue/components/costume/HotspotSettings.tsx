'use client'
import { useState } from 'react'
import { useCostumeStore } from '@/store/useCostumeStore'
import { hotspotProblems } from '@/lib/show/firmware-bundle'

/**
 * 📶 The hotspot (or router) the ESP32 costumes join: written into every
 * firmware LumaCue downloads or flashes. Without it a costume can't connect,
 * so downloading and flashing wait until it's filled in. The name is
 * remembered; the password is not (type it again after reopening LumaCue).
 * `withMode`: also offer ESP-NOW with a base station (the firmware dialog).
 */
export default function HotspotSettings({ withMode = false }: { withMode?: boolean }) {
  const { link, wifiSsid, wifiPassword, wifiOpen, setLink } = useCostumeStore()
  const [show, setShow] = useState(false)
  const problems = hotspotProblems({ mode: link, ssid: wifiSsid, password: wifiPassword, open: wifiOpen })
  const field = 'bg-black/40 border border-white/15 rounded-md px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-cyan-400/60'

  return (
    <section aria-label="Hotspot for the costumes"
      className={`rounded-lg border p-3 mb-3 text-[11px] ${link === 'wifi' && problems.length ? 'border-amber-300/40 bg-amber-300/[0.07]' : 'border-cyan-400/30 bg-cyan-400/[0.06]'}`}>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className="text-white/80 text-xs font-semibold">📶 Hotspot for the costumes</span>
        {withMode && (
          <select value={link} onChange={(e) => setLink({ link: e.target.value as 'wifi' | 'espnow' })} aria-label="How the costumes get the show commands"
            className="bg-black/40 border border-white/10 rounded-md px-2 py-1 text-white font-mono">
            <option value="wifi">Wi-Fi hotspot or router (no base station)</option>
            <option value="espnow">ESP-NOW + a base station ESP32 on USB</option>
          </select>
        )}
      </div>

      {link === 'wifi' ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input value={wifiSsid} onChange={(e) => setLink({ wifiSsid: e.target.value })} placeholder="Hotspot name (SSID)" maxLength={32}
              aria-label="Hotspot name" spellCheck={false} autoComplete="off" className={`w-48 ${field}`} />
            <input type={show ? 'text' : 'password'} value={wifiPassword} onChange={(e) => setLink({ wifiPassword: e.target.value })}
              placeholder={wifiOpen ? 'no password' : 'Hotspot password'} maxLength={63} autoComplete="off" disabled={wifiOpen}
              aria-label="Hotspot password" title="Written into the costume firmware. Not saved by LumaCue: type it again after reopening the app"
              className={`w-44 ${field} disabled:opacity-40`} />
            <button type="button" onClick={() => setShow((v) => !v)} className="text-white/40 hover:text-white underline">{show ? 'hide' : 'show'}</button>
            <label className="flex items-center gap-1.5 text-white/50">
              <input type="checkbox" checked={wifiOpen} onChange={(e) => setLink({ wifiOpen: e.target.checked, ...(e.target.checked ? { wifiPassword: '' } : {}) })} /> No password
            </label>
            {problems.length === 0 && <span className="text-green-300 font-mono">✓ costumes will join “{wifiSsid.trim()}”</span>}
          </div>
          {problems.map((m) => <p key={m} className="mt-1.5 text-amber-200 font-mono">⚠ {m}. Without it the costume can’t connect.</p>)}
          <p className="mt-1.5 text-white/35">
            Use 2.4 GHz: ESP32 boards can’t see 5 GHz (iPhone: Personal Hotspot → Maximize Compatibility). Connect this computer to the same hotspot,
            then Show Mode → CONNECT WI-FI. The password isn’t saved: type it again after reopening LumaCue.
          </p>
        </>
      ) : (
        <p className="text-white/50">
          No hotspot: the costumes listen to a second ESP32, the <b>base station</b>, flashed with <code>base/base.ino</code> from the download and plugged
          into this computer by USB (Show Mode → CONNECT USB). If you don’t have a base station, choose the Wi-Fi hotspot.
        </p>
      )}
    </section>
  )
}
