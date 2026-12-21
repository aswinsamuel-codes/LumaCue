import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { buildFirmware, buildFirmwareForAll } from '@/lib/show/firmware-bundle'
import { benchFingerprint, compileBenchCues, parseCueTable } from '@/lib/show/bench'
import { COSTUME_TEMPLATES } from '@/lib/show/templates'
import { clip, FIRMWARE_DIR, project, readFirmware, tableOf, ZONE_IDS } from './helpers/fixtures'

const ESP32_DIR = path.resolve(FIRMWARE_DIR, '..', 'esp32')
const readEsp = (rel: string) => readFileSync(path.join(ESP32_DIR, rel), 'utf8').replace(/\r\n/g, '\n')
const bench = (rel: string) => readFirmware(rel).replace(/\r\n/g, '\n')

/** The text of a C function, from its signature to the closing brace at column 0. */
function fn(src: string, signature: string) {
  const start = src.indexOf(signature)
  if (start < 0) throw new Error(`${signature} not found`)
  return src.slice(start, src.indexOf('\n}\n', start) + 2)
}

const esp32Templates = () => ({
  baseIno: readEsp('base/base.ino'),
  baseProtocol: readEsp('base/lumacue_protocol.h'),
  costumeIno: readEsp('costume/costume.ino'),
  costumeProtocol: readEsp('costume/lumacue_protocol.h'),
})

describe('ESP32 firmware shares the bench rules (so the preview and simulator apply)', () => {
  const benchCostume = bench('test_costume/test_costume.ino')
  const espCostume = readEsp('costume/costume.ino')
  const benchBase = bench('base_station/base_station.ino')
  const espBase = readEsp('base/base.ino')

  it('renders cues with the same code (ESP32 only widens the integers for >255 LEDs and 16 segments)', () => {
    // uint8_t / uint16_t are the only difference allowed: the ESP32 counts pixels and zone bits in 16 bits.
    const norm = (code: string) => code.replace(/\buint(8|16)_t\b/g, 'uintN_t')
    expect(norm(fn(espCostume, 'uint8_t canvasCoord(uint8_t fx, uint16_t i) {'))).toBe(norm(fn(benchCostume, 'uint8_t canvasCoord(uint8_t fx, uint8_t i) {')))
    // The ESP32's applyCue() first hands FX_CUSTOM cues (custom animations) to applyCustom(); the rest is the bench's.
    const custom = '  if (c.effect == FX_CUSTOM) { applyCustom(c, t); return; }\n'
    expect(fn(espCostume, 'void applyCue(const Cue& c, uint32_t t) {')).toContain(custom)
    expect(norm(fn(espCostume, 'void applyCue(const Cue& c, uint32_t t) {').replace(custom, ''))).toBe(norm(fn(benchCostume, 'void applyCue(const Cue& c, uint32_t t) {')))
    expect(norm(fn(espCostume, 'void render() {'))).toBe(norm(fn(benchCostume, 'void render() {')))
    // Zone of each pixel: a table built from ZONE_LEDS, in segment order like the bench's A, B, C.
    expect(fn(espCostume, 'void buildZoneTable() {')).toContain('ZONE_OF[i++] = z;')
  })

  it('runs the same sync state machine', () => {
    for (const sig of ['void beginRun(const Packet& p, bool late) {', 'void correctClock(const Packet& p) {', 'void onPacket(const Packet& p) {']) {
      expect(fn(espCostume, sig)).toBe(fn(benchCostume, sig))
    }
  })

  it('takes the same serial commands and prints the same lines', () => {
    for (const sig of ['void cmdStart(uint32_t fromMs = 0) {', 'void cmdMusicSync(uint32_t musicMs) {', 'void cmdStatus() {', 'void handleLine(const char* s) {']) {
      expect(fn(espBase, sig)).toBe(fn(benchBase, sig))
    }
  })

  it('uses the same 10-byte packet', () => {
    const packet = (h: string) => h.slice(h.indexOf('enum PacketType'))
    expect(packet(readEsp('costume/lumacue_protocol.h'))).toBe(packet(bench('test_costume/lumacue_protocol.h')))
    expect(readEsp('base/lumacue_protocol.h')).toBe(readEsp('costume/lumacue_protocol.h'))
  })
})

describe('ESP32 firmware download', () => {
  const p = project([clip({ durationMs: 3000 }), clip({ startMs: 3000, effect: 'chase', color: '#00FF00' })], { lengthMs: 42000 })

  it('fills in the ESP32 sketches (strip only) with the show, length, zones and brightness', () => {
    const files = buildFirmware(esp32Templates(), p, ZONE_IDS, 0, '5mm', new Date(), { zoneLeds: [30, 15, 30], brightnessPct: 40 }, 'esp32')
    expect(files.map((f) => f.path)).toEqual(['base/base.ino', 'base/lumacue_protocol.h', 'costume/costume.ino', 'costume/lumacue_protocol.h', 'README.txt'])
    const costume = files[2].text
    expect(costume).toContain('#define OUTPUT_MODE MODE_STRIP') // 5mm request ignored
    expect(costume).toContain('constexpr uint16_t ZONE_LEDS[NUM_ZONES] = { 30, 15, 30 };')
    expect(costume).toContain('constexpr uint8_t  ZONE_PINS[NUM_ZONES] = { 5, 5, 5 };')
    expect(costume).toContain('FastLED.addLeds<WS2812B, 5, GRB>(leds(), 0, 75);')
    expect(costume).toMatch(/const uint32_t SHOW_LENGTH_MS\s*= 42000;/)
    expect(files[0].text).toMatch(/const uint32_t SHOW_LENGTH_MS\s*= 42000;/)
    expect(parseCueTable(costume)).toEqual(tableOf(compileBenchCues(p, ZONE_IDS, 0, 'strip').cues))
    expect(files[4].text).toContain('ESP32 Dev Module')
  })

  it('writes the app\'s current cap into the costume (15 A suit supply, not the old 1 A)', async () => {
    const { CURRENT_LIMIT_MA } = await import('@/lib/show/checklist')
    const t = esp32Templates()
    const old = { ...t, costumeIno: t.costumeIno.replace(/MAX_MILLIAMPS  = \d+;/, 'MAX_MILLIAMPS  = 1000;') }
    const costume = buildFirmware(old, p, ZONE_IDS, 0, 'strip', new Date(), { zoneLeds: [30, 15, 30], brightnessPct: 40 }, 'esp32')[2].text
    expect(CURRENT_LIMIT_MA).toBe(15000)
    expect(costume).toContain('const uint16_t MAX_MILLIAMPS  = 15000;')
    expect(costume).toContain('FastLED.setMaxPowerInVoltsAndMilliamps(5, MAX_MILLIAMPS);')
  })

  it('writes every segment with its own LED count and GPIO pin (LED suit)', () => {
    const suit = COSTUME_TEMPLATES.find((t) => t.id === 'led-suit')!.zones
    const ids = suit.map((z) => z.id)
    const q = project([clip({ durationMs: 2000 }), clip({ startMs: 2000, zones: ['f', 'g'], color: '#0000FF' })], { lengthMs: 5000 })
    const files = buildFirmware(esp32Templates(), q, ids, 0, 'strip', new Date(), {
      zoneLeds: suit.map((z) => z.leds), brightnessPct: 40, shapes: suit, pins: suit.map((z) => z.pin), names: suit.map((z) => z.name),
    }, 'esp32')
    const costume = files[2].text
    expect(costume).toContain('constexpr uint8_t  NUM_ZONES = 11;')
    expect(costume).toContain(`constexpr uint16_t ZONE_LEDS[NUM_ZONES] = { ${suit.map((z) => z.leds).join(', ')} };`)
    expect(costume).toContain(`constexpr uint8_t  ZONE_PINS[NUM_ZONES] = { ${suit.map((z) => z.pin).join(', ')} };`)
    expect(costume).toContain('"Hat", "Body left"')
    expect(costume).toContain(`constexpr uint16_t NUM_PIXELS = ${suit.reduce((n, z) => n + z.leds, 0)};`)
    // One strip per pin, each starting where the previous segment ended.
    let start = 0
    for (const z of suit) {
      expect(costume).toContain(`FastLED.addLeds<WS2812B, ${z.pin}, GRB>(leds(), ${start}, ${z.leds});`)
      start += z.leds
    }
    // Cue masks name every segment: ZALL for the whole suit, ZF | ZG for the two gloves.
    const table = parseCueTable(costume, 11)
    expect(table).toEqual(tableOf(compileBenchCues(q, ids, 0, 'strip', 'esp32').cues))
    expect(table.map((c) => c.zoneMask)).toEqual([0x7ff, (1 << 5) | (1 << 6)])
    expect(costume).toMatch(/ZF \| ZG, FX_SOLID/)
    // One PIX_POS entry per LED.
    expect((/PIX_POS strip begin[\s\S]*?PIX_POS strip end/.exec(costume)![0].match(/\{\d+, \d+\}/g) ?? []).length).toBe(start)
    expect(files[4].text).toMatch(/K {2}Shoe right +15 LEDs {2}GPIO 22/)
  })

  it('chains segments that share a pin into one strip, and refuses a pin used apart', () => {
    const t = esp32Templates()
    const strip = (pins: number[]) => ({ zoneLeds: [10, 20, 30], brightnessPct: 25, pins, names: ['A', 'B', 'C'] })
    const chained = buildFirmware(t, p, ZONE_IDS, 0, 'strip', new Date(), strip([13, 13, 14]), 'esp32')[2].text
    expect(chained).toContain('FastLED.addLeds<WS2812B, 13, GRB>(leds(), 0, 30);')
    expect(chained).toContain('FastLED.addLeds<WS2812B, 14, GRB>(leds(), 30, 30);')
    expect(() => buildFirmware(t, p, ZONE_IDS, 0, 'strip', new Date(), strip([13, 14, 13]), 'esp32')).toThrow(/GPIO 13 is used by segments that aren't next to each other/)
    expect(() => buildFirmware(t, p, ZONE_IDS, 0, 'strip', new Date(), strip([13, 7, 14]), 'esp32')).toThrow(/GPIO 7 can't drive LEDs/)
  })

  it('changing a segment pin means the costume needs new firmware', () => {
    const hw = (pins: number[]) => ({ output: 'strip' as const, board: 'esp32', zoneLeds: [20, 20, 20], brightnessPct: 25, pins })
    expect(benchFingerprint(p, ZONE_IDS, 0, hw([5, 13, 14]))).not.toBe(benchFingerprint(p, ZONE_IDS, 0, hw([5, 13, 18])))
  })

  it('bundles all dancers with ESP32 folder names', () => {
    const files = buildFirmwareForAll(esp32Templates(), { ...p, dancers: 2 }, ZONE_IDS, 'strip', new Date(), undefined, 'esp32')
    expect(files.map((f) => f.path)).toEqual([
      'base/base.ino', 'base/lumacue_protocol.h',
      'dancer_01/costume/costume.ino', 'dancer_01/costume/lumacue_protocol.h',
      'dancer_02/costume/costume.ino', 'dancer_02/costume/lumacue_protocol.h',
      'README.txt',
    ])
  })
})
