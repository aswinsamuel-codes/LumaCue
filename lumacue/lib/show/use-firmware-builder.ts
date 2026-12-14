'use client'
import { useMemo } from 'react'
import { useShowStore } from '@/store/useShowStore'
import { useCostumeStore } from '@/store/useCostumeStore'
import { useFirmwareStore } from '@/store/useFirmwareStore'
import { zonesForDancer } from '@/lib/show/model'
import { buildFirmware, buildFirmwareForAll, hotspotProblems } from '@/lib/show/firmware-bundle'
import type { Board, FirmwareTemplates, LedOutput, StripSettings } from '@/lib/show/firmware-bundle'
import { benchFingerprint } from '@/lib/show/bench'

export interface FirmwareTarget { dancer: number; board: Board; output: LedOutput }

/**
 * Builds costume firmware from the show and Costume setup as they are now, for
 * the firmware dialog (download or flash) and the Add dancer dialog.
 */
export function useFirmwareBuilder() {
  const project = useShowStore((s) => s.project)
  const { zones, perDancer, props, brightness, link, wifiSsid, wifiPassword, wifiOpen } = useCostumeStore()
  const recordDownload = useFirmwareStore((s) => s.recordDownload)
  const sharedIds = useMemo(() => zones.map((z) => z.id), [zones])
  // A prop's firmware plays its own segments; every suit has the shared ones.
  const zoneIdsOf = (d: number) => (props[d] ? props[d].zones.map((z) => z.id) : sharedIds)

  // Each dancer's firmware gets that dancer's own LED counts and pins.
  const stripOf = (d: number): StripSettings => {
    const zs = zonesForDancer(zones, perDancer, d, props)
    return { zoneLeds: zs.map((z) => z.leds), brightnessPct: brightness, shapes: zs, pins: zs.map((z) => z.pin), names: zs.map((z) => z.name), link: { mode: link, ssid: wifiSsid, password: wifiPassword } }
  }

  /** The sketch files for one dancer or all of them (throws with a message if they can't be built). */
  const firmwareFiles = async (t: FirmwareTarget, all: boolean) => {
    const res = await fetch(`/api/firmware?board=${t.board}`)
    const body = await res.json()
    if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
    return all
      ? buildFirmwareForAll(body as FirmwareTemplates, project, zoneIdsOf, t.output, new Date(), stripOf, t.board)
      : buildFirmware(body as FirmwareTemplates, project, zoneIdsOf(t.dancer), t.dancer, t.output, new Date(), stripOf(t.dancer), t.board)
  }

  /** Remember which show these costumes now have, so Show Mode can say when firmware is out of date. */
  const recordFirmware = (t: Omit<FirmwareTarget, 'dancer'>, dancers: number[]) => {
    for (const d of dancers) {
      recordDownload(d, { fingerprint: benchFingerprint(project, zoneIdsOf(d), d, { output: t.output, board: t.board, ...stripOf(d) }), output: t.output, board: t.board, downloadedAt: Date.now(),
        ...(t.board === 'esp32' ? { link, hotspot: link === 'wifi' ? wifiSsid.trim() : '' } : {}) })
    }
  }

  /** The ESP32 costume sketch for one dancer, ready for /api/flash (Wi-Fi link: no base station). */
  const flashFiles = async (dancer: number) =>
    (await firmwareFiles({ dancer, board: 'esp32', output: 'strip' }, false)).filter((f) => f.path.startsWith('costume/'))

  /** Why a costume can't be flashed from LumaCue yet, or null. */
  const flashBlocked = (board: Board = 'esp32') =>
    board !== 'esp32'
      ? 'Flashing from LumaCue is for the ESP32 costume: choose ESP32 above'
      : link !== 'wifi'
        ? 'Flashing from LumaCue needs the Wi-Fi router link (ESP-NOW also needs a base station sketch: use the download)'
        : hotspotProblems({ mode: 'wifi', ssid: wifiSsid, password: wifiPassword, open: wifiOpen })[0] ?? null

  return { zoneIdsOf, stripOf, firmwareFiles, recordFirmware, flashFiles, flashBlocked }
}
