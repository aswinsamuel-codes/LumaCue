import { describe, expect, it } from 'vitest'
import { COSTUME_TEMPLATES } from '@/lib/show/templates'
import { PLACEMENTS } from '@/lib/show/body'
import { BOARD_LIMITS, benchZoneLeds } from '@/lib/show/bench'
import { checkPins } from '@/lib/show/esp32-pins'

describe('costume templates', () => {
  const placements = new Set<string>(PLACEMENTS.map((p) => p.id))
  for (const t of COSTUME_TEMPLATES) {
    it(`${t.label}: valid zones with stable ids a, b, c…`, () => {
      expect(t.zones.map((z) => z.id)).toEqual('abcdefghijklmnop'.slice(0, t.zones.length).split(''))
      for (const z of t.zones) {
        // 'custom' zones carry their own drawn paths instead of a preset placement
        if (z.placement === 'custom') expect(z.paths?.length).toBeGreaterThan(0)
        else expect(placements.has(z.placement)).toBe(true)
        expect(z.leds).toBeGreaterThan(0)
      }
      // the bench strip build takes the first 3 zones as they are, scaled down only if they don't fit the board
      const first3 = [0, 1, 2].map((i) => t.zones[i]?.leds ?? 0)
      const total = first3.reduce((a, b) => a + b, 0)
      const max = BOARD_LIMITS.nano.maxPixels
      expect(benchZoneLeds(t.zones.map((z) => z.leds))).toEqual(total <= max ? first3 : first3.map((v) => Math.floor((v * max) / total)))
    })
  }
  it('the LED suit has a strip per segment, each on its own safe ESP32 pin', () => {
    const suit = COSTUME_TEMPLATES.find((t) => t.id === 'led-suit')!
    expect(suit.zones.map((z) => z.name)).toEqual(['Hat', 'Body left', 'Body right', 'Arm left', 'Arm right', 'Glove left', 'Glove right', 'Leg left', 'Leg right', 'Shoe left', 'Shoe right'])
    const pins = suit.zones.map((z) => z.pin)
    expect(new Set(pins).size).toBe(pins.length)
    expect(checkPins(suit.zones).filter((x) => x.message.includes('GPIO') && !x.message.includes('separate strips'))).toEqual([])
  })
  it('the bench template matches the bench firmware', () => {
    expect(COSTUME_TEMPLATES[0].zones.map((z) => z.leds)).toEqual([20, 20, 20])
  })
})
