/**
 * Trim and split a clip at the playhead (Show Studio's clip editor and the [ ] keys).
 *
 * Trim start: the clip now begins at the playhead and still ends where it did.
 * Trim end: the clip now ends at the playhead. Split: two clips that meet at
 * the playhead, the second a copy with the same effect and settings. Effects
 * run over a clip's own time, so after trimming the start a fade or wipe plays
 * its whole course in the shorter clip (it does not start half-way through).
 */
import type { Clip } from '@/lib/show/model'

/** The shortest clip a trim or split may leave (same floor as the clip editor's LENGTH field). */
export const MIN_CLIP_MS = 100

export type TrimEdge = 'start' | 'end'

/** The playhead is inside the clip with room for a trim or split on both sides. */
export function canCut(c: Clip, atMs: number): boolean {
  return atMs - c.startMs >= MIN_CLIP_MS && c.startMs + c.durationMs - atMs >= MIN_CLIP_MS
}

/** The clip's new start and length after trimming `edge` to the playhead, or null if the playhead isn't inside it. */
export function trimClip(c: Clip, edge: TrimEdge, atMs: number): Pick<Clip, 'startMs' | 'durationMs'> | null {
  const at = Math.round(atMs)
  if (!canCut(c, at)) return null
  const end = c.startMs + c.durationMs
  return edge === 'start' ? { startMs: at, durationMs: end - at } : { startMs: c.startMs, durationMs: at - c.startMs }
}

/** The two halves of a split at the playhead (the second gets `newId`), or null if the playhead isn't inside it. */
export function splitClip(c: Clip, atMs: number, newId: string): [Clip, Clip] | null {
  const at = Math.round(atMs)
  if (!canCut(c, at)) return null
  const end = c.startMs + c.durationMs
  return [{ ...c, durationMs: at - c.startMs }, { ...c, id: newId, startMs: at, durationMs: end - at }]
}
