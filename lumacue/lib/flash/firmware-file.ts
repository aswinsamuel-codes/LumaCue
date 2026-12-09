/**
 * A costume firmware someone downloaded earlier (the "Download zip" in the
 * firmware dialog), picked from disk to flash again. Only the costume sketch
 * and its protocol header are taken; everything else in the zip is ignored.
 */
import type { ZipEntry } from '@/lib/zip'

export interface FirmwareFile {
  /** Ready for /api/flash: costume/costume.ino and costume/lumacue_protocol.h. */
  files: { path: string; text: string }[]
  /** 1-based, as the sketch says. */
  dancerId: number
  segments: { name: string; leds: number; pin: number }[]
  leds: number
  /** How the board gets the show commands, and the hotspot it joins ('' for ESP-NOW or none). Never the password. */
  link: 'wifi' | 'espnow'
  ssid: string
}

const num = (re: RegExp, s: string) => { const m = re.exec(s); return m ? Number(m[1]) : null }
const list = (re: RegExp, s: string) => re.exec(s)?.[1].split(',').map((x) => x.trim()).filter(Boolean) ?? []

/** The ESP32 costume firmware in a LumaCue download, or an error message saying what's wrong. */
export function firmwareFromZip(entries: ZipEntry[]): FirmwareFile | { error: string } {
  const dec = new TextDecoder()
  const ino = entries.find((e) => /(^|\/)costume\/costume\.ino$/.test(e.path))
  if (!ino) {
    if (entries.some((e) => /test_costume\.ino$/.test(e.path))) return { error: 'That zip is Arduino Nano firmware. Pick an ESP32 download (it has a costume folder).' }
    return { error: 'No costume firmware in that zip. Pick the “…esp32_dancerN.zip” LumaCue downloaded.' }
  }
  const dir = ino.path.slice(0, -'costume.ino'.length)
  const header = entries.find((e) => e.path === `${dir}lumacue_protocol.h`)
  if (!header) return { error: 'The zip is missing costume/lumacue_protocol.h. Download the firmware again.' }
  const text = dec.decode(ino.data)
  const dancerId = num(/DANCER_ID\s*=\s*(\d+)\s*;/, text)
  const zones = num(/NUM_ZONES\s*=\s*(\d+)\s*;/, text)
  if (dancerId === null || zones === null || !text.includes('lumacue_protocol.h')) return { error: 'That doesn’t look like a LumaCue costume firmware.' }
  const leds = list(/ZONE_LEDS\[NUM_ZONES\]\s*=\s*\{([^}]*)\}/, text).map(Number)
  const pins = list(/ZONE_PINS\[NUM_ZONES\]\s*=\s*\{([^}]*)\}/, text).map(Number)
  const names = list(/ZONE_NAMES\[NUM_ZONES\]\s*=\s*\{([^}]*)\}/, text).map((x) => x.replace(/^"|"$/g, ''))
  const link = /#define\s+LINK_MODE\s+LINK_WIFI\b/.test(text) ? 'wifi' as const : 'espnow' as const
  const ssid = link === 'wifi' ? (/WIFI_SSID\s*=\s*"((?:[^"\\]|\\.)*)"/.exec(text)?.[1] ?? '').replace(/\\(.)/g, '$1') : ''
  const segments = leds.map((n, i) => ({ name: names[i] ?? String.fromCharCode(65 + i), leds: n, pin: pins[i] }))
  return {
    files: [
      { path: 'costume/costume.ino', text },
      { path: 'costume/lumacue_protocol.h', text: dec.decode(header.data) },
    ],
    dancerId,
    segments,
    leds: leds.reduce((a, b) => a + b, 0),
    link,
    ssid,
  }
}
