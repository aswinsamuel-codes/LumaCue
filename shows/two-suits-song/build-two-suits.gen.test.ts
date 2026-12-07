// Builds the 2-dancer version of the suit 1 song show, with Stage animations (light passing between bodies).
// To rebuild: copy this file into lumacue/tests/ and run `npx vitest run tests/build-two-suits.gen.test.ts`.
// Reads ../suit1-song/suit1-song-show.lumacue.json and ../suit1-song/beats.json; writes two-suits-song-show.lumacue.json here.
import { it, expect } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { checkAnimation, MAX_ANIMATIONS } from '@/lib/show/animation'
import { STAGE_EXAMPLES } from '@/lib/show/stage-animations'
import { ALL_DANCERS, parseShowProject } from '@/lib/show/model'
import type { Clip, ShowProject } from '@/lib/show/model'
import { compileBenchCues } from '@/lib/show/bench'

const SHOWS = path.resolve(__dirname, '..', '..', 'shows')
const HERE = path.join(SHOWS, 'two-suits-song')
const src = JSON.parse(readFileSync(path.join(SHOWS, 'suit1-song', 'suit1-song-show.lumacue.json'), 'utf8'))
const beats: number[] = JSON.parse(readFileSync(path.join(SHOWS, 'suit1-song', 'beats.json'), 'utf8')).beats
const T = (k: number) => Math.round((k < beats.length ? beats[k] : beats[beats.length - 1] + (k - beats.length + 1) * 0.45) * 1000)

const stage = STAGE_EXAMPLES.map((e, i) => ({ id: `stage${i}`, name: e.name.replace('Stage: ', 'Stage · '), code: e.code }))
const S = (name: string) => stage.find((a) => a.name === `Stage · ${name}`)!.id

let n = 0
const clips: Clip[] = []
// Windows (beat ranges) where the Stage animations replace the main pattern.
const windows: [number, number][] = []
function put(k0: number, k1: number, name: string, c1: string, c2 = '#000000', speed = 50) {
  clips.push({ id: `t${n++}`, track: ALL_DANCERS, startMs: T(k0), durationMs: T(k1) - T(k0), effect: 'custom', anim: S(name), color: c1, color2: c2, zones: [], speed })
}
function barsOf(k0: number, k1: number, list: [string, string, string?][]) {
  windows.push([k0, k1])
  for (let k = k0, j = 0; k < k1; k += 4, j++) {
    const [name, c1, c2] = list[j % list.length]
    put(k, Math.min(k + 4, k1), name, c1, c2)
  }
}
const W = '#FFFFFF', MAG = '#FF1FA8', CY = '#00E5FF', PUR = '#8B2BFF', OR = '#FF7A00', TEAL = '#00C9A7', RED = '#FF1020', GOLD = '#FFB800', GREEN = '#22FF66', DEEP = '#120A5A'

// Drop 1: kicks echo from one suit to the other, dominoes, ping-pong, call and response
barsOf(76, 100, [['echo kick', MAG, CY], ['domino', CY], ['ping-pong', W, MAG], ['call and response', MAG, CY]])
barsOf(100, 104, [['lightning strikes', W, PUR]])
// Breakdown: one rainbow over both suits
windows.push([136, 152]); put(136, 152, 'rainbow across', W, '#000000', 30)
// Riser: one line of light climbs up suit 1 and comes down suit 2
windows.push([180, 188]); put(180, 188, 'snake through bodies', GOLD)
// Big drop: the light passes between the bodies
barsOf(196, 220, [['pass the light', RED, W], ['burst from centre', W, RED], ['mirror pairs', RED, W], ['team split', RED, OR]])
// Groove 3
barsOf(272, 288, [['ping-pong', GREEN, CY], ['call and response', GREEN, CY], ['meet in the middle', CY], ['domino', GREEN]])
// Climax: everything passes between the suits
barsOf(364, 412, [['call and response', GOLD, MAG], ['echo kick', CY, MAG], ['pass the light', GOLD, PUR], ['domino', MAG],
  ['team split', CY, MAG], ['burst from centre', GOLD, RED], ['ping-pong', W, CY], ['spotlight soloist', GOLD, PUR],
  ['meet in the middle', W], ['mirror pairs', MAG, CY], ['echo kick', GOLD, RED], ['call and response', CY, MAG]])
windows.push([412, 416]); put(412, 416, 'stadium wave', W, DEEP)
// Final drop
barsOf(428, 448, [['echo kick', RED, W], ['team split', W, RED], ['burst from centre', RED, W], ['call and response', W, RED], ['pass the light', W, RED]])

it('builds the two-suit show', () => {
  for (const a of stage) expect(checkAnimation(a.code).problems, a.name).toEqual([])
  const inWindow = (c: Clip) => windows.some(([k0, k1]) => c.startMs >= T(k0) - 5 && c.startMs < T(k1) - 5)
  // Keep the main lane outside the windows; copy Dancer 1's accents (hits, shoe kicks, hat snares) to Dancer 2.
  const kept: Clip[] = []
  for (const c of src.clips as Clip[]) {
    if (c.track === ALL_DANCERS && c.effect === 'custom' && inWindow(c)) continue
    kept.push(c)
    if (c.track === 0) kept.push({ ...c, id: `${c.id}d2`, track: 1 })
  }
  const show: ShowProject = {
    ...src, name: 'Two suits · song show (Stage animations)', dancers: 2,
    clips: [...kept, ...clips], animations: [...src.animations, ...stage],
  }
  expect(show.animations!.length).toBeLessThanOrEqual(MAX_ANIMATIONS)
  const parsed = parseShowProject(JSON.parse(JSON.stringify(show)))
  if (!parsed.ok) throw new Error(parsed.error)
  expect(parsed.warnings).toEqual([])
  for (const d of [0, 1]) expect(compileBenchCues(show, src.costume.zones.map((z: { id: string }) => z.id), d, 'strip', 'esp32').notes).toEqual([])
  writeFileSync(path.join(HERE, 'two-suits-song-show.lumacue.json'), JSON.stringify(show, null, 2) + '\n')
})
