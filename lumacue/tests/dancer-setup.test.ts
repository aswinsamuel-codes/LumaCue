import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { parseCostume, parsePerDancer, parseShowProject, showFileJson, zonesForDancer } from '@/lib/show/model'
import { COSTUME_TEMPLATES } from '@/lib/show/templates'
import { buildFirmwareForAll } from '@/lib/show/firmware-bundle'
import { useCostumeStore } from '@/store/useCostumeStore'
import { clip, FIRMWARE_DIR, project } from './helpers/fixtures'

const suit = COSTUME_TEMPLATES.find((t) => t.id === 'led-suit')!.zones.map((z) => ({ ...z }))
const legL = suit.find((z) => z.placement === 'leg-l')!
const legR = suit.find((z) => z.placement === 'leg-r')!

describe("each dancer's own LED counts and pins", () => {
  it('takes the shared setup and puts in what this dancer has', () => {
    const per = { 1: { [legL.id]: { leds: 106 }, [legR.id]: { leds: 105, pin: 4 } } }
    expect(zonesForDancer(suit, per, 0)).toBe(suit)            // dancer 1: shared
    const d2 = zonesForDancer(suit, per, 1)
    expect(d2.find((z) => z.id === legL.id)).toMatchObject({ leds: 106, pin: legL.pin, name: 'Leg left' })
    expect(d2.find((z) => z.id === legR.id)).toMatchObject({ leds: 105, pin: 4 })
    expect(d2.filter((z, i) => z !== suit[i])).toHaveLength(2)
  })

  it('keeps only well-formed values from a file', () => {
    expect(parsePerDancer({ 0: { a: { leds: 106, pin: 25 }, b: { leds: 0 }, c: { pin: 99 }, d: { leds: 3.5 } }, x: { a: { leds: 5 } }, 99: { a: { leds: 5 } }, '-1': { a: { leds: 5 } } }))
      .toEqual({ 0: { a: { leds: 106, pin: 25 } } })
    expect(parsePerDancer('nope')).toEqual({})
  })

  it('travels in the show file', () => {
    const p = project([clip({})], { dancers: 5 })
    const perDancer = { 2: { [legL.id]: { leds: 106 } } }
    const r = parseShowProject(JSON.parse(showFileJson(p, { zones: suit, brightness: 30, perDancer })))
    expect(r.ok && r.costume?.perDancer).toEqual(perDancer)
    expect(parseCostume({ zones: suit, brightness: 30 })).not.toHaveProperty('perDancer')
  })

  it("every dancer's firmware in the all-dancers zip has that dancer's counts", () => {
    const read = (rel: string) => readFileSync(path.join(path.resolve(FIRMWARE_DIR, '..', 'esp32'), rel), 'utf8')
    const t = { baseIno: read('base/base.ino'), baseProtocol: read('base/lumacue_protocol.h'), costumeIno: read('costume/costume.ino'), costumeProtocol: read('costume/lumacue_protocol.h') }
    const p = project([clip({})], { dancers: 2, lengthMs: 10000 })
    const per = { 1: { [legL.id]: { leds: 106 }, [legR.id]: { leds: 105 } } }
    const files = buildFirmwareForAll(t, p, suit.map((z) => z.id), 'strip', new Date(), (d) => {
      const zs = zonesForDancer(suit, per, d)
      return { zoneLeds: zs.map((z) => z.leds), brightnessPct: 25, shapes: zs, pins: zs.map((z) => z.pin), names: zs.map((z) => z.name), link: { mode: 'wifi', ssid: 'Show' } }
    }, 'esp32')
    const ino = (d: number) => files.find((f) => f.path === `dancer_0${d}/costume/costume.ino`)!.text
    expect(ino(1)).toMatch(/ZONE_LEDS\[NUM_ZONES\] = \{[^}]*\b50, 50\b/)
    expect(ino(2)).toMatch(/ZONE_LEDS\[NUM_ZONES\] = \{[^}]*\b106, 105\b/)
  })
})

describe('costume store: per-dancer values', () => {
  it('sets, clears back to shared, resets, and a new template starts clean', () => {
    const s = useCostumeStore.getState()
    s.setZones(suit, 'test')
    s.setDancerSegment(0, legL.id, { leds: 106 })
    s.setDancerSegment(0, legL.id, { pin: 4 })
    expect(useCostumeStore.getState().perDancer).toEqual({ 0: { [legL.id]: { leds: 106, pin: 4 } } })
    s.setDancerSegment(0, legL.id, { pin: null })
    expect(useCostumeStore.getState().perDancer).toEqual({ 0: { [legL.id]: { leds: 106 } } })
    s.setDancerSegment(0, legL.id, { leds: null })
    expect(useCostumeStore.getState().perDancer).toEqual({})
    s.setDancerSegment(3, legR.id, { leds: 105 })
    s.resetDancer(3)
    expect(useCostumeStore.getState().perDancer).toEqual({})
    s.setDancerSegment(1, legR.id, { leds: 105 })
    s.setZones(suit, 'again')
    expect(useCostumeStore.getState().perDancer).toEqual({})
  })
})
