/**
 * GPIO data pins for the ESP32 costume's LED segments.
 *
 * Each costume segment (zone) gets a data pin. Segments on different pins are
 * separate strips; segments that share a pin are one strip, chained in the
 * order they are listed in Costume Setup (so they must be next to each other
 * in that list). LumaCue writes the pins and LED counts into costume.ino, so
 * nothing is hard-coded by hand.
 *
 * Pins are for the classic ESP32 (ESP32-WROOM-32 "ESP32 Dev Module").
 */

/** The data pin used when a segment has none set (the original single-strip pin). */
export const DEFAULT_PIN = 5

export interface PinInfo {
  pin: number
  note?: string   // shown next to the pin: why to be careful with it
  caution?: boolean
}

/**
 * Output pins that are safe for WS2812B data on an ESP32-WROOM-32.
 * Left out: 0 (BOOT button), 1 and 3 (USB serial), 6–11 (flash chip),
 * 34–39 (input only).
 */
export const ESP32_LED_PINS: PinInfo[] = [
  { pin: 4 },
  { pin: 5 },
  { pin: 13 },
  { pin: 14 },
  { pin: 16, note: 'used for PSRAM on WROVER boards' },
  { pin: 17, note: 'used for PSRAM on WROVER boards' },
  { pin: 18 },
  { pin: 19 },
  { pin: 21 },
  { pin: 22 },
  { pin: 23 },
  { pin: 25 },
  { pin: 26 },
  { pin: 27 },
  { pin: 32 },
  { pin: 33 },
  { pin: 2, note: 'on-board LED and boot strapping pin', caution: true },
  { pin: 12, note: 'boot strapping pin: a strip pulling it high stops the ESP32 booting', caution: true },
  { pin: 15, note: 'boot strapping pin (prints boot messages if low)', caution: true },
]

const PIN_BY_NUMBER = new Map(ESP32_LED_PINS.map((p) => [p.pin, p]))

export function isValidLedPin(pin: number) {
  return PIN_BY_NUMBER.has(pin)
}

export function pinInfo(pin: number): PinInfo | undefined {
  return PIN_BY_NUMBER.get(pin)
}

/** The pin of each of the first n segments, DEFAULT_PIN where none (or an invalid one) is set. */
export function segmentPins(pins: (number | undefined)[], n: number): number[] {
  return Array.from({ length: n }, (_, i) => {
    const p = pins[i]
    return typeof p === 'number' && isValidLedPin(p) ? p : DEFAULT_PIN
  })
}

/** One physical strip: a data pin and the run of segments chained on it. */
export interface StripRun {
  pin: number
  start: number      // first pixel in the firmware's pixel array
  count: number      // LEDs on this pin
  zones: number[]    // segment indexes chained on this pin, in order
}

/** Groups consecutive segments that share a pin into strips. */
export function stripRuns(sizes: number[], pins: number[]): StripRun[] {
  const runs: StripRun[] = []
  let start = 0
  sizes.forEach((count, i) => {
    const last = runs[runs.length - 1]
    if (last && last.pin === pins[i]) {
      last.count += count
      last.zones.push(i)
    } else {
      runs.push({ pin: pins[i], start, count, zones: [i] })
    }
    start += count
  })
  return runs
}

/** RMT transmit channels on the classic ESP32. More strips than this still work (FastLED reuses channels) but each frame takes longer to send. */
export const RMT_CHANNELS = 8

export interface PinIssue {
  level: 'error' | 'warn'
  message: string
}

/**
 * Checks the costume's pin plan. Errors stop the firmware download; warnings
 * are shown in Costume Setup and the firmware dialog.
 */
export function checkPins(zones: { name: string; leds: number; pin?: number }[]): PinIssue[] {
  const issues: PinIssue[] = []
  const pins = segmentPins(zones.map((z) => z.pin), zones.length)
  zones.forEach((z, i) => {
    if (z.pin !== undefined && !isValidLedPin(z.pin)) issues.push({ level: 'error', message: `${z.name}: GPIO ${z.pin} can't drive LEDs on an ESP32 (pick another pin)` })
    const info = pinInfo(pins[i])
    if (info?.caution) issues.push({ level: 'warn', message: `${z.name}: GPIO ${pins[i]} is a ${info.note}` })
  })
  // A pin used by segments that aren't next to each other can't be one chained strip.
  const runs = stripRuns(zones.map((z) => z.leds), pins)
  const seen = new Map<number, number>()
  for (const r of runs) {
    if (seen.has(r.pin)) {
      const names = zones.filter((_, i) => pins[i] === r.pin).map((z) => z.name).join(', ')
      issues.push({ level: 'error', message: `GPIO ${r.pin} is used by segments that aren't next to each other (${names}). Segments on one pin are one chained strip: move them together in the list, or give them different pins` })
    }
    seen.set(r.pin, (seen.get(r.pin) ?? 0) + 1)
  }
  if (runs.length > RMT_CHANNELS) {
    issues.push({ level: 'warn', message: `${runs.length} separate strips: the ESP32 has ${RMT_CHANNELS} LED channels, so FastLED sends them in turns. Fine for a few hundred LEDs; check the frame rate on the bench` })
  }
  return issues
}
