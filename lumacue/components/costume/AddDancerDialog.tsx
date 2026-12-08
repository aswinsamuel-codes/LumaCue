'use client'
import { useEffect, useState } from 'react'
import CostumeSetup from '@/components/timeline/CostumeSetup'
import FlashPanel from '@/components/timeline/FlashPanel'
import { useShowStore } from '@/store/useShowStore'
import { useCostumeStore } from '@/store/useCostumeStore'
import { useDashboardStore } from '@/store/useDashboardStore'
import { zonesForDancer } from '@/lib/show/model'
import { DEFAULT_PIN } from '@/lib/show/esp32-pins'
import { checkWifi } from '@/lib/show/firmware-bundle'
import { useFirmwareBuilder } from '@/lib/show/use-firmware-builder'

export const MAX_DANCERS = 12

/**
 * + Add dancer: 1. the new costume's LED counts and GPIO pins (copied from a
 * dancer that is already set up, then edited), 2. its firmware flashed to the
 * ESP32 on USB (or later, from Costume firmware).
 */
export default function AddDancerDialog({ onClose }: { onClose: () => void }) {
  const dancers = useShowStore((s) => s.project.dancers)
  const setProject = useShowStore((s) => s.setProject)
  const { zones, perDancer, setDancerSegment, link, wifiSsid, wifiPassword, setLink } = useCostumeStore()
  const addLog = useDashboardStore((s) => s.addLog)
  const { flashFiles, flashBlocked, recordFirmware } = useFirmwareBuilder()
  // The new dancer's index, fixed when the dialog opens.
  const [dancer] = useState(dancers)
  const [step, setStep] = useState<'costume' | 'firmware'>('costume')
  const [from, setFrom] = useState<number | 'all'>(0)

  /** Set the new dancer's counts and pins to those of `src` (a dancer, or the shared setup). */
  const copyFrom = (src: number | 'all') => {
    const theirs = src === 'all' ? zones : zonesForDancer(zones, perDancer, src)
    zones.forEach((base, i) => {
      const z = theirs[i]
      setDancerSegment(dancer, base.id, {
        leds: z.leds === base.leds ? null : z.leds,
        pin: (z.pin ?? DEFAULT_PIN) === (base.pin ?? DEFAULT_PIN) ? null : z.pin ?? DEFAULT_PIN,
      })
    })
    setFrom(src)
  }
  // Start from Dancer 1 (also clears anything left over from a dancer removed earlier).
  useEffect(() => {
    const t = setTimeout(() => copyFrom(dancers > 0 ? 0 : 'all'), 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const cancel = () => {
    if (step === 'costume') for (const z of zones) setDancerSegment(dancer, z.id, { leds: null, pin: null })
    onClose()
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') cancel() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const add = (copyOf: number | null = null) => {
    setProject({ dancers: dancer + 1 })
    if (link !== 'wifi') setLink({ link: 'wifi' })
    // Read the store now: a Duplicate sets the counts and pins just before this.
    const now = useCostumeStore.getState()
    const zs = zonesForDancer(now.zones, now.perDancer, dancer)
    addLog('ACTION', `Dancer ${dancer + 1} added${copyOf !== null ? ` as a copy of Dancer ${copyOf + 1}` : ''}: ${zs.length} segments, ${zs.reduce((n, z) => n + z.leds, 0)} LEDs`)
    setStep('firmware')
  }

  // Same suit wired the same way: copy a dancer's counts and pins and add straight away.
  const [copiedFrom, setCopiedFrom] = useState<number | null>(null)
  const duplicate = (src: number) => {
    copyFrom(src)
    setCopiedFrom(src)
    add(src)
  }

  const zs = zonesForDancer(zones, perDancer, dancer)
  const leds = zs.reduce((n, z) => n + z.leds, 0)
  const wifiProblems = checkWifi({ mode: 'wifi', ssid: wifiSsid, password: wifiPassword })

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-sm p-4 pt-16 overflow-y-auto" onClick={cancel}>
      <div className="w-full max-w-2xl rounded-xl border border-white/10 bg-[#0f0f0f] p-5" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Add Dancer ${dancer + 1}`}>
        <div className="flex items-center justify-between mb-1">
          <h4 className="text-white font-semibold">＋ Add Dancer {dancer + 1}</h4>
          <span className="text-white/40 text-[10px] font-mono tracking-widest">
            <span className={step === 'costume' ? 'text-purple-300' : ''}>1 COSTUME</span> · <span className={step === 'firmware' ? 'text-emerald-300' : ''}>2 FIRMWARE</span>
          </span>
        </div>

        {step === 'costume' ? (
          <>
            {dancers > 0 && (
              <div className="mb-3 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.07] p-3">
                <p className="text-emerald-100/90 text-[11px] mb-2">
                  <b>Same suit, wired to the same pins?</b> Duplicate a dancer: Dancer {dancer + 1} gets exactly their LED counts and pins, and you go straight to flashing.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from({ length: dancers }, (_, d) => (
                    <button key={d} onClick={() => duplicate(d)} className="rounded-md border border-emerald-500/50 bg-emerald-500/20 px-3 py-1.5 text-[11px] text-emerald-100 hover:bg-emerald-500/30">
                      ⧉ Duplicate Dancer {d + 1} as Dancer {dancer + 1}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <p className="text-white/40 text-[10px] font-mono mb-1">OR SET UP THIS SUIT&apos;S OWN COUNTS AND PINS</p>
            <p className="text-white/50 text-[11px] mb-3">
              Count the LEDs on each strip of the new suit and pick the GPIO pin each data wire goes to. The suit gets the same segments as the others
              (the same body positions and show); only its LED counts and pins are its own.
            </p>
            <div className="flex flex-wrap items-center gap-2 mb-3 text-[11px] font-mono">
              <span className="text-white/40">START FROM</span>
              {Array.from({ length: dancers }, (_, d) => (
                <button key={d} onClick={() => copyFrom(d)} className={chip(from === d)}>Dancer {d + 1}</button>
              ))}
              <button onClick={() => copyFrom('all')} className={chip(from === 'all')} title="The shared setup every costume starts with">All dancers&apos; setup</button>
            </div>
            <div className="max-h-[50vh] overflow-y-auto rounded-xl">
              <CostumeSetup dancer={dancer} />
            </div>
            <div className="flex items-center justify-between gap-3 mt-4">
              <span className="text-white/50 text-[11px] font-mono">Dancer {dancer + 1}: {zs.length} segments · {leds} LEDs</span>
              <div className="flex gap-2">
                <button onClick={cancel} className="rounded-md border border-white/10 px-3 py-2 text-xs text-white/60 hover:bg-white/10">Cancel</button>
                <button onClick={() => add()} className="rounded-md border border-purple-500/60 bg-purple-500/30 px-4 py-2 text-xs text-purple-100 hover:bg-purple-500/40">
                  Add Dancer {dancer + 1} →
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            {copiedFrom !== null && (
              <p className="text-emerald-300/90 text-[11px] font-mono mb-2">✓ Dancer {dancer + 1} added as a copy of Dancer {copiedFrom + 1}: same {zs.length} segments, {leds} LEDs and pins.</p>
            )}
            <p className="text-white/50 text-[11px] mb-3">
              Dancer {dancer + 1} is in the show. Now put the firmware on their suit: type the show Wi-Fi (hotspot or router) name and password,
              plug the suit&apos;s ESP32 into this computer by USB, and flash. The firmware has the show, these LED counts and pins, and the Wi-Fi built in.
            </p>
            <div className="rounded-lg border border-white/10 bg-black/30 p-3 mb-3 text-[11px] font-mono flex flex-wrap items-center gap-2">
              <span className="text-white/40">WI-FI</span>
              <input
                value={wifiSsid}
                onChange={(e) => setLink({ wifiSsid: e.target.value })}
                placeholder="Hotspot or router name"
                maxLength={32}
                aria-label="Show Wi-Fi name"
                className="w-44 bg-black/40 border border-white/10 rounded-md px-2 py-1 text-white"
              />
              <input
                type="password"
                value={wifiPassword}
                onChange={(e) => setLink({ wifiPassword: e.target.value })}
                placeholder="Wi-Fi password"
                maxLength={63}
                autoComplete="off"
                aria-label="Show Wi-Fi password"
                title="Written into the costume firmware. Not saved by LumaCue"
                className="w-40 bg-black/40 border border-white/10 rounded-md px-2 py-1 text-white"
              />
              {wifiProblems.length === 0 && <span className="text-green-300/80">✓</span>}
            </div>
            <FlashPanel
              dancer={dancer}
              makeFiles={() => flashFiles(dancer)}
              blocked={flashBlocked('esp32')}
              onFlashed={() => {
                recordFirmware({ board: 'esp32', output: 'strip' }, [dancer])
                addLog('SYNC', `Show · firmware for Dancer ${dancer + 1} flashed over USB`)
              }}
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-white/40 text-[11px]">Flash later from <b>→ Costume firmware</b>. Change the LED counts or pins any time in <b>⚙ Costume setup → Dancer {dancer + 1}</b>.</span>
              <button onClick={onClose} className="rounded-md border border-white/10 px-4 py-2 text-xs text-white/70 hover:bg-white/10 shrink-0">Done</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

const chip = (on: boolean) =>
  `px-2 py-1 rounded border transition-all ${on ? 'bg-purple-500/25 border-purple-500/60 text-purple-100' : 'bg-white/5 border-white/10 text-white/60 hover:bg-white/10 hover:text-white'}`
