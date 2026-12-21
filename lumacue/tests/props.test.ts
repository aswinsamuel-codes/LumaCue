import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { ALL_DANCERS, parseCostume, parseProps, trackLabel, zonesForDancer } from '@/lib/show/model'
import { FORTY_PROP, LOGO_PROP, PROP_TEMPLATES } from '@/lib/show/props'
import { buildLayout, MAX_PATH_POINTS, MAX_PATHS } from '@/lib/show/body'
import { buildFirmware } from '@/lib/show/firmware-bundle'
import { renderDancer } from '@/lib/show/render'
import { COSTUME_TEMPLATES } from '@/lib/show/templates'
import { clip, FIRMWARE_DIR, project } from './helpers/fixtures'

const ESP32_DIR = path.resolve(FIRMWARE_DIR, '..', 'esp32')
const readEsp = (rel: string) => readFileSync(path.join(ESP32_DIR, rel), 'utf8').replace(/\r\n/g, '\n')
const esp32Templates = () => ({
  baseIno: readEsp('base/base.ino'),
  baseProtocol: readEsp('base/lumacue_protocol.h'),
  costumeIno: readEsp('costume/costume.ino'),
  costumeProtocol: readEsp('costume/lumacue_protocol.h'),
})
const suit = COSTUME_TEMPLATES.find((t) => t.id === 'led-suit')!.zones

describe('prop performers (logo, 40)', () => {
  it('the logo has the segments of the real board (4 fire layers), each on its own pin', () => {
    expect(LOGO_PROP.zones.map((z) => z.name)).toEqual(['Fire 1 (outer)', 'Fire 2', 'Fire 3', 'Fire 4 (core)', 'Stem', 'Hand', 'Gear', 'Head'])
    expect(new Set(LOGO_PROP.zones.map((z) => z.pin)).size).toBe(8)
    expect(new Set(FORTY_PROP.zones.map((z) => z.pin)).size).toBe(FORTY_PROP.zones.length)
    // The fire layers sit inside one another, outer edge first.
    const width = (k: number) => { const xs = LOGO_PROP.zones[k].paths![0].points.map((q) => q.x); return Math.max(...xs) - Math.min(...xs) }
    expect(width(0)).toBeGreaterThan(width(1)); expect(width(1)).toBeGreaterThan(width(2)); expect(width(2)).toBeGreaterThan(width(3))
  })

  it('ready-made props pass the show-file checks unchanged', () => {
    for (const t of PROP_TEMPLATES) {
      expect(t.zones.length).toBeLessThanOrEqual(16)
      for (const z of t.zones) {
        expect(z.paths!.length).toBeLessThanOrEqual(MAX_PATHS)
        for (const p of z.paths!) {
          expect(p.points.length).toBeLessThanOrEqual(MAX_PATH_POINTS)
          for (const q of p.points) {
            expect(q.x).toBeGreaterThanOrEqual(0); expect(q.x).toBeLessThanOrEqual(100)
            expect(q.y).toBeGreaterThanOrEqual(0); expect(q.y).toBeLessThanOrEqual(200)
          }
        }
      }
      expect(parseCostume({ zones: t.zones })!.zones).toEqual(t.zones)
    }
    // Their segment ids never clash with a suit's.
    const suitIds = new Set(suit.map((z) => z.id))
    for (const t of PROP_TEMPLATES) for (const z of t.zones) expect(suitIds.has(z.id)).toBe(false)
  })

  it('saves and loads props with the costume, dropping damaged ones', () => {
    const saved = parseCostume(JSON.parse(JSON.stringify({ zones: suit, brightness: 30, props: { 4: LOGO_PROP, 5: FORTY_PROP } })))!
    expect(saved.props).toEqual({ 4: LOGO_PROP, 5: FORTY_PROP })
    expect(parseProps({ 0: { name: '', zones: LOGO_PROP.zones }, 1: { name: 'x', zones: [] }, '-1': LOGO_PROP, 2: { name: 'Logo', zones: LOGO_PROP.zones } }))
      .toEqual({ 2: { kind: 'prop', name: 'Logo', zones: LOGO_PROP.zones } })
  })

  it('a prop has its own segments (with its own counts and pins); suits keep theirs', () => {
    const props = { 4: LOGO_PROP }
    const perDancer = { 4: { 'lg-fire1': { leds: 140, pin: 25 } }, 1: { a: { leds: 99 } } }
    const logo = zonesForDancer(suit, perDancer, 4, props)
    expect(logo.map((z) => z.id)).toEqual(LOGO_PROP.zones.map((z) => z.id))
    expect(logo.find((z) => z.id === 'lg-fire1')).toMatchObject({ leds: 140, pin: 25 })
    expect(zonesForDancer(suit, perDancer, 1, props)[0].leds).toBe(99)
    expect(zonesForDancer(suit, perDancer, 0, props)).toBe(suit)
    expect(trackLabel(4, props)).toBe('Karunya logo')
    expect(trackLabel(1, props)).toBe('Dancer 2')
    expect(trackLabel(ALL_DANCERS, props)).toBe('All costumes')
  })

  it('whole-costume clips light a prop; clips for suit parts skip it', () => {
    const layout = buildLayout(LOGO_PROP.zones)
    const p = project([
      clip({ durationMs: 1000, color: '#FF0000' }),
      clip({ startMs: 1000, durationMs: 1000, zones: ['a', 'b'], color: '#00FF00' }),
      clip({ startMs: 2000, durationMs: 1000, zones: ['lg-fire1'], track: 4, color: '#0000FF' }),
    ], { lengthMs: 3000, dancers: 5 })
    const f = new Float32Array(layout.total * 3)
    const lit = () => { let n = 0; for (let i = 0; i < layout.total; i++) if (f[i * 3] + f[i * 3 + 1] + f[i * 3 + 2] > 12) n++; return n }
    renderDancer(p, layout, 4, 500, f)
    expect(lit()).toBe(layout.total)
    renderDancer(p, layout, 4, 1500, f)
    expect(lit()).toBe(0)
    renderDancer(p, layout, 4, 2500, f)
    expect(lit()).toBe(LOGO_PROP.zones.find((z) => z.id === 'lg-fire1')!.leds)
  })

  it("a prop's ESP32 firmware has its own segments, counts and pins", () => {
    const z = FORTY_PROP.zones
    const p = project([clip({ durationMs: 2000 })], { lengthMs: 5000, dancers: 6 })
    const files = buildFirmware(esp32Templates(), p, z.map((x) => x.id), 5, 'strip', new Date(), {
      zoneLeds: z.map((x) => x.leds), brightnessPct: 40, shapes: z, pins: z.map((x) => x.pin), names: z.map((x) => x.name),
    }, 'esp32')
    const costume = files.find((f) => f.path.endsWith('costume.ino'))!.text
    expect(costume).toContain(`constexpr uint8_t  NUM_ZONES = ${z.length};`)
    expect(costume).toContain(`constexpr uint16_t ZONE_LEDS[NUM_ZONES] = { ${z.map((x) => x.leds).join(', ')} };`)
    expect(costume).toContain(`constexpr uint8_t  ZONE_PINS[NUM_ZONES] = { ${z.map((x) => x.pin).join(', ')} };`)
    expect(costume).toContain('"4 outer border"')
    expect(costume).toMatch(/DANCER_ID\s*=\s*6;/)
  })
})
