/**
 * Removing a dancer from the show: their own clips go, and every dancer after
 * them moves up one (Dancer 4 becomes Dancer 3), together with their clips,
 * their own LED counts and pins, and their firmware records.
 */
import { ALL_DANCERS } from '@/lib/show/model'
import type { Clip } from '@/lib/show/model'

/** The clips without dancer `d`'s track; later dancers' clips move up one track. */
export function clipsWithoutDancer(clips: Clip[], d: number): Clip[] {
  return clips
    .filter((c) => c.track !== d)
    .map((c) => (c.track !== ALL_DANCERS && c.track > d ? { ...c, track: c.track - 1 } : c))
}

/** A per-dancer record (keyed 0, 1, 2…) without dancer `d`; later dancers move down one key. */
export function withoutDancer<T>(byDancer: Record<number, T>, d: number): Record<number, T> {
  const out: Record<number, T> = {}
  for (const [k, v] of Object.entries(byDancer)) {
    const i = Number(k)
    if (i === d) continue
    out[i > d ? i - 1 : i] = v
  }
  return out
}
