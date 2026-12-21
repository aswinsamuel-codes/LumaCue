/**
 * Builds ready-to-upload bench sketches from the repo templates: the show's
 * cue table goes into test_costume, and the show length into both sketches.
 */
import { exportArduinoShow } from '@/lib/show/arduino-export'
import type { ShowProject } from '@/lib/show/model'
import { benchPositions, benchZoneLeds } from '@/lib/show/bench'
import type { Board } from '@/lib/show/bench'
import type { ZoneShape } from '@/lib/show/body'
import { checkPins, segmentPins, stripRuns } from '@/lib/show/esp32-pins'
import { compileBenchCues } from '@/lib/show/bench'
import { CURRENT_LIMIT_MA } from '@/lib/show/checklist'
import { animsBlock, animTable, checkAnimation } from '@/lib/show/animation'

export interface FirmwareTemplates {
  baseIno: string
  baseProtocol: string
  costumeIno: string
  costumeProtocol: string
}

export type LedOutput = '5mm' | 'strip'

export type { Board }

const BOARD_INFO: Record<Board, { base: string; costume: string; boardText: string; docs: string }> = {
  nano: { base: 'base_station', costume: 'test_costume', boardText: 'Board: Arduino Nano · Processor: ATmega328P (Old Bootloader)', docs: 'firmware/bench_sync_test/README.md' },
  esp32: { base: 'base', costume: 'costume', boardText: 'Board: ESP32 Dev Module (arduino-esp32 core)', docs: 'firmware/esp32/README.md' },
}

const SHOW_TABLE = /const Cue SHOW\[\] PROGMEM = \{[\s\S]*?\n\};/
const SHOW_LENGTH = /const uint32_t SHOW_LENGTH_MS(\s*)=\s*\d+;/
const OUTPUT_MODE = /#define OUTPUT_MODE MODE_\w+/
const ZONE_SIZES = /constexpr uint8_t ZONE_A_LEDS = \d+, ZONE_B_LEDS = \d+, ZONE_C_LEDS = \d+;/
const BRIGHTNESS = /const uint8_t  BRIGHTNESS     = \d+;/
const MAX_MILLIAMPS = /const uint16_t MAX_MILLIAMPS  = \d+;/
const LINK = /([ \t]*)\/\/ LINK begin\r?\n[\s\S]*?\/\/ LINK end/
const ANIMS = /([ \t]*)\/\/ ANIMS begin\r?\n[\s\S]*?\/\/ ANIMS end/
const ANIM_ARGS = /([ \t]*)\/\/ ANIM_ARGS begin\r?\n[\s\S]*?\/\/ ANIM_ARGS end/
const SEGMENTS = /([ \t]*)\/\/ SEGMENTS begin\r?\n[\s\S]*?\/\/ SEGMENTS end/
// LED positions for the canvas effects, between marker comments (kept so the sketch can be filled again).
const PIX_POS_STRIP = /([ \t]*)\/\/ PIX_POS strip begin\r?\n[\s\S]*?\/\/ PIX_POS strip end/
const PIX_POS_5MM = /([ \t]*)\/\/ PIX_POS 5mm begin\r?\n[\s\S]*?\/\/ PIX_POS 5mm end/

/** The PIX_POS table (x, y per pixel) as C, between its marker comments. */
export function pixPosBlock(pos: Uint8Array, indent: string, which: 'strip' | '5mm'): string {
  const pairs: string[] = []
  for (let i = 0; i < pos.length / 2; i++) pairs.push(`{${pos[i * 2]}, ${pos[i * 2 + 1]}}`)
  const rows: string[] = []
  for (let i = 0; i < pairs.length; i += 8) rows.push(`${indent}  ${pairs.slice(i, i + 8).join(', ')},`)
  return [
    `${indent}// PIX_POS ${which} begin`,
    `${indent}const uint8_t PIX_POS[NUM_PIXELS][2] PROGMEM = {`,
    ...rows,
    `${indent}};`,
    `${indent}// PIX_POS ${which} end`,
  ].join('\n')
}

/**
 * Writes the LED position tables into a costume sketch: the strip table (both
 * boards) and, in the bench sketch, the 5 mm table.
 */
export function fillPixPos(src: string, zones: ZoneShape[]) {
  let out = replaceOnce(src, PIX_POS_STRIP, (_, indent) => pixPosBlock(benchPositions('strip', zones), indent, 'strip'), 'the PIX_POS strip markers')
  if (PIX_POS_5MM.test(out)) out = out.replace(PIX_POS_5MM, (_, indent) => pixPosBlock(benchPositions('5mm', zones), indent, '5mm'))
  return out
}

/**
 * ESP32: writes the show's custom animations (ANIMS) and the settings of each
 * custom cue (ANIM_ARGS) into the costume sketch. Throws if an animation this
 * dancer plays has code problems, so a broken sketch is never downloaded.
 */
export function fillAnimations(src: string, project: ShowProject, zoneIds: string[], dancer: number) {
  const anims = animTable(project.animations)
  const { cues } = compileBenchCues(project, zoneIds, dancer, 'strip', 'esp32')
  const custom = cues.filter((c) => c.custom)
  for (const k of new Set(custom.map((c) => c.custom!.anim))) {
    const problems = checkAnimation(anims[k].code).problems
    if (problems.length) throw new Error(`Animation "${anims[k].name}" has a problem on line ${problems[0].line}: ${problems[0].message}`)
  }
  // Only the animations this dancer plays go in, renumbered.
  const used = [...new Set(custom.map((c) => c.custom!.anim))].sort((a, b) => a - b)
  const index = new Map(used.map((k, i) => [k, i]))
  let out = replaceOnce(src, ANIMS, (_, indent) => animsBlock(indent, used.map((k) => anims[k])), 'the ANIMS block')
  out = replaceOnce(out, ANIM_ARGS, (_, indent) => {
    const rows = custom.map((c) => {
      const a = c.custom!
      return `${indent}  { ${index.get(a.anim)}, ${a.c2.join(', ')}, ${a.speed}, ${a.offsetMs}, ${a.clipMs} },  // ${anims[a.anim].name.replace(/[^\x20-\x7e]/g, '?')} at ${(c.startMs / 1000).toFixed(1)} s`
    })
    return [
      `${indent}// ANIM_ARGS begin`,
      `${indent}const AnimArgs ANIM_ARGS[] PROGMEM = {`,
      ...(rows.length ? rows : [`${indent}  { 0, 0, 0, 0, 0, 0, 0 },  // no custom animations in this show`]),
      `${indent}};`,
      `${indent}// ANIM_ARGS end`,
    ].join('\n')
  }, 'the ANIM_ARGS block')
  return out
}

/** Strip settings taken from Costume Setup. */
export interface StripSettings {
  zoneLeds: number[]     // LEDs per zone, in strip order (Nano: first 3; ESP32: up to 16)
  brightnessPct: number  // brightness cap, 5–100 %
  shapes?: ZoneShape[]   // where each zone sits on the body: preset or drawn lines (LED positions for the canvas effects)
  pins?: (number | undefined)[]  // ESP32: GPIO data pin of each zone
  names?: string[]       // zone names, printed by the ESP32 at boot and in the sketch comments
  link?: CostumeLink     // ESP32: how show commands reach the costume (default ESP-NOW with a base station)
}

/** ESP32 link: the show's Wi-Fi router (LumaCue sends UDP, no base station) or ESP-NOW from a base station on USB. */
export interface CostumeLink {
  mode: 'wifi' | 'espnow'
  ssid?: string
  password?: string
}

/** Problems with the Wi-Fi settings that would stop a costume joining the router; empty if fine. */
export function checkWifi(link: CostumeLink): string[] {
  if (link.mode !== 'wifi') return []
  const out: string[] = []
  const ascii = /^[\x20-\x7e]*$/
  const ssid = link.ssid ?? '', pw = link.password ?? ''
  if (!ssid.trim()) out.push('Enter the Wi-Fi name (SSID) of the show router')
  else if (ssid.length > 32) out.push('Wi-Fi name is longer than 32 characters')
  else if (!ascii.test(ssid)) out.push('Wi-Fi name has characters other than plain letters, digits and symbols')
  if (pw && (pw.length < 8 || pw.length > 63)) out.push('Wi-Fi password must be 8–63 characters (or empty for an open network)')
  else if (!ascii.test(pw)) out.push('Wi-Fi password has characters other than plain letters, digits and symbols')
  return out
}

/**
 * What still stops a costume joining the hotspot, before building its
 * firmware: checkWifi, plus a missing password (unless the hotspot is open).
 * The password is saved with the show hotspot in the person's workspace.
 */
export function hotspotProblems(link: CostumeLink & { open?: boolean }): string[] {
  if (link.mode !== 'wifi') return []
  const out = checkWifi(link)
  if (!out.length && !link.password && !link.open) out.push('Enter the hotspot password (or tick “No password” if the hotspot has none)')
  return out
}

/** A C string literal for the sketch (checked ASCII). */
const cLiteral = (text: string) => `"${text.replace(/[\\"]/g, (c) => `\\${c}`)}"`

function linkBlock(indent: string, link: CostumeLink, dancer: number, dancers = 1) {
  const problems = checkWifi(link)
  if (problems.length) throw new Error(problems.join('; '))
  return [
    `${indent}// LINK begin`,
    `${indent}#define LINK_MODE ${link.mode === 'wifi' ? 'LINK_WIFI' : 'LINK_ESPNOW'}`,
    `${indent}const char* const WIFI_SSID     = ${cLiteral(link.mode === 'wifi' ? link.ssid ?? '' : '')};  // the show's Wi-Fi router`,
    `${indent}const char* const WIFI_PASSWORD = ${cLiteral(link.mode === 'wifi' ? link.password ?? '' : '')};`,
    `${indent}const uint8_t     DANCER_ID     = ${dancer + 1};          // shown in Show Mode`,
    `${indent}const uint8_t     NUM_DANCERS   = ${Math.max(1, dancers)};          // dancers in the show (multi-costume animations)`,
    `${indent}// LINK end`,
  ].join('\n')
}

/** Text safe inside a C string literal (printable ASCII only). */
const cString = (text: string) => text.slice(0, 40).replace(/[^\x20-\x7e]/g, '?').replace(/[\\"]/g, (c) => `\\${c}`)

/**
 * The ESP32 costume's SEGMENTS block: LED count, data pin and name of every
 * segment, and one FastLED strip per pin. Throws if the pin plan can't be wired.
 */
export function segmentsBlock(indent: string, sizes: number[], rawPins: (number | undefined)[], names: string[]) {
  const n = sizes.length
  // Checked as set (an invalid pin is refused, not quietly replaced), then unset ones take the default pin.
  const issues = checkPins(sizes.map((leds, i) => ({ name: names[i] ?? `Zone ${String.fromCharCode(65 + i)}`, leds, pin: rawPins[i] })))
  const pins = segmentPins(rawPins, n)
  const errors = issues.filter((x) => x.level === 'error')
  if (errors.length) throw new Error(errors.map((e) => e.message).join('; '))
  const total = sizes.reduce((a, b) => a + b, 0)
  const runs = stripRuns(sizes, pins).filter((r) => r.count > 0)
  const list = (xs: (string | number)[]) => xs.join(', ')
  return [
    `${indent}// SEGMENTS begin`,
    `${indent}constexpr uint8_t  NUM_ZONES = ${n};`,
    `${indent}constexpr uint16_t ZONE_LEDS[NUM_ZONES] = { ${list(sizes)} };`,
    `${indent}constexpr uint8_t  ZONE_PINS[NUM_ZONES] = { ${list(pins)} };`,
    `${indent}const char* const  ZONE_NAMES[NUM_ZONES] = { ${list(sizes.map((_, i) => `"${cString(names[i] ?? `Zone ${String.fromCharCode(65 + i)}`)}"`))} };`,
    `${indent}constexpr uint16_t NUM_PIXELS = ${total};`,
    `${indent}// One FastLED strip per data pin: pin, first pixel, LED count.`,
    `${indent}#define ADD_LED_STRIPS() \\`,
    ...runs.map((r, k) => `${indent}  FastLED.addLeds<WS2812B, ${r.pin}, GRB>(leds(), ${r.start}, ${r.count});${k < runs.length - 1 ? ' \\' : ''}`),
    `${indent}// SEGMENTS end`,
  ].join('\n')
}

// Always a function replacer: text like a show name may contain '$', which a
// string replacement would treat as a special pattern.
function replaceOnce(src: string, re: RegExp, value: (...groups: string[]) => string, what: string) {
  if (!re.test(src)) throw new Error(`Couldn't find ${what} in the firmware template. Has the sketch changed?`)
  return src.replace(re, (...m: string[]) => value(...m))
}

export function buildFirmware(
  t: FirmwareTemplates,
  project: ShowProject,
  zoneIds: string[],
  dancer: number,
  output: LedOutput,
  generatedAt = new Date(),
  strip: StripSettings = { zoneLeds: [20, 20, 20], brightnessPct: 25 },
  board: Board = 'nano',
): { path: string; text: string }[] {
  if (board === 'esp32') output = 'strip' // the ESP32 costume drives a strip only
  const info = BOARD_INFO[board]
  const lengthMs = Math.round(project.lengthMs)
  const pad = (n: number) => String(n).padStart(2, '0')
  const when = `${generatedAt.getFullYear()}-${pad(generatedAt.getMonth() + 1)}-${pad(generatedAt.getDate())} ${pad(generatedAt.getHours())}:${pad(generatedAt.getMinutes())}`
  const stamp = `// Generated by LumaCue on ${when} for show "${project.name.replace(/[\r\n]+/g, ' ')}", Dancer ${dancer + 1}.\n// Edit the show in LumaCue Show Studio and download again rather than editing SHOW[] here.\n\n`
  const len = (src: string) => replaceOnce(src, SHOW_LENGTH, (_, ws) => `const uint32_t SHOW_LENGTH_MS${ws}= ${lengthMs};`, 'SHOW_LENGTH_MS')

  let costume = len(t.costumeIno)
  const table = exportArduinoShow(project, zoneIds, dancer, { pasteInstructions: false, output, board })
  costume = replaceOnce(costume, SHOW_TABLE, () => table, 'the SHOW[] cue table')
  costume = replaceOnce(costume, OUTPUT_MODE, () => `#define OUTPUT_MODE ${output === 'strip' ? 'MODE_STRIP' : 'MODE_5MM'}`, 'OUTPUT_MODE')
  const sizes = benchZoneLeds(strip.zoneLeds, board)
  const [a, b, c] = sizes
  const pins = segmentPins(strip.pins ?? [], sizes.length)
  if (board === 'esp32') {
    costume = fillAnimations(costume, project, zoneIds, dancer)
    costume = replaceOnce(costume, SEGMENTS, (_, indent) => segmentsBlock(indent, sizes, strip.pins ?? [], strip.names ?? []), 'the SEGMENTS block')
  } else {
    costume = replaceOnce(costume, ZONE_SIZES, () => `constexpr uint8_t ZONE_A_LEDS = ${a}, ZONE_B_LEDS = ${b}, ZONE_C_LEDS = ${c};`, 'the ZONE_x_LEDS sizes')
  }
  const level = Math.max(1, Math.min(255, Math.round((Math.max(0, Math.min(100, strip.brightnessPct)) * 255) / 100)))
  costume = replaceOnce(costume, BRIGHTNESS, () => `const uint8_t  BRIGHTNESS     = ${level};`, 'BRIGHTNESS')
  // The current cap comes from the app too, so the power checks and the costume agree.
  if (board === 'esp32') costume = replaceOnce(costume, MAX_MILLIAMPS, () => `const uint16_t MAX_MILLIAMPS  = ${CURRENT_LIMIT_MA};`, 'MAX_MILLIAMPS')
  const defaultShapes: ZoneShape[] = [{ leds: 20, placement: 'arms' }, { leds: 20, placement: 'chest' }, { leds: 20, placement: 'legs' }]
  costume = board === 'esp32'
    ? replaceOnce(costume, PIX_POS_STRIP, (_, indent) => pixPosBlock(benchPositions('strip', sizes.map((leds, i) => ({ ...(strip.shapes?.[i] ?? defaultShapes[i % 3]), leds })), 'esp32'), indent, 'strip'), 'the PIX_POS strip markers')
    : fillPixPos(costume, [0, 1, 2].map((i) => ({ ...(strip.shapes?.[i] ?? defaultShapes[i]), leds: strip.zoneLeds[i] ?? 0 })))

  const link: CostumeLink = board === 'esp32' ? strip.link ?? { mode: 'espnow' } : { mode: 'espnow' }
  const wifi = board === 'esp32' && link.mode === 'wifi'
  if (board === 'esp32') costume = replaceOnce(costume, LINK, (_, indent) => linkBlock(indent, link, dancer, project.dancers), 'the LINK block')

  const base = len(t.baseIno)

  const readme = [
    `LumaCue firmware for "${project.name}" (Dancer ${dancer + 1})`,
    `Show length: ${(lengthMs / 1000).toFixed(1)} s · LED output: ${output === 'strip' ? `WS2812B strip (needs the FastLED library): ${board === 'esp32' ? `${sizes.length} segments, ${sizes.reduce((x, y) => x + y, 0)} LEDs` : `zones A/B/C = ${a}/${b}/${c} LEDs`}, brightness ${level}/255` : '5 mm bi-colour LEDs'}`,
    ...(board === 'esp32' ? ['', 'Wiring (each data pin via ~330 ohm to the first LED\'s DIN):', ...sizes.map((n, i) => `  ${String.fromCharCode(65 + i)}  ${(strip.names?.[i] ?? `Zone ${String.fromCharCode(65 + i)}`).padEnd(22)} ${String(n).padStart(4)} LEDs  GPIO ${pins[i]}`)] : []),
    '',
    ...(wifi
      ? [
        `Link: Wi-Fi router "${link.ssid}" (no base station). LumaCue sends the show commands to each costume by UDP.`,
        '',
        `1. Unzip, open ${info.costume}/${info.costume}.ino in the Arduino IDE and upload it to Dancer ${dancer + 1}'s costume.`,
        '2. Switch the router on, then the costume: Serial Monitor (115200) shows "Wi-Fi connected, IP ...".',
        '3. Connect this laptop to the same router. In the LumaCue desktop app, Show Mode: CONNECT WI-FI, check the dancer is online, then ARM, START.',
      ]
      : [
        `1. Unzip, then open ${info.base}/${info.base}.ino in the Arduino IDE and upload it to the base station.`,
        `2. Open ${info.costume}/${info.costume}.ino and upload it to the costume.`,
        '3. Close the Arduino Serial Monitor, then in LumaCue Show Mode click CONNECT USB, ARM, START.',
      ]),
    '',
    `${info.boardText} · Libraries: ${board === 'esp32' ? 'FastLED 3.10.10 or newer' : 'RF24' + (output === 'strip' ? ', FastLED' : '')}`,
    `Wiring and tests: ${info.docs} in the LumaCue repo.`,
    '',
  ].join('\r\n')

  return [
    // Wi-Fi: LumaCue itself is the base station, so there is no base sketch.
    ...(wifi ? [] : [
      { path: `${info.base}/${info.base}.ino`, text: stamp + base },
      { path: `${info.base}/lumacue_protocol.h`, text: t.baseProtocol },
    ]),
    { path: `${info.costume}/${info.costume}.ino`, text: stamp + costume },
    { path: `${info.costume}/lumacue_protocol.h`, text: t.costumeProtocol },
    { path: 'README.txt', text: readme },
  ]
}

/**
 * Every dancer at once: the base station sketch once, then one costume sketch
 * per dancer in dancer_01/ … (each folder still opens as an Arduino sketch).
 */
export function buildFirmwareForAll(
  t: FirmwareTemplates,
  project: ShowProject,
  /** Segment ids, for every costume or each one's own (a prop has its own segments). */
  zoneIdsFor: string[] | ((dancer: number) => string[]),
  output: LedOutput,
  generatedAt = new Date(),
  /** One for every costume, or each dancer's own (their LED counts and pins). */
  stripFor?: StripSettings | ((dancer: number) => StripSettings),
  board: Board = 'nano',
): { path: string; text: string }[] {
  const info = BOARD_INFO[board]
  const stripOf = (d: number) => (typeof stripFor === 'function' ? stripFor(d) : stripFor)
  const strip = stripOf(0)
  const files: { path: string; text: string }[] = []
  const pad = String(project.dancers).length < 2 ? 2 : String(project.dancers).length
  for (let d = 0; d < project.dancers; d++) {
    const one = buildFirmware(t, project, typeof zoneIdsFor === 'function' ? zoneIdsFor(d) : zoneIdsFor, d, output, generatedAt, stripOf(d), board)
    if (d === 0) files.push(...one.filter((f) => f.path.startsWith(`${info.base}/`)))
    const dir = `dancer_${String(d + 1).padStart(pad, '0')}`
    files.push(...one.filter((f) => f.path.startsWith(`${info.costume}/`)).map((f) => ({ path: `${dir}/${f.path}`, text: f.text })))
  }
  const readme = [
    `LumaCue firmware for "${project.name.replace(/[\r\n]+/g, ' ')}": all ${project.dancers} dancers`,
    `Show length: ${(Math.round(project.lengthMs) / 1000).toFixed(1)} s · LED output: ${board === 'esp32' || output === 'strip' ? 'WS2812B strip (needs the FastLED library)' : '5 mm bi-colour LEDs'}`,
    '',
    ...(board === 'esp32' && strip?.link?.mode === 'wifi'
      ? [
        `Link: Wi-Fi router "${strip.link.ssid}" (no base station). Each sketch has its dancer number built in.`,
        `1. For each dancer, upload dancer_NN/${info.costume}/${info.costume}.ino to that dancer's costume. Label the boards!`,
        '2. Switch the router on, then the costumes. Connect this laptop to the same router.',
        '3. In the LumaCue desktop app, Show Mode: CONNECT WI-FI, check every dancer is online, then ARM, START.',
      ]
      : [
        `1. Upload ${info.base}/${info.base}.ino to the base station (once).`,
        `2. For each dancer, upload dancer_NN/${info.costume}/${info.costume}.ino to that dancer's costume. Label the boards!`,
        '3. Close the Arduino Serial Monitor, then in LumaCue Show Mode click CONNECT USB, ARM, START.',
      ]),
    '',
    `${info.boardText} · Libraries: ${board === 'esp32' ? 'FastLED 3.10.10 or newer' : 'RF24' + (output === 'strip' ? ', FastLED' : '')}`,
    '',
  ].join('\r\n')
  files.push({ path: 'README.txt', text: readme })
  return files
}
