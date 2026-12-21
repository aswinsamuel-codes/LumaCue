import { describe, expect, it } from 'vitest'
import { animsBlock, checkAnimation, compileAnimation, isLineWide, LIBRARY, MAX_ANIMATIONS, MAX_NAME_LENGTH, type AnimInput } from '@/lib/show/animation'
import { CYBER_EXAMPLES } from '@/lib/show/cyber-animations'

const run = (code: string, over: Partial<AnimInput>) => {
  const fn = compileAnimation(code)!
  const rgb = [0, 0, 0]
  fn({ i: 5, n: 30, seg: 1, t: 0, dur: 4000, x: 128, y: 128, speed: 50, c1: [255, 0, 80], c2: [0, 230, 255], dancer: 0, dancers: 4, ...over }, rgb)
  return rgb
}

describe('the animations library', () => {
  it('has plenty of animations, with unique names that fit', () => {
    expect(LIBRARY.length).toBeGreaterThanOrEqual(70)
    expect(LIBRARY.filter((a) => a.kind === 'cyber').length).toBeGreaterThanOrEqual(20)
    expect(LIBRARY.filter((a) => a.kind === 'energy').length).toBeGreaterThanOrEqual(10)
    expect(LIBRARY.filter((a) => a.kind === 'calm').length).toBeGreaterThanOrEqual(10)
    // Each group fits in one show (Add all), even if the whole library doesn't.
    for (const k of new Set(LIBRARY.map((a) => a.kind))) expect(LIBRARY.filter((a) => a.kind === k).length).toBeLessThanOrEqual(MAX_ANIMATIONS)
    expect(new Set(LIBRARY.map((a) => a.name.toLowerCase())).size).toBe(LIBRARY.length)
    for (const a of LIBRARY) expect(a.name.length).toBeLessThanOrEqual(MAX_NAME_LENGTH)
  })

  it('every one passes the code check and builds into the firmware', () => {
    for (const a of LIBRARY) expect({ name: a.name, problems: checkAnimation(a.code).problems }).toEqual({ name: a.name, problems: [] })
    const block = animsBlock('', LIBRARY.map((a, k) => ({ id: `l${k}`, name: a.name, code: a.code })))
    expect(block).toContain('void ')
  })

  it('every one gives real colours (0–255) for any dancer, time and one-dancer shows', () => {
    for (const a of LIBRARY) {
      for (const dancers of [1, 2, 7]) for (let dancer = 0; dancer < dancers; dancer++) for (const t of [0, 999, 2500, 3999]) for (const y of [0, 128, 255]) {
        const rgb = run(a.code, { dancer, dancers, t, y, x: (t / 16) % 256 })
        for (const v of rgb) expect(Number.isFinite(v) && v >= 0 && v <= 255, `${a.name} d${dancer}/${dancers} t${t}`).toBe(true)
      }
    }
  })

  it('split apart starts in the centre of the line and ends at both ends', () => {
    const code = CYBER_EXAMPLES.find((e) => e.name === 'Cyber: split apart')!.code
    const lum = (dancer: number, t: number, x = 128) => run(code, { dancer, dancers: 5, t, x })[0]
    expect(lum(2, 100)).toBeGreaterThan(lum(0, 100))          // start: the middle dancer is lit
    expect(lum(0, 3900, 0)).toBeGreaterThan(lum(2, 3900))     // end: the outer dancers are lit
    expect(lum(4, 3900, 255)).toBeGreaterThan(lum(2, 3900))
  })

  it('merge into one ends lit in the centre, dark at the ends', () => {
    const code = CYBER_EXAMPLES.find((e) => e.name === 'Cyber: merge into one')!.code
    expect(run(code, { dancer: 0, dancers: 5, t: 100, x: 0 })[0]).toBeGreaterThan(run(code, { dancer: 2, dancers: 5, t: 100 })[0])
    expect(run(code, { dancer: 2, dancers: 5, t: 3300 })[0]).toBeGreaterThan(run(code, { dancer: 0, dancers: 5, t: 3300, x: 0 })[0])
  })

  it('calm ones change gently; energetic ones hit hard', () => {
    const jump = (code: string, step: number) => {
      let most = 0
      for (let t = 0; t < 3900; t += 37) for (const y of [20, 128, 230]) for (const dancer of [0, 2]) {
        const a = run(code, { t, y, dancer, dancers: 4, x: 100 }), b = run(code, { t: t + step, y, dancer, dancers: 4, x: 100 })
        most = Math.max(most, ...a.map((v, k) => Math.abs(v - b[k])))
      }
      return most
    }
    for (const a of LIBRARY.filter((x) => x.kind === 'calm')) expect(jump(a.code, 20), a.name).toBeLessThan(30)
    for (const a of LIBRARY.filter((x) => x.kind === 'energy')) expect(jump(a.code, 60), a.name).toBeGreaterThan(80)
  })
})

describe('where an animation goes on the timeline', () => {
  it('one that uses the dancer number plays across the line: All costumes track', () => {
    expect(isLineWide('float p = dancer / dancers;\nr = p;')).toBe(true)
    expect(isLineWide('r = dancer == 0 ? 1 : 0;')).toBe(true)
  })
  it('one that looks the same on every costume stays on the selected track (comments do not count)', () => {
    expect(isLineWide('// every dancer the same\nr = sin(t);')).toBe(false)
  })
  it('the library has both kinds, and every split / stage one is line-wide', () => {
    expect(LIBRARY.some((a) => isLineWide(a.code))).toBe(true)
    expect(LIBRARY.some((a) => !isLineWide(a.code))).toBe(true)
    for (const a of LIBRARY.filter((x) => x.kind === 'stage' || /^Cyber: (split|merge)/.test(x.name))) expect(isLineWide(a.code), a.name).toBe(true)
  })
})
