import { describe, it, expect } from 'vitest'
import { clipsWithoutDancer, withoutDancer } from '@/lib/show/dancers'
import { ALL_DANCERS } from '@/lib/show/model'
import type { Clip } from '@/lib/show/model'

const clip = (id: string, track: number) => ({ id, track, startMs: 0, durationMs: 1000 }) as unknown as Clip

describe('removing a dancer', () => {
  it('drops their clips and moves later dancers up one track; All costumes stays', () => {
    const out = clipsWithoutDancer([clip('all', ALL_DANCERS), clip('d0', 0), clip('d1', 1), clip('d2', 2), clip('d3', 3)], 1)
    expect(out.map((c) => [c.id, c.track])).toEqual([['all', ALL_DANCERS], ['d0', 0], ['d2', 1], ['d3', 2]])
  })

  it('removing the last dancer leaves the others as they are', () => {
    const out = clipsWithoutDancer([clip('d0', 0), clip('d1', 1)], 1)
    expect(out.map((c) => [c.id, c.track])).toEqual([['d0', 0]])
  })

  it('shifts per-dancer settings and firmware records the same way', () => {
    expect(withoutDancer({ 0: 'a', 1: 'b', 2: 'c', 4: 'e' }, 1)).toEqual({ 0: 'a', 1: 'c', 3: 'e' })
    expect(withoutDancer({ 0: 'a' }, 0)).toEqual({})
    expect(withoutDancer({}, 3)).toEqual({})
  })
})
