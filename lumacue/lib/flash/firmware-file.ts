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

type Zone = { id: string; name: string; leds: number; placement: import('@/lib/show/body').Placement; pin?: number; paths?: import('@/lib/show/body').StripPath[] }

/**
 * How to take the LED counts and pins of a picked firmware into the show's costume setup.
 * - 'dancer': the show has the same number of segments, so they become that dancer's own counts and pins.
 * - 'layout': the file has a different set of segments, so the costume layout is replaced by the file's
 *   (for every dancer). A template whose first segments have the same LED counts lends its body shapes
 *   (suit 1 traced from the sketch); otherwise the segments are drawn later in Sketch → Twin.
 */
export function costumeFromFirmware(
  fw: Pick<FirmwareFile, 'segments'>,
  current: { id: string }[],
  templates: { zones: Zone[] }[],
): { mode: 'dancer'; patches: { zoneId: string; leds: number; pin: number }[] } | { mode: 'layout'; zones: Zone[] } {
  const segs = fw.segments
  if (current.length === segs.length) {
    return { mode: 'dancer', patches: current.map((z, i) => ({ zoneId: z.id, leds: segs[i].leds, pin: segs[i].pin })) }
  }
  const shape = templates.find((t) => t.zones.length >= segs.length && segs.every((s, i) => t.zones[i].leds === s.leds))
  const zones = segs.map((s, i): Zone => {
    const from = shape?.zones[i]
    return {
      id: from?.id ?? String.fromCharCode(97 + i),
      name: s.name,
      leds: s.leds,
      pin: s.pin,
      placement: from?.placement ?? 'custom',
      ...(from?.paths ? { paths: from.paths.map((p) => ({ ...p, points: p.points.map((q) => ({ ...q })) })) } : {}),
    }
  })
  return { mode: 'layout', zones }
}
