import { describe, expect, it } from 'vitest'
import { BUILTIN_ANIMS, BUILTIN_LIST, checkAnimation, compileAnimation, EXAMPLES, isUniformAnim, parseAnimations, STARTER_CODE, animsBlock } from '@/lib/show/animation'
import type { AnimInput } from '@/lib/show/animation'
import { benchPositions, compileBenchCues, renderBench } from '@/lib/show/bench'
import { buildLayout } from '@/lib/show/body'
import { parseShowProject, starterProject } from '@/lib/show/model'
import type { ShowProject } from '@/lib/show/model'
import { renderDancer } from '@/lib/show/render'
import { STAGE_EXAMPLES } from '@/lib/show/stage-animations'

const input = (p: Partial<AnimInput> = {}): AnimInput => ({ i: 0, n: 10, seg: 0, t: 0, dur: 1000, x: 128, y: 128, speed: 50, c1: [255, 0, 0], c2: [0, 0, 255], ...p })
const run = (code: string, p: Partial<AnimInput> = {}, start = [0, 0, 0]) => {
  const fn = compileAnimation(code)
  expect(fn).not.toBeNull()
  const rgb = [...start]
  fn!(input(p), rgb)
  return rgb
}

describe('custom animation code', () => {
  it('starter and every example are accepted', () => {
    for (const code of [STARTER_CODE, ...EXAMPLES.map((e) => e.code)]) expect(checkAnimation(code).problems).toEqual([])
  })

  it('sets r, g, b and clamps to 0–255', () => {
    expect(run('r = r1; g = 300; b = -5;')).toEqual([255, 255, 0])
    expect(run('r = r2 + 7.9; g = g1; b = b2;')).toEqual([7, 0, 255])
  })

  it('starts from the colour already there', () => {
    expect(run('r = r / 2;', {}, [100, 50, 20])).toEqual([50, 50, 20])
  })

  it('whole-number variables truncate like C', () => {
    expect(run('int a = 7 / 2.0; r = a;')).toEqual([3, 0, 0])
    expect(run('float a = 7 / 2.0; r = a * 10;')).toEqual([35, 0, 0])
  })

  it('loops work, and a runaway loop leaves the LED as it was', () => {
    expect(run('float s = 0; for (int k = 0; k < 5; k++) { s += 10; } r = s;')).toEqual([50, 0, 0])
    expect(run('while (true) { r = 1; }', {}, [9, 9, 9])).toEqual([9, 9, 9])
    expect(run('for (;;) { r = 1; }', {}, [9, 9, 9])).toEqual([9, 9, 9])
  })

  it('refuses anything outside the animation language', () => {
    const bad = ['r = window.location;', 'r = fetch(1);', 'r = "x";', 'r = a;', 'r = i % 2;', 'r = i & 1;', 'r = (int)x;', 'float sin = 1; r = sin;', 'g1 = 4;'.replace('g1 = 4;', 'float t = 1; r = t;'), 'x = 1;', 'r = (1;', '#include <x>\nr = 1;']
    for (const code of bad) expect(checkAnimation(code).problems.length, code).toBeGreaterThan(0)
    expect(checkAnimation('float k = 1;').problems[0].message).toMatch(/never sets r, g or b/)
  })

  it('reports the line of the problem', () => {
    expect(checkAnimation('float k = 1;\nr = k;\ng = nope;').problems[0].line).toBe(3)
  })

  it('C output swaps helpers for the firmware ones and keeps comments', () => {
    const c = checkAnimation('// sin here stays\nr = sin(t) * 255; g = min(i, 3); b = wave(PI);').c!
    expect(c).toContain('// sin here stays')
    expect(c).toContain('lc_sin(t)')
    expect(c).toContain('lc_min(i, 3)')
    expect(c).toContain('lc_wave(3.14159265f)')
    expect(animsBlock('', [{ id: 'a', name: 'Test', code: 'r = 1;' }])).toContain('case 0: anim_0(')
  })

  it('show files keep animations and custom clips', () => {
    const show = starterProject()
    show.animations = [{ id: 'a1', name: 'Wave', code: STARTER_CODE }]
    show.clips.push({ id: 'c1', track: -1, startMs: 0, durationMs: 1000, effect: 'custom', anim: 'a1', color: '#FF0000', color2: '#0000FF', zones: [], speed: 50 })
    const parsed = parseShowProject(JSON.parse(JSON.stringify(show)))
    expect(parsed.ok && parsed.project.animations).toEqual(show.animations)
    expect(parsed.ok && parsed.project.clips.at(-1)?.anim).toBe('a1')
    expect(parseAnimations([{ id: 'x', code: 'r=1;' }, { id: 'x', code: 'r=2;' }, { nope: 1 }])).toHaveLength(1)
  })

  it('the stage preview and the ESP32 costume light the same colours', () => {
    const show: ShowProject = { ...starterProject(), clips: [], animations: EXAMPLES.map((e, k) => ({ id: `a${k}`, name: e.name, code: e.code })) }
    show.clips = show.animations!.map((a, k) => ({ id: `c${k}`, track: -1, startMs: k * 1000, durationMs: 1000, effect: 'custom' as const, anim: a.id, color: '#FF0055', color2: '#00E5FF', zones: [], speed: 60 }))
    show.lengthMs = show.clips.length * 1000   // room for every example
    const zones = [{ id: 'hat', leds: 12, placement: 'head' as const }, { id: 'top', leds: 30, placement: 'chest' as const }]
    const layout = buildLayout(zones)
    const { cues } = compileBenchCues(show, zones.map((z) => z.id), 0, 'strip', 'esp32')
    expect(cues.every((c) => c.fx === 'FX_CUSTOM')).toBe(true)
    // Same body positions in both: the twin's, as the firmware gets them in PIX_POS.
    const pos = new Uint8Array(layout.total * 2)
    let p = 0
    for (const z of layout.zones) for (const pt of z.points) { pos[p++] = Math.max(0, Math.min(255, Math.round((pt.x / 100) * 255))); pos[p++] = Math.max(0, Math.min(255, Math.round((pt.y / 200) * 255))) }
    const twin = new Float32Array(layout.total * 3)
    const esp = new Uint8Array(layout.total * 3)
    for (let t = 50; t < show.clips.length * 1000; t += 170) {
      renderDancer(show, layout, 0, t, twin)
      renderBench(cues, t, 'strip', esp, zones.map((z) => z.leds), pos, 'esp32')
      for (let k = 0; k < esp.length; k++) expect(Math.abs(esp[k] - Math.trunc(twin[k])), `t=${t} k=${k}`).toBeLessThanOrEqual(1)
    }
  })
})

describe('stage animations (several costumes)', () => {
  const zones = [{ id: 'hat', leds: 12, placement: 'head' as const }, { id: 'top', leds: 30, placement: 'chest' as const }, { id: 'legs', leds: 30, placement: 'legs' as const }]
  const layout = buildLayout(zones)
  const showWith = (name: string, dancers: number, durationMs = 4000): ShowProject => {
    const ex = STAGE_EXAMPLES.find((e) => e.name === name)!
    return { ...starterProject(), dancers, lengthMs: durationMs, animations: [{ id: 's', name, code: ex.code }],
      clips: [{ id: 'c', track: -1, startMs: 0, durationMs, effect: 'custom', anim: 's', color: '#FFFFFF', color2: '#000000', zones: [], speed: 50 }] }
  }
  const level = (show: ShowProject, dancer: number, t: number) => {
    const f = new Float32Array(layout.total * 3)
    renderDancer(show, layout, dancer, t, f)
    return f.reduce((a, v) => a + v, 0) / f.length
  }

  it('are offered in the Animations dialog and pass the checker', () => {
    expect(STAGE_EXAMPLES.length).toBeGreaterThanOrEqual(15)
    for (const e of STAGE_EXAMPLES) {
      expect(EXAMPLES).toContainEqual(e)
      expect(checkAnimation(e.code).problems, e.name).toEqual([])
    }
  })

  it('pass the light: Dancer 1 is lit first, Dancer 3 last', () => {
    const show = showWith('Stage: pass the light', 3)
    expect(level(show, 0, 600)).toBeGreaterThan(level(show, 2, 600) + 5)
    expect(level(show, 2, 3500)).toBeGreaterThan(level(show, 0, 3500) + 5)
  })

  it('domino: one dancer per beat, in order', () => {
    const show = showWith('Stage: domino', 4, 2000)   // bar of 4 beats, 500 ms each
    for (let beat = 0; beat < 4; beat++) {
      const lit = [0, 1, 2, 3].map((d) => level(show, d, beat * 500 + 50))
      expect(lit.indexOf(Math.max(...lit))).toBe(beat)
    }
  })

  it('the ESP32 gets the dancer number and count: same colours as the preview on Dancer 3 of 5', () => {
    const show: ShowProject = { ...starterProject(), dancers: 5, clips: [], animations: STAGE_EXAMPLES.map((e, k) => ({ id: `s${k}`, name: e.name, code: e.code })) }
    show.clips = show.animations!.map((a, k) => ({ id: `c${k}`, track: -1, startMs: k * 1000, durationMs: 1000, effect: 'custom' as const, anim: a.id, color: '#FF0055', color2: '#00E5FF', zones: [], speed: 60 }))
    show.lengthMs = show.clips.length * 1000
    const { cues } = compileBenchCues(show, zones.map((z) => z.id), 2, 'strip', 'esp32')
    const pos = new Uint8Array(layout.total * 2)
    let p = 0
    for (const z of layout.zones) for (const pt of z.points) { pos[p++] = Math.max(0, Math.min(255, Math.round((pt.x / 100) * 255))); pos[p++] = Math.max(0, Math.min(255, Math.round((pt.y / 200) * 255))) }
    const twin = new Float32Array(layout.total * 3)
    const esp = new Uint8Array(layout.total * 3)
    for (let t = 50; t < show.lengthMs; t += 130) {
      renderDancer(show, layout, 2, t, twin)
      renderBench(cues, t, 'strip', esp, zones.map((z) => z.leds), pos, 'esp32')
      for (let k = 0; k < esp.length; k++) expect(Math.abs(esp[k] - Math.trunc(twin[k])), `t=${t} k=${k}`).toBeLessThanOrEqual(1)
    }
  })

  it('the firmware knows its dancer number and the dancer count', () => {
    const block = animsBlock('', [{ id: 'a', name: 'Pass', code: STAGE_EXAMPLES[0].code }])
    expect(block).toContain('((float)(DANCER_ID - 1))')
    expect(block).toContain('((float)NUM_DANCERS)')
  })
})

describe('built-in effects on the ESP32', () => {
  const shapes = [{ leds: 30, placement: 'arms' as const }, { leds: 25, placement: 'chest' as const }, { leds: 40, placement: 'legs' as const }]
  const ids = ['a', 'b', 'c']
  const base = (clips: ShowProject['clips']): ShowProject => ({ ...starterProject(), dancers: 1, lengthMs: 12000, clips })
  const c = (effect: ShowProject['clips'][number]['effect'], startMs: number, over: Partial<ShowProject['clips'][number]> = {}) =>
    ({ id: `${effect}${startMs}`, track: -1, startMs, durationMs: 2000, effect, color: '#FF8800', color2: '#0044FF', zones: [], speed: 60, ...over })

  it('their code passes the checker', () => {
    for (const a of BUILTIN_LIST) expect(checkAnimation(a.code).problems, a.name).toEqual([])
  })

  it('light every LED like the preview (no 250 ms colour steps) and need one cue per clip', () => {
    const p = base([
      c('solid', 0, { durationMs: 12000, color: '#0000FF' }),  // under everything, so blending shows
      c('fade', 0), c('wipe', 2000), c('rainbow', 4000), c('pulse', 6000), c('strobe', 8000), c('twinkle', 10000),
    ])
    const { cues, notes } = compileBenchCues(p, ids, 0, 'strip', 'esp32')
    expect(cues).toHaveLength(7)
    expect(notes.join(' ')).not.toMatch(/colour steps|one colour per zone|zone by zone|50 %/)
    const layout = buildLayout(ids.map((id, i) => ({ id, ...shapes[i] })))
    const pos = benchPositions('strip', shapes, 'esp32')
    const frame = new Float32Array(layout.total * 3)
    const px = new Uint8Array(layout.total * 3)
    let worst = 0
    for (let t = 25; t < 12000; t += 50) {
      renderDancer(p, layout, 0, t, frame)
      renderBench(cues, t, 'strip', px, shapes.map((s) => s.leds), pos, 'esp32')
      for (let k = 0; k < px.length; k++) worst = Math.max(worst, Math.abs(px[k] - Math.min(255, Math.max(0, frame[k]))))
    }
    expect(worst).toBeLessThanOrEqual(3)
  })

  it('the Nano still plays them as colour steps', () => {
    const { notes } = compileBenchCues(base([c('rainbow', 0)]), ids, 0, 'strip', 'nano')
    expect(notes.join(' ')).toMatch(/one colour per zone/)
  })
})

describe('animations worked out once per segment on the ESP32', () => {
  it('only when the code ignores the LED and the colour already there', () => {
    expect(isUniformAnim(BUILTIN_ANIMS.fade.code)).toBe(true)
    expect(isUniformAnim(BUILTIN_ANIMS.pulse.code)).toBe(true)
    expect(isUniformAnim(BUILTIN_ANIMS.strobe.code)).toBe(true)
    expect(isUniformAnim(BUILTIN_ANIMS.wipe.code)).toBe(false)      // uses i
    expect(isUniformAnim(BUILTIN_ANIMS.rainbow.code)).toBe(false)   // uses i
    expect(isUniformAnim(BUILTIN_ANIMS.twinkle.code)).toBe(false)   // reads r
    expect(isUniformAnim('r = 1; g = r;')).toBe(false)              // reads r
    expect(isUniformAnim('r += 5;')).toBe(false)
    expect(isUniformAnim('if (x < 128) r = 255;')).toBe(false)
    expect(isUniformAnim('// i x y in a comment\nr = r1 * wave(t / 500); g = 0; b = b2;')).toBe(true)
  })

  it('animsBlock lists them in animUniform()', () => {
    const block = animsBlock('', [
      { id: 'a', name: 'Per LED', code: 'r = i;' },
      { id: 'b', name: 'Whole segment', code: 'r = r1 * wave(t / 1000);' },
    ])
    expect(block).toContain('bool animUniform(uint8_t which) {')
    expect(block).toContain('case 1: return true;')
    expect(block).not.toContain('case 0: return true;')
    expect(block).toContain('inline float lc_sint(float turns)')
    expect(block).toContain('inline float lc_pow(float a, float b)')
  })
})
