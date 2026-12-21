import { describe, expect, it, beforeEach } from 'vitest'
import { canCut, splitClip, trimClip, MIN_CLIP_MS } from '@/lib/show/trim'
import { useShowStore } from '@/store/useShowStore'
import { starterProject } from '@/lib/show/model'
import type { Clip } from '@/lib/show/model'

const clip: Clip = { id: 'c1', track: 0, startMs: 1000, durationMs: 4000, effect: 'fade', color: '#ff0000', color2: '#0000ff', zones: ['a'], speed: 50 }

describe('trim at the playhead', () => {
  it('trims the start: begins at the playhead, same end', () => {
    expect(trimClip(clip, 'start', 2500)).toEqual({ startMs: 2500, durationMs: 2500 })
  })
  it('trims the end: same start, ends at the playhead', () => {
    expect(trimClip(clip, 'end', 2500)).toEqual({ startMs: 1000, durationMs: 1500 })
  })
  it('refuses when the playhead is outside the clip or too close to an edge', () => {
    for (const at of [0, 1000, 1000 + MIN_CLIP_MS - 1, 5000 - MIN_CLIP_MS + 1, 5000, 9000]) {
      expect(canCut(clip, at)).toBe(false)
      expect(trimClip(clip, 'start', at)).toBeNull()
      expect(trimClip(clip, 'end', at)).toBeNull()
      expect(splitClip(clip, at, 'x')).toBeNull()
    }
  })
  it('splits into two clips that meet at the playhead, keeping the settings', () => {
    const halves = splitClip(clip, 3000.4, 'c2')!
    expect(halves[0]).toEqual({ ...clip, durationMs: 2000 })
    expect(halves[1]).toEqual({ ...clip, id: 'c2', startMs: 3000, durationMs: 2000 })
  })
})

describe('show store trim and split', () => {
  beforeEach(() => {
    useShowStore.getState().replaceProject({ ...starterProject(), clips: [clip] })
  })
  it('trims with one undo step', () => {
    const s = useShowStore.getState()
    expect(s.trimClip('c1', 'end', 2000)).toBe(true)
    expect(useShowStore.getState().project.clips[0]).toMatchObject({ startMs: 1000, durationMs: 1000 })
    useShowStore.getState().undo()
    expect(useShowStore.getState().project.clips[0]).toMatchObject({ startMs: 1000, durationMs: 4000 })
  })
  it('splits and selects the second half; a playhead outside changes nothing', () => {
    expect(useShowStore.getState().splitClip('c1', 9000)).toBe(false)
    expect(useShowStore.getState().project.clips).toHaveLength(1)
    expect(useShowStore.getState().splitClip('c1', 2000)).toBe(true)
    const { project, selectedClipId } = useShowStore.getState()
    expect(project.clips).toHaveLength(2)
    expect(project.clips.find((c) => c.id === selectedClipId)).toMatchObject({ startMs: 2000, durationMs: 3000 })
  })
})
