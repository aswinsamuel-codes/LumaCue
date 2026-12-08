// Builds the hand-made song show. To rebuild: copy this file, song-anims.ts and beats.json into lumacue/tests/,
// run `npx vitest run tests/build-show.gen.test.ts`, then open song-show.json in Show Studio.
import { it, expect } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { checkAnimation } from '@/lib/show/animation'
import { ALL_DANCERS, parseShowProject } from '@/lib/show/model'
import type { Clip, EffectId, ShowProject } from '@/lib/show/model'
import { compileBenchCues, BOARD_LIMITS } from '@/lib/show/bench'
import { buildLayout } from '@/lib/show/body'
import type { Placement } from '@/lib/show/body'
import { renderDancer } from '@/lib/show/render'
import { SONG_ANIMS } from './song-anims'

const SCRATCH = path.resolve(__dirname)
const beats: number[] = JSON.parse(readFileSync(`${SCRATCH}/beats.json`, 'utf8')).beats
const LENGTH = 209560
const ZONES = [
  { id: 'a', leds: 63, placement: 'hat' }, { id: 'b', leds: 148, placement: 'top-l' }, { id: 'c', leds: 146, placement: 'top-r' },
  { id: 'd', leds: 58, placement: 'belt' }, { id: 'e', leds: 106, placement: 'leg-l' }, { id: 'f', leds: 105, placement: 'leg-r' },
  { id: 'g', leds: 34, placement: 'shoe-l' }, { id: 'h', leds: 36, placement: 'shoe-r' },
] as { id: string; leds: number; placement: Placement }[]
const IDS = ZONES.map((z) => z.id)
const SHOES = ['g', 'h'], HAT = ['a'], TOPS = ['b', 'c'], LEGS = ['e', 'f']

/** Beat k in ms (past the last tracked beat: continue at the average spacing). */
const T = (k: number) => {
  if (k < beats.length) return Math.round(beats[k] * 1000)
  return Math.round((beats[beats.length - 1] + (k - beats.length + 1) * 0.45) * 1000)
}
const anims = SONG_ANIMS.map((a, i) => ({ id: `song${i}`, key: a.key, name: a.name, code: a.code }))
const A = Object.fromEntries(anims.map((a) => [a.key, a.id])) as Record<string, string>

const clips: Clip[] = []
let n = 0
function add(track: number, start: number, end: number, effect: EffectId, color: string, color2 = '#000000', extra: Partial<Clip> = {}) {
  clips.push({ id: `s${n++}`, track, startMs: start, durationMs: Math.max(50, end - start), effect, color, color2, zones: [], speed: 50, ...extra })
}
const base = (s: number, e: number, key: string, c1: string, c2 = '#000000', extra: Partial<Clip> = {}) => add(ALL_DANCERS, s, e, 'custom', c1, c2, { anim: A[key], ...extra })
const top = (s: number, e: number, key: string, c1: string, c2 = '#000000', extra: Partial<Clip> = {}) => add(0, s, e, 'custom', c1, c2, { anim: A[key], ...extra })
/** One clip per bar from beat k0 to k1, cycling through patterns every `per` bars. */
function bars(k0: number, k1: number, per: number, list: [string, string, string?][], layer: typeof base = base, extra: Partial<Clip> = {}) {
  for (let k = k0, j = 0; k < k1; k += 4, j++) {
    const [key, c1, c2] = list[Math.floor(j / per) % list.length]
    layer(T(k), T(Math.min(k + 4, k1)), key, c1, c2 ?? '#000000', extra)
  }
}

const WHITE = '#FFFFFF', BLUE = '#1E3AFF', DEEP = '#120A5A', PURPLE = '#8B2BFF', CYAN = '#00E5FF', MAGENTA = '#FF1FA8', PINK = '#FF5FD0'
const ORANGE = '#FF7A00', TEAL = '#00C9A7', RED = '#FF1020', GOLD = '#FFB800', GREEN = '#22FF66', ICE = '#9FE8FF'

// 0:01 – 0:16 intro: slow breathing blue → purple, stars coming in
base(1000, T(32), 'breath', BLUE, PURPLE, { speed: 40 })
top(T(16), T(32), 'starfield', ICE, DEEP)
// 0:16 – 0:34 build: flowing cyan, comets on the tops, rising to the drop
base(T(32), T(64), 'gradFlow', CYAN, DEEP, { speed: 55 })
bars(48, 64, 1, [['comets', WHITE, CYAN]], (s, e, k, c1, c2, x) => add(0, s, e, 'custom', c1, c2, { anim: A[k], zones: TOPS, ...x }))
base(T(64), T(72), 'riser', CYAN, WHITE)
top(T(68), T(72), 'strobeBuild', WHITE, CYAN)
// 0:34 drop 1
top(T(72), T(74), 'shock', MAGENTA)
bars(72, 100, 2, [['bassRise', MAGENTA, CYAN], ['lrBounce', MAGENTA, CYAN], ['headToToe', CYAN, MAGENTA], ['rippleBeat', MAGENTA, PURPLE]])
bars(76, 100, 1, [['beatFlash', WHITE, MAGENTA]], (s, e, k, c1, c2) => add(0, s, e, 'custom', c1, c2, { anim: A[k], zones: SHOES }))
// 0:47 short break
base(T(100), T(104), 'lightning', WHITE, PURPLE)
top(T(100), T(104), 'scanner', CYAN, '#000000')
// 0:49 drop 1, second half
top(T(104), T(106), 'shock', CYAN)
bars(104, 132, 2, [['segHop', CYAN, MAGENTA], ['zipper', MAGENTA, CYAN], ['equalizer', CYAN, MAGENTA], ['rainbowBeat', WHITE]])
bars(104, 132, 1, [['snarePair', WHITE]], (s, e, k, c1, c2) => add(0, s, e, 'custom', c1, c2, { anim: A[k], zones: HAT }))
base(T(132), T(134), 'riser', MAGENTA, WHITE)
top(T(132), T(134), 'strobeBuild', WHITE, MAGENTA)
top(T(134), T(136), 'shock', WHITE)
// 1:03 breakdown: liquid purple, stars
base(T(136), T(152), 'plasma', PURPLE, BLUE)
top(T(140), T(152), 'starfield', WHITE, '#000000')
// 1:10 groove: orange and teal
top(T(152), T(154), 'shock', ORANGE)
bars(152, 180, 2, [['comets', ORANGE, TEAL], ['mirror', TEAL, ORANGE], ['bassRise', ORANGE, TEAL], ['rain', TEAL, ORANGE]])
bars(152, 180, 1, [['beatFlash', ORANGE, TEAL]], (s, e, k, c1, c2) => add(0, s, e, 'custom', c1, c2, { anim: A[k], zones: SHOES }))
// 1:23 riser to the big drop
base(T(180), T(192), 'riser', GOLD, WHITE)
top(T(188), T(192), 'strobeBuild', WHITE, GOLD)
// 1:28 big drop: reds and white
top(T(192), T(194), 'shock', RED)
bars(192, 220, 2, [['bassRise', RED, WHITE], ['lrBounce', RED, WHITE], ['rippleBeat', WHITE, RED], ['headToToe', RED, ORANGE]])
bars(196, 220, 1, [['snarePair', WHITE]], (s, e, k, c1, c2) => add(0, s, e, 'custom', c1, c2, { anim: A[k], zones: [...HAT, ...TOPS] }))
base(T(220), T(224), 'scanner', WHITE, RED)
top(T(220), T(224), 'lightning', WHITE, '#000000')
top(T(224), T(226), 'shock', WHITE)
bars(224, 252, 2, [['equalizer', RED, GOLD], ['fire', RED], ['segHop', WHITE, RED], ['zipper', RED, ORANGE]])
bars(232, 240, 1, [['sparkleBurst', WHITE]], top)
bars(224, 252, 1, [['beatFlash', WHITE, RED]], (s, e, k, c1, c2) => add(0, s, e, 'custom', c1, c2, { anim: A[k], zones: SHOES }))
base(T(252), T(254), 'strobeBuild', RED, WHITE)
top(T(254), T(256), 'shock', WHITE)
// 1:57 break: cool blue rain
base(T(256), T(272), 'breath', BLUE, CYAN, { speed: 70 })
top(T(258), T(272), 'rain', ICE, '#000000')
// 2:04 groove 3: green and cyan
top(T(272), T(274), 'shock', GREEN)
bars(272, 288, 1, [['mirror', GREEN, CYAN], ['comets', CYAN, GREEN], ['halves', GREEN, CYAN], ['beatFlash', CYAN, GREEN]])
// 2:12 long build
base(T(288), T(304), 'gradFlow', GREEN, DEEP, { speed: 70 })
bars(288, 304, 1, [['equalizer', GREEN, WHITE]], (s, e, k, c1, c2) => add(0, s, e, 'custom', c1, c2, { anim: A[k], zones: TOPS }))
base(T(304), T(312), 'riser', GREEN, WHITE)
// 2:22 build gets intense
bars(312, 324, 1, [['rainbowBeat', WHITE]])
top(T(312), T(324), 'strobeBuild', WHITE, '#000000', { zones: [...HAT, ...SHOES] })
base(T(324), T(328), 'riser', WHITE, CYAN)
top(T(326), T(328), 'strobeBuild', WHITE, CYAN)
// 2:30 quiet breakdown
base(T(328), T(344), 'plasma', PINK, DEEP)
top(T(328), T(344), 'starfield', WHITE, '#000000')
top(T(335), T(339), 'sparkleBurst', WHITE)
// 2:37 last riser, gap, then the climax
base(T(344), T(352), 'gradFlow', GOLD, PURPLE, { speed: 80 })
base(T(352), T(359), 'riser', GOLD, WHITE)
top(T(355), T(359), 'strobeBuild', WHITE, GOLD)
add(0, T(359), T(360), 'blackout', '#000000')
// 2:44 climax: every colour
top(T(360), T(362), 'shock', GOLD)
bars(360, 416, 2, [
  ['rainbowBeat', WHITE], ['bassRise', GOLD, MAGENTA], ['spiral', WHITE], ['rippleBeat', CYAN, MAGENTA],
  ['segHop', GOLD, PURPLE], ['lrBounce', CYAN, MAGENTA], ['fire', RED], ['headToToe', MAGENTA, CYAN],
  ['equalizer', CYAN, MAGENTA], ['comets', GOLD, RED], ['zipper', WHITE, PURPLE], ['halves', MAGENTA, CYAN],
  ['mirror', GOLD, PURPLE], ['rainbowBeat', WHITE],
])
bars(360, 416, 1, [['snarePair', WHITE]], (s, e, k, c1, c2) => add(0, s, e, 'custom', c1, c2, { anim: A[k], zones: HAT }))
bars(384, 392, 1, [['sparkleBurst', WHITE]], top)
// 3:09 break before the last drop
base(T(416), T(422), 'lightning', WHITE, PURPLE)
top(T(416), T(422), 'scanner', CYAN, '#000000')
base(T(422), T(424), 'strobeBuild', WHITE, '#000000')
// 3:12 final drop: white and red, fast changes
top(T(424), T(426), 'shock', WHITE)
bars(424, 448, 1, [['lrBounce', WHITE, RED], ['bassRise', RED, WHITE], ['zipper', WHITE, RED], ['rippleBeat', RED, WHITE], ['segHop', WHITE, RED], ['rainbowBeat', WHITE]])
bars(424, 448, 1, [['heartbeat', WHITE, '#000000']], (s, e, k, c1, c2) => add(0, s, e, 'custom', c1, c2, { anim: A[k], zones: SHOES }))
bars(428, 448, 1, [['snarePair', WHITE]], (s, e, k, c1, c2) => add(0, s, e, 'custom', c1, c2, { anim: A[k], zones: HAT }))
// 3:24 stop, three last hits, fade out
top(T(451), T(453), 'shock', WHITE)
top(T(453), T(456), 'shock', RED)
base(T(456), LENGTH, 'fadeOut', RED, WHITE)

it('builds the song show', () => {
  for (const a of anims) {
    const { problems } = checkAnimation(a.code)
    expect(problems, `${a.name}: ${JSON.stringify(problems)}`).toEqual([])
  }
  const used = new Set(clips.filter((c) => c.effect === 'custom').map((c) => c.anim))
  const show: ShowProject = {
    version: 1, name: 'Song show (hand-made)', dancers: 1, lengthMs: LENGTH,
    audioName: 'WhatsApp Audio 2026-12-06 at 6.19.26 AM.mp3', clips,
    animations: anims.map(({ id, name, code }) => ({ id, name, code })),
  }
  const parsed = parseShowProject(JSON.parse(JSON.stringify(show)))
  if (!parsed.ok) throw new Error(parsed.error)
  expect(parsed.project.clips.length).toBe(clips.length)
  console.log('warnings', JSON.stringify(parsed.warnings))
  const { cues, notes } = compileBenchCues(show, IDS, 0, 'strip', 'esp32')
  // Preview frame stats: how dark / bright it is through the song.
  const layout = buildLayout(ZONES)
  const f = new Float32Array(layout.total * 3)
  let dark = 0, samples = 0, sum = 0
  for (let t = 1500; t < LENGTH - 2000; t += 250) {
    renderDancer(show, layout, 0, t, f)
    let s = 0
    for (let i = 0; i < f.length; i++) s += f[i]
    const avg = s / f.length
    sum += avg; samples++
    if (avg < 3) dark++
  }
  writeFileSync(SCRATCH + '/song-stats.json', JSON.stringify({ warnings: parsed.warnings, clips: clips.length, anims: anims.length, unused: anims.filter((a) => !used.has(a.id)).map((a) => a.name), cues: cues.length, budget: BOARD_LIMITS.esp32.cueBudget, notes, darkFrames: `${dark}/${samples}`, avgLevel: (sum / samples).toFixed(1) }, null, 1))
  writeFileSync(`${SCRATCH}/song-show.json`, JSON.stringify(show))
})
