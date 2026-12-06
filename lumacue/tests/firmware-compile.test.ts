/**
 * End to end: auto-cue a song, export a dancer's firmware and compile it with
 * the real Arduino toolchain for the Nano. Skipped when arduino-cli isn't found
 * (set ARDUINO_CLI to its path, or install the Arduino IDE 2).
 */
import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { analyzeAudio } from '@/lib/show/analyze'
import { generateCues } from '@/lib/show/autocue'
import { buildFirmware } from '@/lib/show/firmware-bundle'
import { compileBenchCues } from '@/lib/show/bench'
import { clickTrack, fakeAudioBuffer, project, templates, ZONE_IDS } from './helpers/fixtures'

function findCli() {
  const candidates = [
    process.env.ARDUINO_CLI,
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Arduino IDE', 'resources', 'app', 'lib', 'backend', 'resources', 'arduino-cli.exe'),
  ].filter(Boolean) as string[]
  return candidates.find((c) => existsSync(c))
}

const cli = findCli()
// ARDUINO_LIBRARIES overrides the folder with RF24 (and FastLED for the strip build).
const libs = process.env.ARDUINO_LIBRARIES ?? path.join(os.homedir(), 'Documents', 'Arduino', 'libraries')
const hasRf24 = existsSync(path.join(libs, 'RF24'))
const hasFastLed = existsSync(path.join(libs, 'FastLED'))

describe.skipIf(!cli || !hasRf24)('firmware compiles for the Arduino Nano', () => {
  const SR = 22050
  const a = analyzeAudio(fakeAudioBuffer(clickTrack(128, 180, SR), SR))
  const show = project(generateCues(a, 5, 180000, { style: 'energetic', palette: 'neon', stagger: true, accents: true }), { name: 'E2E 3-minute show', dancers: 5, lengthMs: 180000 })

  console.log(`E2E show: ${show.clips.length} clips -> ${compileBenchCues(show, ZONE_IDS, 2).cues.length} cues for dancer 3`)
  const compile = (output: '5mm' | 'strip') => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'lumacue-fw-'))
    // Uneven zones and a non-default brightness, as Costume Setup would give.
    for (const f of buildFirmware(templates(), show, ZONE_IDS, 2, output, new Date(), { zoneLeds: [30, 15, 30], brightnessPct: 40 })) {
      mkdirSync(path.dirname(path.join(dir, f.path)), { recursive: true })
      writeFileSync(path.join(dir, f.path), f.text)
    }
    // Build inside the temp folder (not Arduino's shared cache) and remove it afterwards.
    const run = (sketch: string) => execFileSync(cli!, ['compile', '-b', 'arduino:avr:nano:cpu=atmega328old', '--libraries', libs, '--build-path', path.join(dir, `build-${sketch}`), path.join(dir, sketch)], { encoding: 'utf8' })
    try {
      return { costume: run('test_costume'), base: run('base_station') }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  const flashPct = (log: string) => Number(/Sketch uses \d+ bytes \((\d+)%\)/.exec(log)?.[1])

  it('5 mm build fits in flash with a 3-minute auto-cued show', () => {
    const { costume, base } = compile('5mm')
    console.log(`5mm costume: ${/Sketch uses.*/.exec(costume)?.[0]}`)
    expect(flashPct(costume)).toBeLessThan(95)
    expect(flashPct(base)).toBeLessThan(95)
  }, 180000)

  it.skipIf(!hasFastLed)('WS2812B strip build fits too', () => {
    const { costume } = compile('strip')
    console.log(`strip costume: ${/Sketch uses.*/.exec(costume)?.[0]}`)
    expect(flashPct(costume)).toBeLessThan(95)
  }, 180000)
})

/**
 * ESP32 build: needs the esp32 core. Point ARDUINO_ESP32_DATA at an Arduino data
 * folder that has packages/esp32 (and ARDUINO_LIBRARIES at one with FastLED).
 */
const espData = process.env.ARDUINO_ESP32_DATA
const hasEsp32 = !!espData && existsSync(path.join(espData, 'packages', 'esp32'))

describe.skipIf(!cli || !hasEsp32 || !hasFastLed)('ESP32 firmware compiles', () => {
  it('base and a costume with a 3-minute auto-cued show', async () => {
    const { readFileSync } = await import('node:fs')
    const esp = path.resolve(__dirname, '..', '..', 'firmware', 'esp32')
    const t = {
      baseIno: readFileSync(path.join(esp, 'base', 'base.ino'), 'utf8'),
      baseProtocol: readFileSync(path.join(esp, 'base', 'lumacue_protocol.h'), 'utf8'),
      costumeIno: readFileSync(path.join(esp, 'costume', 'costume.ino'), 'utf8'),
      costumeProtocol: readFileSync(path.join(esp, 'costume', 'lumacue_protocol.h'), 'utf8'),
    }
    const SR = 22050
    const a = analyzeAudio(fakeAudioBuffer(clickTrack(128, 180, SR), SR))
    const show = project(generateCues(a, 5, 180000, { style: 'energetic', palette: 'neon', stagger: true, accents: true }), { dancers: 5, lengthMs: 180000 })
    const dir = mkdtempSync(path.join(os.tmpdir(), 'lumacue-esp32-'))
    for (const f of buildFirmware(t, show, ZONE_IDS, 1, 'strip', new Date(), { zoneLeds: [30, 15, 30], brightnessPct: 40 }, 'esp32')) {
      mkdirSync(path.dirname(path.join(dir, f.path)), { recursive: true })
      writeFileSync(path.join(dir, f.path), f.text)
    }
    const env = { ...process.env, ARDUINO_DIRECTORIES_DATA: espData }
    const run = (sketch: string) => execFileSync(cli!, ['compile', '-b', 'esp32:esp32:esp32', '--libraries', libs, '--build-path', path.join(dir, `build-${sketch}`), path.join(dir, sketch)], { encoding: 'utf8', env })
    try {
      for (const sketch of ['base', 'costume']) {
        const log = run(sketch)
        console.log(`esp32 ${sketch}: ${/Sketch uses.*/.exec(log)?.[0]}`)
        expect(log).toMatch(/Sketch uses \d+ bytes/)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }, 600000)

  it('LED suit over the Wi-Fi router: 11 segments, each on its own GPIO pin, with a 3-minute auto-cued show', async () => {
    const { readFileSync } = await import('node:fs')
    const { COSTUME_TEMPLATES } = await import('@/lib/show/templates')
    const esp = path.resolve(__dirname, '..', '..', 'firmware', 'esp32')
    const t = {
      baseIno: readFileSync(path.join(esp, 'base', 'base.ino'), 'utf8'),
      baseProtocol: readFileSync(path.join(esp, 'base', 'lumacue_protocol.h'), 'utf8'),
      costumeIno: readFileSync(path.join(esp, 'costume', 'costume.ino'), 'utf8'),
      costumeProtocol: readFileSync(path.join(esp, 'costume', 'lumacue_protocol.h'), 'utf8'),
    }
    // The costume as measured (pant legs 106 / 105 LEDs), typed into Costume Setup.
    const suit = COSTUME_TEMPLATES.find((x) => x.id === 'led-suit')!.zones
      .map((z) => ({ ...z, leds: z.placement === 'leg-l' ? 106 : z.placement === 'leg-r' ? 105 : z.leds }))
    const SR = 22050
    const a = analyzeAudio(fakeAudioBuffer(clickTrack(128, 180, SR), SR))
    const show = project(generateCues(a, 5, 180000, { style: 'energetic', palette: 'neon', stagger: true, accents: true }), { dancers: 5, lengthMs: 180000 })
    // Plus every example custom animation, and one with a loop and whole numbers, played on Dancer 2 (one clip longer than a cue can hold).
    const { EXAMPLES } = await import('@/lib/show/animation')
    show.animations = [...EXAMPLES, { name: 'Loop', code: 'int lit = 0;\nfor (int k = 0; k < 4; k++) { if (fmod(i, 4) == k) lit = k; }\nr = lit * 60; g = 0; b = clamp(t / 10, 0, 255);' }]
      .map((e, k) => ({ id: `a${k}`, name: e.name, code: e.code }))
    show.animations.forEach((anim, k) => show.clips.push({ id: `c${k}`, track: 1, startMs: 1000 + k * 3000, durationMs: k === 0 ? 70000 : 2000, effect: 'custom', anim: anim.id, color: '#FF0055', color2: '#00E5FF', zones: [], speed: 50 }))
    const dir = mkdtempSync(path.join(os.tmpdir(), 'lumacue-esp32-suit-'))
    const files = buildFirmware(t, show, suit.map((z) => z.id), 1, 'strip', new Date(), {
      zoneLeds: suit.map((z) => z.leds), brightnessPct: 40, shapes: suit, pins: suit.map((z) => z.pin), names: suit.map((z) => z.name),
      link: { mode: 'wifi', ssid: 'LumaCue Show', password: 'stage2026' },
    }, 'esp32')
    expect(files.some((f) => f.path.startsWith('base/'))).toBe(false)
    expect(files[0].text).toContain('#define LINK_MODE LINK_WIFI')
    expect(files[0].text).toContain('const uint8_t NUM_ANIMS = 6;')
    for (const f of files.filter((f) => f.path.startsWith('costume/'))) {
      mkdirSync(path.dirname(path.join(dir, f.path)), { recursive: true })
      writeFileSync(path.join(dir, f.path), f.text)
    }
    const env = { ...process.env, ARDUINO_DIRECTORIES_DATA: espData }
    try {
      const log = execFileSync(cli!, ['compile', '-b', 'esp32:esp32:esp32', '--libraries', libs, '--build-path', path.join(dir, 'build'), path.join(dir, 'costume')], { encoding: 'utf8', env })
      console.log(`esp32 LED suit costume: ${/Sketch uses.*/.exec(log)?.[0]}`)
      expect(log).toMatch(/Sketch uses \d+ bytes/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }, 600000)
})
