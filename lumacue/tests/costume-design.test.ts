import { describe, it, expect } from 'vitest'
import { DESIGN_FILE_KIND, designFileJson, fitSize, parseDesignFile } from '@/lib/show/costume-design'
import { validDesignImage, MAX_DESIGN_CHARS } from '@/store/useDesignStore'
import { COSTUME_TEMPLATES } from '@/lib/show/templates'
import { buildLayout } from '@/lib/show/body'
import { checkPins } from '@/lib/show/esp32-pins'
import { parseCostume } from '@/lib/show/model'

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

describe('Suit 1 template (traced from the sketches)', () => {
  const t = COSTUME_TEMPLATES.find((x) => x.id === 'suit1-sketch')!

  const wired = t.zones.slice(0, 8)

  it('is suit 1 as built: 8 wired strips (696 LEDs, Belt on GPIO 13) plus 2 gloves with no pin yet', () => {
    expect(t).toBeTruthy()
    expect(t.zones.map((z) => z.name)).toEqual(['Hat', 'Body left', 'Body right', 'Belt', 'Leg left', 'Leg right', 'Shoe left', 'Shoe right', 'Glove left', 'Glove right'])
    expect(wired.reduce((n, z) => n + z.leds, 0)).toBe(696)
    expect(t.zones.map((z) => z.pin)).toEqual([16, 18, 17, 13, 19, 23, 27, 12, undefined, undefined])
    expect(t.zones.slice(8).map((z) => z.placement)).toEqual(['glove-l', 'glove-r'])
    expect(checkPins(t.zones).filter((x) => x.level === 'error')).toEqual([])
  })

  it('keeps the drawn LED lines, and every LED lands on the body', () => {
    expect(wired.every((z) => z.placement === 'custom' && (z.paths?.length ?? 0) > 0)).toBe(true)
    const layout = buildLayout(t.zones.map((z) => ({ ...z })))
    expect(layout.total).toBe(696 + 24)
    for (const z of layout.zones) for (const p of z.points) {
      expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x).toBeLessThanOrEqual(100)
      expect(p.y).toBeGreaterThanOrEqual(0); expect(p.y).toBeLessThanOrEqual(200)
    }
  })

  it('survives the same checks as a saved costume', () => {
    const saved = parseCostume({ zones: t.zones, brightness: 25 })
    expect(saved?.zones.length).toBe(10)
    expect(saved?.zones.slice(0, 8).every((z) => z.paths && z.paths.length > 0)).toBe(true)
    expect(saved?.zones.slice(8).every((z) => z.pin === undefined)).toBe(true)
  })
})

describe('costume design files', () => {
  const costume = { zones: [{ id: 'a', name: 'Hat', leds: 20, placement: 'hat' as const, pin: 16 }], brightness: 40, perDancer: { 1: { a: { leds: 22 } } } }

  it('round-trips the costume and its pictures', () => {
    const text = designFileJson('My suit', costume, { front: PNG })
    expect(JSON.parse(text).kind).toBe(DESIGN_FILE_KIND)
    const r = parseDesignFile(text)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.file.name).toBe('My suit')
    expect(r.file.costume.zones[0]).toMatchObject({ name: 'Hat', leds: 20, pin: 16 })
    expect(r.file.costume.brightness).toBe(40)
    expect(r.file.costume.perDancer).toEqual({ 1: { a: { leds: 22 } } })
    expect(r.file.design).toEqual({ front: PNG, back: undefined })
  })

  it('also takes the costume out of a saved show file', () => {
    const show = JSON.stringify({ version: 1, name: 'Show', dancers: 2, lengthMs: 30000, clips: [], costume })
    const r = parseDesignFile(show)
    expect(r.ok && r.file.costume.zones.length).toBe(1)
  })

  it('refuses files without a costume, and drops pictures that are not images', () => {
    expect(parseDesignFile('not json').ok).toBe(false)
    expect(parseDesignFile(JSON.stringify({ kind: DESIGN_FILE_KIND, costume: { zones: [] } })).ok).toBe(false)
    const r = parseDesignFile(JSON.stringify({ kind: DESIGN_FILE_KIND, costume, design: { front: 'javascript:alert(1)', back: 'data:text/html;base64,PHNjcmlwdD4=' } }))
    expect(r.ok && r.file.design).toEqual({ front: undefined, back: undefined })
  })
})

describe('design pictures', () => {
  it('accepts only image data URLs of a sensible size', () => {
    expect(validDesignImage(PNG)).toBe(PNG)
    expect(validDesignImage('data:image/svg+xml;base64,PHN2Zz4=')).toBeUndefined()
    expect(validDesignImage('https://example.com/x.png')).toBeUndefined()
    expect(validDesignImage('data:image/png;base64,' + 'A'.repeat(MAX_DESIGN_CHARS))).toBeUndefined()
    expect(validDesignImage(42)).toBeUndefined()
  })

  it('shrinks big pictures to fit the twin, never enlarges small ones', () => {
    expect(fitSize(3000, 4000)).toEqual({ w: 320, h: 427 })   // limited by width (half the height cap)
    expect(fitSize(1000, 4000)).toEqual({ w: 160, h: 640 })   // limited by height
    expect(fitSize(200, 300)).toEqual({ w: 200, h: 300 })
  })
})
