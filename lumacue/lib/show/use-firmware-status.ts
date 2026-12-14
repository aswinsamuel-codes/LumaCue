'use client'
import { useDeferredValue, useMemo } from 'react'
import { benchFingerprint } from '@/lib/show/bench'
import { zonesForDancer } from '@/lib/show/model'
import { useShowStore } from '@/store/useShowStore'
import { useCostumeStore } from '@/store/useCostumeStore'
import { useFirmwareStore } from '@/store/useFirmwareStore'

export type FirmwareState = 'ok' | 'stale' | 'never'

/**
 * Per dancer: was firmware downloaded for the show (and costume settings) as
 * they are now? Based on downloads from this browser, not on the boards.
 */
export function useFirmwareStatus() {
  // Deferred: a clip drag re-renders at full speed; the badge catches up when idle.
  const project = useDeferredValue(useShowStore((s) => s.project))
  const zones = useCostumeStore((s) => s.zones)
  const ownSetups = useCostumeStore((s) => s.perDancer)
  const props = useCostumeStore((s) => s.props)
  const brightness = useCostumeStore((s) => s.brightness)
  const link = useCostumeStore((s) => s.link)
  const wifiSsid = useCostumeStore((s) => s.wifiSsid)
  const flashed = useFirmwareStore((s) => s.byDancer)

  return useMemo(() => {
    const perDancer = Array.from({ length: project.dancers }, (_, d) => {
      const rec = flashed[d]
      const zs = zonesForDancer(zones, ownSetups, d, props)
      const ids = zs.map((z) => z.id)
      const state: FirmwareState = !rec
        ? 'never'
        : rec.fingerprint === benchFingerprint(project, ids, d, { output: rec.output, board: rec.board, zoneLeds: zs.map((z) => z.leds), brightnessPct: brightness, shapes: zs, pins: zs.map((z) => z.pin), link: { mode: link, ssid: wifiSsid } })
          ? 'ok'
          : 'stale'
      return { dancer: d, state }
    })
    return { perDancer, toUpdate: perDancer.filter((f) => f.state !== 'ok').length }
  }, [project, zones, ownSetups, props, flashed, brightness, link, wifiSsid])
}
