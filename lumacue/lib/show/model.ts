import { MAX_PATHS, MAX_PATH_POINTS, PLACEMENTS } from '@/lib/show/body'
import type { Placement, StripPath } from '@/lib/show/body'
import { parseAnimations } from '@/lib/show/animation'
import type { CustomAnimation } from '@/lib/show/animation'
import { parseMusicEdit } from '@/lib/show/music-edit'
import type { MusicEdit } from '@/lib/show/music-edit'

/**
 * LumaCue show file. A show is a list of clips on tracks: one track drives
 * every costume, and each dancer has their own track layered on top.
 */

export type EffectId = 'solid' | 'fade' | 'pulse' | 'strobe' | 'chase' | 'wipe' | 'rainbow' | 'twinkle' | 'blackout' | 'rise' | 'sweep' | 'ripple' | 'custom'

/** Track number for clips that play on every costume. Dancer tracks are 0, 1, 2… */
export const ALL_DANCERS = -1

export interface Clip {
  id: string
  track: number
  startMs: number
  durationMs: number
  effect: EffectId
  color: string
  color2: string
  zones: string[]   // costume zone ids; empty = whole costume
  speed: number     // 0–100
  anim?: string     // effect 'custom': id of the show's custom animation
}

/**
 * A named part of the show in which some costume zones stay dark whatever the
 * clips say, e.g. "Hands only" (everything but the hand bands dark), then
 * "Full costume". Overlapping sections combine: a zone dark in either is dark.
 */
export interface ShowSection {
  id: string
  name: string
  startMs: number
  endMs: number
  darkZones: string[]   // costume zone ids
}

export interface ShowProject {
  version: 1
  name: string
  dancers: number
  lengthMs: number
  audioName: string | null
  audioUrl?: string          // YouTube link when the music comes from YouTube
  music?: MusicEdit          // the music moved or cut on the timeline (a music file only)
  clips: Clip[]
  sections?: ShowSection[]   // optional, so older show files still open
  animations?: CustomAnimation[]  // custom animations written in LumaCue (effect 'custom')
}

/** Zones kept dark by sections at time t. */
export function darkZonesAt(project: ShowProject, t: number): Set<string> | null {
  if (!project.sections?.length) return null
  let dark: Set<string> | null = null
  for (const s of project.sections) {
    if (t >= s.startMs && t < s.endMs && s.darkZones.length) {
      dark ??= new Set()
      for (const z of s.darkZones) dark.add(z)
    }
  }
  return dark
}

export interface EffectInfo {
  id: EffectId
  label: string
  short: string
  hint: string
  usesColor2?: boolean
  noColor?: boolean    // the colour setting isn't used (blackout, rainbow)
  usesSpeed?: boolean
}

export const EFFECTS: EffectInfo[] = [
  { id: 'solid', label: 'Solid', short: 'SOL', hint: 'One steady colour' },
  { id: 'fade', label: 'Fade', short: 'FAD', hint: 'Blend from colour 1 to colour 2 over the clip', usesColor2: true },
  { id: 'pulse', label: 'Pulse', short: 'PLS', hint: 'Smooth breathing', usesSpeed: true },
  { id: 'strobe', label: 'Strobe', short: 'STR', hint: 'Hard on/off flashes', usesSpeed: true },
  { id: 'chase', label: 'Chase', short: 'CHS', hint: 'A light segment runs along the strip', usesSpeed: true },
  { id: 'wipe', label: 'Wipe', short: 'WIP', hint: 'Fills the strip from start to end over the clip' },
  { id: 'rainbow', label: 'Rainbow', short: 'RBW', hint: 'Moving colour wheel', usesSpeed: true, noColor: true },
  { id: 'twinkle', label: 'Twinkle', short: 'TWK', hint: 'Random sparkles', usesSpeed: true },
  { id: 'blackout', label: 'Blackout', short: 'OFF', hint: 'Forces LEDs dark (masks clips below)', noColor: true },
  // Canvas effects: move across the body by LED position (lib/show/canvas.ts)
  { id: 'rise', label: 'Rise', short: 'RIS', hint: 'A band of light travels up the body', usesSpeed: true },
  { id: 'sweep', label: 'Sweep', short: 'SWP', hint: 'A band of light crosses the body, left to right', usesSpeed: true },
  { id: 'ripple', label: 'Ripple', short: 'RPL', hint: 'Rings of light spread out from the chest', usesSpeed: true },
]

/** A clip playing one of the show's custom animations (not in the palette: those are listed by name). */
export const CUSTOM_EFFECT: EffectInfo = { id: 'custom', label: 'Custom', short: 'ANI', hint: 'Your own animation code', usesColor2: true, usesSpeed: true }

export const EFFECT_BY_ID = Object.fromEntries([...EFFECTS, CUSTOM_EFFECT].map((e) => [e.id, e])) as Record<EffectId, EffectInfo>

/** The name a clip shows: its custom animation's name, or the effect's. */
export function clipLabel(clip: Pick<Clip, 'effect' | 'anim'>, project: Pick<ShowProject, 'animations'>) {
  if (clip.effect === 'custom') return project.animations?.find((a) => a.id === clip.anim)?.name ?? 'Missing animation'
  return EFFECT_BY_ID[clip.effect].label
}

export function trackLabel(track: number, props?: Props) {
  if (track === ALL_DANCERS) return 'All costumes'
  const prop = props?.[track]
  return prop ? prop.name : `Dancer ${track + 1}`
}

export function makeId() {
  return Math.random().toString(36).slice(2, 9)
}

/** A short starter show so the editor isn't empty on first open. */
export function starterProject(): ShowProject {
  const clip = (track: number, startMs: number, durationMs: number, effect: EffectId, color: string, extra: Partial<Clip> = {}): Clip => ({
    id: makeId(), track, startMs, durationMs, effect, color, color2: '#000000', zones: [], speed: 50, ...extra,
  })
  return {
    version: 1,
    name: 'New show',
    dancers: 5,
    lengthMs: 30000,
    audioName: null,
    clips: [
      clip(ALL_DANCERS, 0, 3000, 'fade', '#000000', { color2: '#00E5FF' }),
      clip(ALL_DANCERS, 3000, 4000, 'chase', '#00E5FF', { speed: 60 }),
      clip(ALL_DANCERS, 7000, 3000, 'strobe', '#FFFFFF', { speed: 70 }),
      clip(0, 10000, 2000, 'wipe', '#FF0055'),
      clip(1, 10500, 2000, 'wipe', '#FF0055'),
      clip(2, 11000, 2000, 'wipe', '#FF0055'),
      clip(3, 11500, 2000, 'wipe', '#FF0055'),
      clip(4, 12000, 2000, 'wipe', '#FF0055'),
      clip(ALL_DANCERS, 14000, 6000, 'rainbow', '#FFFFFF', { speed: 40 }),
      clip(ALL_DANCERS, 20000, 5000, 'twinkle', '#FFD000', { speed: 55 }),
      clip(ALL_DANCERS, 25000, 5000, 'pulse', '#7C3AED', { speed: 45 }),
    ],
  }
}

export function formatShowTime(ms: number) {
  const s = Math.max(0, ms) / 1000
  const m = Math.floor(s / 60)
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`
}

/** Costume setup saved next to the show in a .lumacue.json file, so the file works on another laptop. */
export interface SavedCostume {
  zones: { id: string; name: string; leds: number; placement: Placement; paths?: StripPath[]; pin?: number }[]
  brightness: number
  /** Each dancer's own LED counts and pins where their costume differs from the shared setup. */
  perDancer?: PerDancer
  /** Performers that are props (the logo, the 40…): their own segments instead of the suit's. */
  props?: Props
}

/**
 * A prop performer: a board with LED lines on it (no body), its own ESP32 and
 * segments. Drawn lines use the same 100 × 200 front-view box as a costume.
 * Its LED counts and pins can still be changed per dancer (perDancer).
 */
export interface PropSetup {
  kind: string
  name: string
  zones: SavedCostume['zones']
}
/** By performer index (0 = the first track). */
export type Props = Record<number, PropSetup>

/** One dancer's own value for a segment; anything left out comes from the shared setup. */
export interface DancerSegment { leds?: number; pin?: number }
/** By dancer index (0 = Dancer 1), then by segment id. */
export type PerDancer = Record<number, Record<string, DancerSegment>>

/** The segments of one dancer's costume: the shared setup with that dancer's own LED counts and pins. */
export function zonesForDancer<Z extends { id: string; leds: number; pin?: number }>(zones: Z[], perDancer: PerDancer | undefined, dancer: number, props?: Props): Z[] {
  // A prop has its own segments (same fields as a costume zone).
  const list = props?.[dancer] ? (props[dancer].zones as unknown as Z[]) : zones
  const own = perDancer?.[dancer]
  if (!own) return list
  return list.map((z) => {
    const o = own[z.id]
    if (!o) return z
    return { ...z, ...(o.leds !== undefined ? { leds: o.leds } : {}), ...(o.pin !== undefined ? { pin: o.pin } : {}) }
  })
}

const okLeds = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 300
const okPinNo = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 39

/** Per-dancer values from a file or storage: only well-formed numbers are kept. */
export function parsePerDancer(x: unknown, maxDancers = 50): PerDancer {
  const out: PerDancer = {}
  if (!x || typeof x !== 'object') return out
  for (const [dk, segs] of Object.entries(x as Record<string, unknown>)) {
    const d = Number(dk)
    if (!Number.isInteger(d) || d < 0 || d >= maxDancers || !segs || typeof segs !== 'object') continue
    const one: Record<string, DancerSegment> = {}
    for (const [id, v] of Object.entries(segs as Record<string, unknown>).slice(0, 64)) {
      const r = (v ?? {}) as { leds?: unknown; pin?: unknown }
      const seg: DancerSegment = { ...(okLeds(r.leds) ? { leds: r.leds } : {}), ...(okPinNo(r.pin) ? { pin: r.pin } : {}) }
      if (id.length <= 32 && Object.keys(seg).length) one[id] = seg
    }
    if (Object.keys(one).length) out[d] = one
  }
  return out
}

export type ParseResult =
  | { ok: true; project: ShowProject; costume?: SavedCostume; warnings: string[] }
  | { ok: false; error: string }

/** The show file: the show plus the costume setup it was made for. */
export function showFileJson(project: ShowProject, costume: SavedCostume) {
  return JSON.stringify({ ...project, costume }, null, 2)
}

const PLACEMENT_IDS = new Set<string>([...PLACEMENTS.map((p) => p.id), 'custom'])

/** Drawn LED lines from a file or storage: kept only if they are well-formed, clamped to the figure. */
function parsePaths(x: unknown): StripPath[] | undefined {
  if (!Array.isArray(x)) return undefined
  const clamp = (v: number, hi: number) => Math.max(0, Math.min(hi, v))
  const paths = x.slice(0, MAX_PATHS).flatMap((raw): StripPath[] => {
    const r = raw as { side?: unknown; points?: unknown }
    if (!r || (r.side !== 'front' && r.side !== 'back') || !Array.isArray(r.points)) return []
    const points = r.points.slice(0, MAX_PATH_POINTS)
      .filter((q): q is { x: number; y: number } => !!q && Number.isFinite((q as { x: number }).x) && Number.isFinite((q as { y: number }).y))
      .map((q) => ({ x: Math.round(clamp(q.x, 100) * 10) / 10, y: Math.round(clamp(q.y, 200) * 10) / 10 }))
    return points.length ? [{ side: r.side, points }] : []
  })
  return paths.length ? paths : undefined
}

/** Checks a saved costume setup (show file or browser storage); null if it can't be used. */
export function parseCostume(x: unknown): SavedCostume | null {
  if (!x || typeof x !== 'object') return null
  const r = x as Record<string, unknown>
  if (!Array.isArray(r.zones)) return null
  const zones = r.zones.filter(
    (z): z is SavedCostume['zones'][number] =>
      !!z && typeof z.id === 'string' && typeof z.name === 'string' && typeof z.leds === 'number' && z.leds >= 1 && z.leds <= 300 && PLACEMENT_IDS.has(z.placement),
  )
  if (!zones.length) return null
  const brightness = typeof r.brightness === 'number' && Number.isFinite(r.brightness) ? Math.max(5, Math.min(100, Math.round(r.brightness))) : 25
  return {
    zones: zones.map((z) => {
      const paths = z.placement === 'custom' ? parsePaths((z as { paths?: unknown }).paths) : undefined
      // ESP32 data pin: kept if it is a whole GPIO number (checked against the safe pins when exporting).
      const pin = (z as { pin?: unknown }).pin
      const okPin = typeof pin === 'number' && Number.isInteger(pin) && pin >= 0 && pin <= 39
      return { id: z.id, name: z.name, leds: Math.round(z.leds), placement: z.placement, ...(paths ? { paths } : {}), ...(okPin ? { pin } : {}) }
    }),
    brightness,
    ...(r.perDancer ? { perDancer: parsePerDancer(r.perDancer) } : {}),
    ...(r.props ? { props: parseProps(r.props) } : {}),
  }
}

/** Prop performers from a file or storage: each kept only if its segments can be used. */
export function parseProps(x: unknown, maxDancers = 50): Props {
  const out: Props = {}
  if (!x || typeof x !== 'object') return out
  for (const [dk, v] of Object.entries(x as Record<string, unknown>)) {
    const d = Number(dk)
    const r = (v ?? {}) as { kind?: unknown; name?: unknown; zones?: unknown }
    if (!Number.isInteger(d) || d < 0 || d >= maxDancers || typeof r.name !== 'string' || !r.name.trim()) continue
    // A prop's segments pass the same checks as a costume's (and the firmware's 16-segment limit).
    const zones = parseCostume({ zones: Array.isArray(r.zones) ? r.zones.slice(0, 16) : r.zones })?.zones
    if (!zones) continue
    out[d] = { kind: typeof r.kind === 'string' ? r.kind.slice(0, 20) : 'prop', name: r.name.trim().slice(0, 40), zones }
  }
  return out
}

const EFFECT_IDS = new Set<string>([...EFFECTS.map((e) => e.id), 'custom'])
const HEX = /^#[0-9a-fA-F]{6}$/
const MAX_LENGTH_MS = 60 * 60 * 1000
const MAX_DANCERS = 50

/**
 * Checks a show read from a file or browser storage and repairs what it safely
 * can (missing colours, out-of-range numbers), dropping clips that can't be
 * repaired. Anything that isn't a LumaCue show at all is refused, so a bad
 * file gives a clear message instead of crashing the editor on every frame.
 */
export function parseShowProject(x: unknown): ParseResult {
  if (!x || typeof x !== 'object') return { ok: false, error: 'not a LumaCue show (no data)' }
  const raw = x as Record<string, unknown>
  if (raw.version !== 1) return { ok: false, error: raw.version === undefined ? 'not a LumaCue show (no version)' : `show file version ${String(raw.version)} is not supported by this LumaCue` }
  if (!Array.isArray(raw.clips)) return { ok: false, error: 'not a LumaCue show (no clips list)' }

  const warnings: string[] = []
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : NaN)
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

  let lengthMs = num(raw.lengthMs)
  if (!(lengthMs > 0)) { warnings.push('Show length was missing; set to 30 s'); lengthMs = 30000 }
  if (lengthMs > MAX_LENGTH_MS) { warnings.push('Show length was over 60 min; cut to 60 min'); lengthMs = MAX_LENGTH_MS }
  let dancers = Math.round(num(raw.dancers))
  if (!(dancers >= 1)) { warnings.push('Dancer count was missing; set to 1'); dancers = 1 }
  if (dancers > MAX_DANCERS) { warnings.push(`Dancer count was over ${MAX_DANCERS}; cut to ${MAX_DANCERS}`); dancers = MAX_DANCERS }

  const clips: Clip[] = []
  const ids = new Set<string>()
  let dropped = 0, repaired = 0
  for (const c of raw.clips as unknown[]) {
    if (!c || typeof c !== 'object') { dropped++; continue }
    const r = c as Record<string, unknown>
    const startMs = num(r.startMs), durationMs = num(r.durationMs)
    const effect = typeof r.effect === 'string' && EFFECT_IDS.has(r.effect) ? (r.effect as EffectId) : null
    const track = Math.round(num(r.track ?? ALL_DANCERS))
    // Clips on a dancer beyond the current count are kept: lowering the count
    // hides them, and raising it again brings them back, as in the editor.
    if (!effect || !(startMs >= 0) || !(durationMs > 0) || !(track >= ALL_DANCERS) || track >= MAX_DANCERS || startMs >= lengthMs) { dropped++; continue }
    let fixed = false
    const validHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v)
    if (!validHex(r.color) || (r.color2 !== undefined && !validHex(r.color2))) fixed = true
    const color = validHex(r.color) ? r.color : '#FFFFFF'
    const color2 = validHex(r.color2) ? r.color2 : '#000000'
    if (r.zones !== undefined && !Array.isArray(r.zones)) fixed = true
    const zones = Array.isArray(r.zones) ? r.zones.filter((z): z is string => typeof z === 'string') : []
    const speedRaw = num(r.speed)
    const speed = Number.isFinite(speedRaw) ? clamp(speedRaw, 0, 100) : 50
    if (Number.isFinite(speedRaw) && speed !== speedRaw) fixed = true
    let id = typeof r.id === 'string' && r.id ? r.id : makeId()
    if (ids.has(id)) { id = makeId(); fixed = true }
    ids.add(id)
    if (fixed) repaired++
    const anim = effect === 'custom' && typeof r.anim === 'string' ? { anim: r.anim } : {}
    clips.push({ id, track, startMs, durationMs, effect, color, color2, zones, speed, ...anim })
  }
  const sections: ShowSection[] = []
  if (raw.sections !== undefined) {
    let badSections = 0
    for (const s of Array.isArray(raw.sections) ? raw.sections : []) {
      const r = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>
      const startMs = num(r.startMs), endMs = Math.min(num(r.endMs), lengthMs)
      // Checked after clamping to the show, so a section past the end doesn't come back inverted.
      if (!(startMs >= 0) || !(endMs > startMs)) { badSections++; continue }
      sections.push({
        id: typeof r.id === 'string' && r.id ? r.id : makeId(),
        name: typeof r.name === 'string' && r.name.trim() ? r.name : 'Section',
        startMs,
        endMs,
        darkZones: Array.isArray(r.darkZones) ? r.darkZones.filter((z): z is string => typeof z === 'string') : [],
      })
    }
    if (!Array.isArray(raw.sections)) badSections++
    if (badSections) warnings.push(`${badSections} section${badSections > 1 ? 's' : ''} couldn't be read and ${badSections > 1 ? 'were' : 'was'} left out`)
  }
  if (dropped) warnings.push(`${dropped} clip${dropped > 1 ? 's' : ''} couldn't be read and ${dropped > 1 ? 'were' : 'was'} left out`)
  if (repaired) warnings.push(`${repaired} clip${repaired > 1 ? 's' : ''} had missing or invalid settings and ${repaired > 1 ? 'were' : 'was'} repaired`)

  const animations = parseAnimations(raw.animations)
  if (Array.isArray(raw.animations) && animations.length < Math.min(raw.animations.length, 32)) warnings.push("Some custom animations couldn't be read and were left out")

  let costume: SavedCostume | undefined
  if (raw.costume !== undefined) {
    costume = parseCostume(raw.costume) ?? undefined
    if (!costume) warnings.push("The costume setup saved in the file couldn't be read; keeping the current one")
  }

  return {
    ok: true,
    warnings,
    ...(costume ? { costume } : {}),
    project: {
      version: 1,
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Untitled show',
      dancers,
      lengthMs,
      audioName: typeof raw.audioName === 'string' ? raw.audioName : null,
      ...(typeof raw.audioUrl === 'string' && /^https:\/\//.test(raw.audioUrl) ? { audioUrl: raw.audioUrl } : {}),
      ...(parseMusicEdit(raw.music) ? { music: parseMusicEdit(raw.music)! } : {}),
      clips,
      ...(sections.length ? { sections: sections.sort((a, b) => a.startMs - b.startMs) } : {}),
      ...(animations.length ? { animations } : {}),
    },
  }
}
