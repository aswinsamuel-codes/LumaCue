import { describe, expect, it } from 'vitest'
import { analysisOnTimeline, clampEdit, musicPlaysAt, musicSpan, parseMusicEdit, showTime, songTime } from '@/lib/show/music-edit'
import { parseShowProject, showFileJson, starterProject } from '@/lib/show/model'
import { useShowStore } from '@/store/useShowStore'
import type { AudioAnalysis } from '@/lib/show/analyze'

const SONG = 60_000

describe('moving and cutting the music', () => {
  it('maps show time to song time where the music was moved and cut', () => {
    const e = { startMs: 5000, inMs: 10_000, outMs: 40_000 }
    expect(musicSpan(e, SONG)).toEqual({ startMs: 5000, endMs: 35_000, inMs: 10_000, outMs: 40_000 })
    expect(songTime(e, 5000)).toBe(10_000)
    expect(showTime(e, 20_000)).toBe(15_000)
    expect(musicPlaysAt(e, SONG, 4999)).toBe(false)
    expect(musicPlaysAt(e, SONG, 5000)).toBe(true)
    expect(musicPlaysAt(e, SONG, 35_000)).toBe(false)
    // No edit: the whole song from 0:00, as before.
    expect(musicSpan(undefined, SONG)).toEqual({ startMs: 0, endMs: SONG, inMs: 0, outMs: SONG })
    expect(songTime(undefined, 1234)).toBe(1234)
  })

  it('keeps cuts inside the song and at least half a second long', () => {
    expect(clampEdit({ startMs: -50, inMs: -1, outMs: 99_999 }, SONG)).toEqual({ startMs: 0, inMs: 0, outMs: null })
    expect(clampEdit({ startMs: 0, inMs: 30_000, outMs: 30_100 }, SONG)).toEqual({ startMs: 0, inMs: 30_000, outMs: 30_500 })
  })

  it('moves beats and sections with the music and drops the cut parts', () => {
    const a: AudioAnalysis = {
      bpm: 120, beatMs: 500, beats: [0, 9_500, 10_000, 20_000, 40_000], downbeats: [10_000], accents: [],
      sections: [{ startMs: 0, endMs: 15_000, level: 'low', energy: 0.2, drop: false }, { startMs: 45_000, endMs: 60_000, level: 'high', energy: 1, drop: true }],
    }
    const m = analysisOnTimeline(a, { startMs: 5000, inMs: 10_000, outMs: 40_000 }, SONG)
    expect(m.beats).toEqual([5000, 15_000])
    expect(m.downbeats).toEqual([5000])
    expect(m.sections).toEqual([{ startMs: 5000, endMs: 10_000, level: 'low', energy: 0.2, drop: false }])
    expect(analysisOnTimeline(a, undefined, SONG)).toBe(a)
  })

  it('saves the edit in the show file and reads back only sensible values', () => {
    const p = { ...starterProject(), music: { startMs: 2000, inMs: 1000, outMs: 9000 } }
    const r = parseShowProject(JSON.parse(showFileJson(p, { zones: [], brightness: 25 })))
    expect(r.ok && r.project.music).toEqual({ startMs: 2000, inMs: 1000, outMs: 9000 })
    expect(parseMusicEdit({ startMs: 0, inMs: 0, outMs: null })).toBeNull()
    expect(parseMusicEdit({ startMs: -1, inMs: 0, outMs: null })).toBeNull()
    expect(parseMusicEdit({ startMs: 0, inMs: 5000, outMs: 5100 })).toBeNull()
  })

  it('a music edit is one undo step and can set the show length', () => {
    const s = useShowStore.getState()
    s.replaceProject({ ...starterProject(), lengthMs: SONG })
    s.setMusic({ startMs: 0, inMs: 12_000, outMs: null }, 48_000)
    expect(useShowStore.getState().project.music).toEqual({ startMs: 0, inMs: 12_000, outMs: null })
    expect(useShowStore.getState().project.lengthMs).toBe(48_000)
    useShowStore.getState().undo()
    expect(useShowStore.getState().project.music).toBeUndefined()
    expect(useShowStore.getState().project.lengthMs).toBe(SONG)
    useShowStore.getState().redo()
    expect(useShowStore.getState().project.lengthMs).toBe(48_000)
    useShowStore.getState().undo()
    s.setMusic({ startMs: 0, inMs: 0, outMs: null })
    expect(useShowStore.getState().project.music).toBeUndefined()
  })

  it('selecting the music clears the clip selection, and picking a clip clears the music', () => {
    const s = useShowStore.getState()
    s.replaceProject(starterProject())
    const clip = useShowStore.getState().project.clips[0]
    s.selectClip(clip.id)
    s.selectMusic(true)
    expect(useShowStore.getState()).toMatchObject({ musicSelected: true, selectedClipId: null })
    s.selectClip(clip.id)
    expect(useShowStore.getState()).toMatchObject({ musicSelected: false, selectedClipId: clip.id })
    s.selectMusic(true)
    s.selectClip(null)
    expect(useShowStore.getState().musicSelected).toBe(false)
  })
})
