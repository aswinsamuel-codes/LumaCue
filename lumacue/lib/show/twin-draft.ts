/**
 * The Sketch → Twin builder's working copy of the costume: segments with LED
 * counts, pins and lines, changed by drawing or by Claude, applied to Costume
 * setup only when the person says so.
 */
import { MAX_PATHS, zonePaths, type Placement, type StripPath } from '@/lib/show/body'
import { BOARD_LIMITS } from '@/lib/show/bench'
import type { TwinZone } from '@/lib/ai/twin'

export interface DraftZone {
  id: string
  name: string
  leds: number
  placement: Placement
  pin?: number
  paths?: StripPath[]
}

export const MAX_DRAFT_SEGMENTS = BOARD_LIMITS.esp32.maxZones

export function newZoneId(taken: Set<string>): string {
  for (;;) {
    const id = Math.random().toString(36).slice(2, 9)
    if (!taken.has(id)) return id
  }
}

/** A segment's lines as drawn lines; a ready-made placement becomes its preset lines, so it can be edited. */
export function editablePaths(z: DraftZone): StripPath[] {
  if (z.placement === 'custom') return z.paths ?? []
  return zonePaths({ leds: z.leds, placement: z.placement }).map((p) => ({ side: p.side, points: p.points.map((q) => ({ x: q.x, y: q.y })) }))
}

/** Replace a segment's lines (it becomes a drawn segment). */
export function withPaths(z: DraftZone, paths: StripPath[]): DraftZone {
  return { ...z, placement: 'custom', paths: paths.slice(0, MAX_PATHS) }
}

/**
 * Claude's segments as the new draft. A segment whose name matches one in the
 * current draft keeps that segment's id (so cues on it stay) and, when Claude
 * left the pin out, its pin.
 */
export function mergeAiZones(current: DraftZone[], ai: TwinZone[]): DraftZone[] {
  const byName = new Map(current.map((z) => [z.name.trim().toLowerCase(), z]))
  const taken = new Set<string>()
  return ai.slice(0, MAX_DRAFT_SEGMENTS).map((s) => {
    const old = byName.get(s.name.trim().toLowerCase())
    const id = old && !taken.has(old.id) ? old.id : newZoneId(new Set([...taken, ...current.map((z) => z.id)]))
    taken.add(id)
    const pin = s.pin ?? old?.pin
    return { id, name: s.name, leds: s.leds, placement: 'custom', paths: s.paths, ...(pin !== undefined ? { pin } : {}) }
  })
}

export const draftLeds = (zones: DraftZone[]) => zones.reduce((n, z) => n + z.leds, 0)

/** Why the draft can't be used yet, or null. */
export function draftProblem(zones: DraftZone[]): string | null {
  if (!zones.length) return 'Add at least one segment'
  if (zones.length > MAX_DRAFT_SEGMENTS) return `At most ${MAX_DRAFT_SEGMENTS} segments`
  const empty = zones.find((z) => z.placement === 'custom' && !(z.paths ?? []).some((p) => p.points.length > 0))
  if (empty) return `Draw where “${empty.name}” runs (or remove it)`
  const unnamed = zones.find((z) => !z.name.trim())
  if (unnamed) return 'Every segment needs a name'
  return null
}
