import type { AudioAnalysis } from '@/lib/show/analyze'

/**
 * Where the music sits on the show's timeline: the part of the song from
 * inMs to outMs (song time) plays from show time startMs. Without an edit the
 * whole song plays from 0:00, as before.
 */
export interface MusicEdit {
  startMs: number      // show time the music begins at (moving it)
  inMs: number         // song time cut from the beginning
  outMs: number | null // song time it is cut at; null = to the end of the song
}

export const NO_EDIT: MusicEdit = { startMs: 0, inMs: 0, outMs: null }
/** The shortest piece of music that can be left after cutting. */
export const MIN_MUSIC_MS = 500

/** The edit with every number in range for a song of this length. */
export function clampEdit(e: MusicEdit, songMs: number): MusicEdit {
  const song = Math.max(MIN_MUSIC_MS, songMs)
  const inMs = Math.round(Math.max(0, Math.min(song - MIN_MUSIC_MS, e.inMs)))
  const out = e.outMs === null ? null : Math.round(Math.max(inMs + MIN_MUSIC_MS, Math.min(song, e.outMs)))
  return { startMs: Math.round(Math.max(0, e.startMs)), inMs, outMs: out === null || out >= song ? null : out }
}

/** The music's place on the timeline, in show time. */
export function musicSpan(e: MusicEdit | undefined, songMs: number) {
  const m = e ?? NO_EDIT
  const out = m.outMs ?? songMs
  return { startMs: m.startMs, endMs: m.startMs + Math.max(0, out - m.inMs), inMs: m.inMs, outMs: out }
}

/** Song time for a show time (may be outside the part that plays). */
export const songTime = (e: MusicEdit | undefined, showMs: number) => showMs - (e?.startMs ?? 0) + (e?.inMs ?? 0)
/** Show time for a song time. */
export const showTime = (e: MusicEdit | undefined, songMs: number) => songMs - (e?.inMs ?? 0) + (e?.startMs ?? 0)

/** Is the music playing at this show time? */
export function musicPlaysAt(e: MusicEdit | undefined, songMs: number, showMs: number) {
  const s = musicSpan(e, songMs)
  return showMs >= s.startMs && showMs < s.endMs
}

export const isEdited = (e: MusicEdit | undefined) => !!e && (e.startMs !== 0 || e.inMs !== 0 || e.outMs !== null)

/** The song's beats and sections moved to show time, keeping only the part that plays. */
export function analysisOnTimeline(a: AudioAnalysis, e: MusicEdit | undefined, songMs: number): AudioAnalysis {
  if (!isEdited(e)) return a
  const s = musicSpan(e, songMs)
  const keep = (ms: number) => ms >= s.inMs && ms < s.outMs
  const move = (ms: number) => showTime(e, ms)
  return {
    ...a,
    beats: a.beats.filter(keep).map(move),
    downbeats: a.downbeats.filter(keep).map(move),
    accents: a.accents.filter(keep).map(move),
    sections: a.sections
      .filter((x) => x.endMs > s.inMs && x.startMs < s.outMs)
      .map((x) => ({ ...x, startMs: move(Math.max(x.startMs, s.inMs)), endMs: move(Math.min(x.endMs, s.outMs)) })),
  }
}

/** A music edit from a show file; null if missing or unusable. */
export function parseMusicEdit(x: unknown): MusicEdit | null {
  if (!x || typeof x !== 'object') return null
  const r = x as Record<string, unknown>
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 4 * 3600_000
  if (!num(r.startMs) || !num(r.inMs) || !(r.outMs === null || r.outMs === undefined || num(r.outMs))) return null
  const outMs = num(r.outMs) ? Math.round(r.outMs as number) : null
  if (outMs !== null && outMs < (r.inMs as number) + MIN_MUSIC_MS) return null
  const e = { startMs: Math.round(r.startMs as number), inMs: Math.round(r.inMs as number), outMs }
  return isEdited(e) ? e : null
}
