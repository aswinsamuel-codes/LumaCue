/**
 * Sketch → digital twin with an AI model (Claude by default): the shared part (browser and server).
 * The server route (app/api/ai/twin) sends the person's sketches and chat to
 * Claude with TWIN_SYSTEM and gets back a reply and, when it has one, a
 * costume: segments with LED counts and LED lines in the twin's 100 × 200
 * front-view box. aiCostumeToZones turns that into Costume setup zones, with
 * the same checks as a costume file.
 */
import { parseCostume } from '@/lib/show/model'
import { isValidLedPin } from '@/lib/show/esp32-pins'
import { BOARD_LIMITS } from '@/lib/show/bench'
import type { StripPath } from '@/lib/show/body'

export const AI_MODEL = 'claude-opus-5-5'
export const MAX_SKETCHES = 6
/** Characters of one sketch's base64 (about 3.7 MB of image). */
export const MAX_SKETCH_B64 = 5_000_000
export const MAX_CHAT_TURNS = 40
export const MAX_CHAT_CHARS = 4000
export const MAX_SEGMENTS = BOARD_LIMITS.esp32.maxZones

export interface AiSegment {
  name: string
  leds: number
  pin: number | null
  paths: { side: 'front' | 'back'; points: { x: number; y: number }[] }[]
}

export interface AiCostume {
  name: string
  segments: AiSegment[]
}

export interface AiReply {
  reply: string
  costume: AiCostume | null
}

export interface ChatTurn {
  role: 'user' | 'assistant'
  text: string
}

export interface Sketch {
  media_type: 'image/jpeg' | 'image/png' | 'image/webp'
  data: string   // base64, no data: prefix
}

export interface TwinZone {
  id: string
  name: string
  leds: number
  placement: 'custom'
  pin?: number
  paths: StripPath[]
}

/** Claude's costume → Costume setup zones (ids a, b, c…). Bad parts are dropped, numbers clamped. */
export function aiCostumeToZones(c: AiCostume): TwinZone[] {
  const raw = c.segments.slice(0, MAX_SEGMENTS).map((s, i) => ({
    id: 'abcdefghijklmnop'[i],
    name: String(s.name ?? '').trim().slice(0, 40) || `Segment ${i + 1}`,
    leds: Math.max(1, Math.min(300, Math.round(Number(s.leds) || 1))),
    placement: 'custom' as const,
    paths: s.paths,
    ...(typeof s.pin === 'number' && isValidLedPin(s.pin) ? { pin: s.pin } : {}),
  }))
  const saved = parseCostume({ zones: raw, brightness: 25 })
  return (saved?.zones ?? [])
    .filter((z) => (z.paths?.length ?? 0) > 0)
    .map((z) => ({ id: z.id, name: z.name, leds: z.leds, placement: 'custom' as const, paths: z.paths!, ...(z.pin !== undefined ? { pin: z.pin } : {}) }))
}

/** What the model is told about LumaCue's twin. Stable text (cached), so no dates or per-request values. */
export const TWIN_SYSTEM = `You help people build the "digital twin" of an LED dance costume in LumaCue, a show-control app for LED suits driven by ESP32 boards.

The person uploads sketches or photos of their costume (cap, jacket, belt, pants, shoes, gloves, dress, anything) and chats with you. Your job: work out the LED strips ("segments") and where each one runs on the body, then return them as a costume.

## The twin's coordinate box
- One front view of a standing person in a box 100 wide × 200 tall. x goes right, y goes down. Coordinates are numbers with at most one decimal.
- The view is as the audience sees the dancer: the dancer's LEFT side is on the RIGHT of the picture (x > 50); the dancer's right side is x < 50.
- The figure: head circle centre (50, 21) radius 13 (top of head y ≈ 8, chin y ≈ 34). Shoulders y ≈ 41–46 at x ≈ 33 and 67. Torso from (33,41)–(67,41) down to (37,110)–(63,110); waist/belt line y ≈ 103–107. Arms: right arm (35,46) → elbow (22,78) → wrist (13,110); left arm (65,46) → (78,78) → (87,110). Hands/gloves around (13,113) and (87,113), radius ≈ 5. Legs: right leg (44,108) → knee (41,152) → ankle (39,192); left leg (56,108) → (59,152) → (61,192). Shoes y ≈ 190–198 around x 32–45 (right) and 55–68 (left). A cap brim sits around y ≈ 14–18, its crown y ≈ 8–15.
- Lines on the BACK of the costume use side "back" with the SAME front-view x (do not mirror them yourself).

## Segments and lines
- A segment is one LED strip on its own data pin (or one chain). Give each a short clear name in the person's words ("Hat", "Body left", "Belt", "Shoe right"…). At most ${MAX_SEGMENTS} segments.
- Each segment has 1–8 lines ("paths"); each line is 2–64 points in strip order. Strip order matters: start where the data wire enters, and the LEDs are spread evenly along the lines in the order drawn, which is the order on the strip.
- Trace what the sketch shows: e.g. a lapel edge, a cuff ring, a sole border, a seam track, a double row on a belt (two lines). A closed loop repeats its first point at the end.
- LED count: use what the person says. If unknown, estimate from the strip length at 60 LEDs/m for an adult (the box height of 200 ≈ 1.75 m, so 1 unit ≈ 0.875 cm, ≈ 0.53 LEDs per unit of length) and say it is an estimate. 1–300 per segment.
- pin: the ESP32 GPIO only if the person told you (safe pins: 4, 5, 13, 14, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33; 2 and 12 work but are boot pins). Otherwise null; never invent pins.

## Replies
- reply: short, friendly, plain language (the person may be a costume maker, not an engineer). Say what you built or what you need to know. Ask at most one or two questions at a time.
- costume: the full costume whenever you have a reasonable version (always all segments, not a diff), so the person sees it on the twin straight away; null only when you have nothing to show yet (e.g. no sketch and no description).
- When the person asks for a change, return the whole updated costume.
- If an image is not a costume, say so in reply and return costume null.`

/** The user's turns as text, the first one carrying the sketches. Assistant turns are their earlier replies. */
export function validChat(x: unknown): ChatTurn[] | null {
  if (!Array.isArray(x) || x.length === 0 || x.length > MAX_CHAT_TURNS) return null
  const turns: ChatTurn[] = []
  for (const t of x) {
    const r = t as { role?: unknown; text?: unknown }
    if ((r?.role !== 'user' && r?.role !== 'assistant') || typeof r.text !== 'string' || r.text.length > MAX_CHAT_CHARS * 4) return null
    turns.push({ role: r.role, text: r.text })
  }
  if (turns[0].role !== 'user' || turns[turns.length - 1].role !== 'user') return null
  return turns
}

export function validSketches(x: unknown): Sketch[] | null {
  if (x === undefined) return []
  if (!Array.isArray(x) || x.length > MAX_SKETCHES) return null
  const out: Sketch[] = []
  for (const s of x) {
    const r = s as { media_type?: unknown; data?: unknown }
    if ((r?.media_type !== 'image/jpeg' && r?.media_type !== 'image/png' && r?.media_type !== 'image/webp')
      || typeof r.data !== 'string' || r.data.length > MAX_SKETCH_B64 || !/^[A-Za-z0-9+/=]+$/.test(r.data)) return null
    out.push({ media_type: r.media_type, data: r.data })
  }
  return out
}

/**
 * For services without structured output (everything but Anthropic): the
 * exact JSON to answer with, added to TWIN_SYSTEM.
 */
export const TWIN_JSON_SHAPE = `

Answer with ONE JSON object and nothing else (no markdown, no text around it), exactly this shape:
{"reply": string, "costume": null | {"name": string, "segments": [{"name": string, "leds": number, "pin": number | null, "paths": [{"side": "front" | "back", "points": [{"x": number, "y": number}]}]}]}}`
