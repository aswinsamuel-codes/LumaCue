/**
 * Custom animations: the user names an animation and writes its code, a short
 * piece of Arduino-style C that sets the colour of one LED. The same code runs
 * in the preview (translated to JavaScript here) and on the ESP32 costume
 * (written into costume.ino as a C function), so what the stage shows is what
 * the costume lights.
 *
 * The code may only use the inputs, outputs and helpers listed in ANIM_INPUTS /
 * ANIM_HELPERS and variables it declares itself, so it can't reach anything
 * else in the app, and every loop is capped so a mistake can't freeze it.
 */

import { STAGE_EXAMPLES } from '@/lib/show/stage-animations'
import { COSTUME_EXAMPLES, CYBER_EXAMPLES } from '@/lib/show/cyber-animations'
import { CALM_EXAMPLES, ENERGY_EXAMPLES } from '@/lib/show/mood-animations'

export interface CustomAnimation {
  id: string
  name: string
  code: string
}

export const MAX_ANIMATIONS = 64  // plus the 6 built-ins; the ESP32 indexes them with a byte
export const MAX_CODE_LENGTH = 4000
export const MAX_NAME_LENGTH = 40

/** What the code can read, with a line of help each. */
export const ANIM_INPUTS: { name: string; help: string }[] = [
  { name: 'i', help: 'this LED, counted from 0 along its segment' },
  { name: 'n', help: 'LEDs in this segment' },
  { name: 'seg', help: 'segment number, from 0 (the order in Costume Setup)' },
  { name: 't', help: 'milliseconds since the clip started' },
  { name: 'dur', help: 'clip length in milliseconds' },
  { name: 'x', help: 'LED position on the body, 0 (left) to 255 (right)' },
  { name: 'y', help: 'LED position on the body, 0 (head) to 255 (feet)' },
  { name: 'speed', help: "the clip's speed slider, 0–100" },
  { name: 'dancer', help: 'which dancer this costume is: 0 = Dancer 1, 1 = Dancer 2… (stage order, left to right)' },
  { name: 'dancers', help: 'how many dancers the show has' },
  { name: 'r1', help: 'colour 1 red (0–255); also g1, b1' },
  { name: 'r2', help: 'colour 2 red (0–255); also g2, b2' },
]
const INPUT_NAMES = ['i', 'n', 'seg', 't', 'dur', 'x', 'y', 'speed', 'r1', 'g1', 'b1', 'r2', 'g2', 'b2', 'dancer', 'dancers'] as const
const OUTPUT_NAMES = ['r', 'g', 'b'] as const

/** Helpers: name → [C function, JS function, help]. */
export const ANIM_HELPERS: Record<string, { c: string; js: string; help: string }> = {
  sin: { c: 'lc_sin', js: 'Math.sin', help: 'sin(radians)' },
  cos: { c: 'lc_cos', js: 'Math.cos', help: 'cos(radians)' },
  sqrt: { c: 'sqrtf', js: 'Math.sqrt', help: 'square root' },
  pow: { c: 'lc_pow', js: 'Math.pow', help: 'pow(a, b)' },
  floor: { c: 'floorf', js: 'Math.floor', help: 'round down' },
  ceil: { c: 'ceilf', js: 'Math.ceil', help: 'round up' },
  round: { c: 'roundf', js: '__round', help: 'nearest whole number' },
  abs: { c: 'fabsf', js: 'Math.abs', help: 'absolute value' },
  fmod: { c: 'fmodf', js: '__fmod', help: 'remainder: fmod(a, b)' },
  min: { c: 'lc_min', js: 'Math.min', help: 'min(a, b)' },
  max: { c: 'lc_max', js: 'Math.max', help: 'max(a, b)' },
  clamp: { c: 'lc_clamp', js: '__clamp', help: 'clamp(v, lo, hi)' },
  wave: { c: 'lc_wave', js: '__wave', help: 'smooth 0→1→0 wave; wave(0.5) = 1, repeats every 1' },
  noise: { c: 'lc_noise', js: '__noise', help: 'steady random 0–1 for two numbers: noise(i, t / 100)' },
  hueR: { c: 'lc_hueR', js: '__hueR', help: 'red of a rainbow colour, hue 0–1 (also hueG, hueB)' },
  hueG: { c: 'lc_hueG', js: '__hueG', help: '' },
  hueB: { c: 'lc_hueB', js: '__hueB', help: '' },
}
const CONSTANTS: Record<string, { c: string; js: string }> = {
  PI: { c: '3.14159265f', js: 'Math.PI' },
  true: { c: 'true', js: 'true' },
  false: { c: 'false', js: 'false' },
}
const TYPES = new Set(['float', 'double', 'int', 'long', 'bool', 'uint8_t', 'uint16_t', 'uint32_t', 'int8_t', 'int16_t', 'int32_t', 'unsigned'])
const INT_TYPES = new Set(['int', 'long', 'uint8_t', 'uint16_t', 'uint32_t', 'int8_t', 'int16_t', 'int32_t', 'unsigned'])
const KEYWORDS = new Set(['if', 'else', 'for', 'while', 'return', 'break', 'continue', 'const'])

/** The starter code a new animation opens with. */
export const STARTER_CODE = `// One LED at a time: set r, g, b (0-255).
// r, g, b start as the colour already there.
// Here: colour 1 breathes along the strip, like a wave.
float lap = 2000 - speed * 15;        // ms per wave
float k = wave(i / n - t / lap);      // 0..1
r = r1 * k;
g = g1 * k;
b = b1 * k;
`

/** Ready-made examples to start from (the Stage ones span several costumes). */
export const EXAMPLES: { name: string; code: string }[] = [
  { name: 'Breathing wave', code: STARTER_CODE },
  {
    name: 'Fire',
    code: `// Flickering flame: red-orange, brighter at the feet.
float f = noise(i, t / 60) * 0.6 + (y / 255) * 0.4;
r = 255 * f;
g = 90 * f * f;
b = 0;
`,
  },
  {
    name: 'Fire wave (layers)',
    code: `// Glowing fire in layers: a wave of heat rolls from the core out to the edge.
// On the Karunya logo, Fire 1 (outer) … Fire 4 (core) are segments 0–3;
// aim the clip at those four. The speed slider sets how fast the wave rolls.
float layer = 3 - fmod(seg, 4);   // 0 = outer edge … 3 = core
float ph = t / (1500.0 - speed * 12) * 6.283 + layer * 1.3;
float w = 0.5 + 0.5 * sin(ph);
float f = w * (0.65 + 0.35 * noise(i, t / 45));
r = 255 * f;
g = (35 + layer * 50) * f * f;
b = 0;
if (layer >= 3) b = 40 * f * f;
`,
  },
  {
    name: 'Two-colour split',
    code: `// Left half colour 1, right half colour 2; the split swings side to side.
float edge = 128 + 100 * sin(t / 400.0);
if (x < edge) { r = r1; g = g1; b = b1; }
else { r = r2; g = g2; b = b2; }
`,
  },
  {
    name: 'Heartbeat',
    code: `// Two quick beats, then rest (one cycle per second).
float p = fmod(t, 1000) / 1000;
float k = 0;
if (p < 0.1) k = wave(p * 5);
else if (p > 0.2 && p < 0.3) k = wave((p - 0.2) * 5) * 0.7;
r = r1 * k; g = g1 * k; b = b1 * k;
`,
  },
  {
    name: 'Rainbow by segment',
    code: `// Every segment its own colour, all turning slowly.
float h = seg / 8.0 + t / 4000.0;
r = hueR(h); g = hueG(h); b = hueB(h);
`,
  },
  ...COSTUME_EXAMPLES,
  ...STAGE_EXAMPLES,
  ...CYBER_EXAMPLES,
  ...ENERGY_EXAMPLES,
  ...CALM_EXAMPLES,
]

export type LibraryKind = 'costume' | 'stage' | 'cyber' | 'energy' | 'calm'
export const LIBRARY_KINDS: { id: LibraryKind; label: string; short: string; help: string }[] = [
  { id: 'cyber', label: '⚡ Cyberpunk & split', short: '⚡ Cyber', help: 'Neon, glitch and scan looks; light that splits apart across the dancers and merges back into one' },
  { id: 'energy', label: '🔥 Energetic', short: '🔥 Hype', help: 'For drops, choruses and fast beats: strobes, thumps, fireworks, shockwaves' },
  { id: 'calm', label: '🌙 Calm', short: '🌙 Calm', help: 'For intros, slow songs and quiet moments: slow breathing, ocean, candlelight, stars' },
  { id: 'stage', label: '👯 Across all dancers', short: '👯 Line', help: 'One effect spread over the whole line: passes, waves, call and response' },
  { id: 'costume', label: '👕 One costume', short: '👕 Solo', help: 'Each dancer plays it on their own suit' },
]

/** The library name without its group prefix (Cyber:, Stage:, Energy:, Calm:). */
export const shortAnimName = (name: string) => name.replace(/^(Cyber|Stage|Energy|Calm): /, '')

/**
 * An animation that plays across the whole line: its code uses the dancer number, so each
 * dancer lights their own part of it. It belongs on the All costumes track: on one dancer's
 * track only that dancer would play their part and the rest of the line would stay dark.
 */
export const isLineWide = (code: string) => /\bdancers?\b/.test(code.replace(/\/\/[^\n]*/g, ''))

/** Every ready-made animation, for the Animations library. */
export const LIBRARY: { name: string; code: string; kind: LibraryKind }[] = EXAMPLES.map((e) => ({
  ...e,
  kind: e.name.startsWith('Cyber:') ? 'cyber' : e.name.startsWith('Stage:') ? 'stage' : e.name.startsWith('Energy:') ? 'energy' : e.name.startsWith('Calm:') ? 'calm' : 'costume',
}))

/**
 * Built-in effects the ESP32 plays LED by LED with the animation engine, so they
 * look like the preview (the Nano still plays them as steps of solid colour).
 * Same maths as evalEffect in render.ts.
 */
export type BuiltinEffect = 'fade' | 'wipe' | 'rainbow' | 'pulse' | 'strobe' | 'twinkle'
export const BUILTIN_ANIMS: Record<BuiltinEffect, CustomAnimation> = {
  fade: {
    id: '__fade', name: 'Fade (built in)',
    code: `float u = min(1, t / max(1, dur));
r = r1 + (r2 - r1) * u; g = g1 + (g2 - g1) * u; b = b1 + (b2 - b1) * u;
`,
  },
  wipe: {
    id: '__wipe', name: 'Wipe (built in)',
    code: `if ((i + 0.5) / n <= min(1, t / max(1, dur))) { r = r1; g = g1; b = b1; }
`,
  },
  rainbow: {
    id: '__rainbow', name: 'Rainbow (built in)',
    code: `float hz = 0.25 * pow(2, speed / 100 * 5);
float h = fmod(i / n + t / 1000 * hz / 4, 1);
r = hueR(h); g = hueG(h); b = hueB(h);
`,
  },
  pulse: {
    id: '__pulse', name: 'Pulse (built in)',
    code: `float hz = 0.25 * pow(2, speed / 100 * 5);
float k = wave(t / 1000 * hz / 2);
r = r1 * k; g = g1 * k; b = b1 * k;
`,
  },
  strobe: {
    id: '__strobe', name: 'Strobe (built in)',
    code: `float hz = 0.25 * pow(2, speed / 100 * 5);
if (fmod(t / 1000 * hz * 2, 1) < 0.25) { r = r1; g = g1; b = b1; }
`,
  },
  twinkle: {
    id: '__twinkle', name: 'Twinkle (built in)',
    code: `float hz = 0.25 * pow(2, speed / 100 * 5);
float v = noise(i, floor(t / 1000 * hz * 4));
float k = 0;
if (v > 0.7) k = (v - 0.7) / 0.3;
r = r + (r1 * k - r) * k; g = g + (g1 * k - g) * k; b = b + (b1 * k - b) * k;
`,
  },
}
export const BUILTIN_LIST = Object.values(BUILTIN_ANIMS)

/** The animations a show's cues index into: the show's own, then the built-ins. */
export function animTable(own: CustomAnimation[] | undefined): CustomAnimation[] {
  return [...(own ?? []), ...BUILTIN_LIST]
}

type Tok = { k: 'id' | 'num' | 'op'; v: string; line: number }

export interface AnimProblem { line: number; message: string }

const OPS = ['<<=', '>>=', '++', '--', '+=', '-=', '*=', '/=', '%=', '==', '!=', '<=', '>=', '&&', '||', '<<', '>>', '&=', '|=', '^=',
  '+', '-', '*', '/', '%', '=', '<', '>', '!', '&', '|', '^', '~', '?', ':', ',', ';', '(', ')', '{', '}']

function tokenize(code: string): { toks: Tok[]; problems: AnimProblem[] } {
  const toks: Tok[] = []
  const problems: AnimProblem[] = []
  let line = 1
  let p = 0
  while (p < code.length) {
    const ch = code[p]
    if (ch === '\n') { line++; p++; continue }
    if (/\s/.test(ch)) { p++; continue }
    if (code.startsWith('//', p)) { while (p < code.length && code[p] !== '\n') p++; continue }
    if (code.startsWith('/*', p)) {
      const end = code.indexOf('*/', p + 2)
      const stop = end < 0 ? code.length : end + 2
      for (let q = p; q < stop; q++) if (code[q] === '\n') line++
      p = stop
      continue
    }
    const num = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?[fF]?/.exec(code.slice(p))
    if (num && /[\d.]/.test(ch)) {
      if (/^0[xX]/.test(code.slice(p))) {
        const hex = /^0[xX][0-9a-fA-F]+/.exec(code.slice(p))!
        toks.push({ k: 'num', v: String(parseInt(hex[0], 16)), line })
        p += hex[0].length
        continue
      }
      toks.push({ k: 'num', v: num[0].replace(/[fF]$/, ''), line })
      p += num[0].length
      continue
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(code.slice(p))
    if (id) { toks.push({ k: 'id', v: id[0], line }); p += id[0].length; continue }
    const op = OPS.find((o) => code.startsWith(o, p))
    if (op) { toks.push({ k: 'op', v: op, line }); p += op.length; continue }
    problems.push({ line, message: `"${ch}" can't be used here (no strings, arrays or #include in animation code)` })
    p++
  }
  return { toks, problems }
}

export interface CheckedAnimation {
  problems: AnimProblem[]
  /** JavaScript body, set when there are no problems. */
  js?: string
  /** C body, set when there are no problems. */
  c?: string
}

/** Most loop steps one LED may take in the preview before it is stopped. */
export const LOOP_LIMIT = 10000

/**
 * Checks animation code and translates it to JavaScript and C. Only known
 * names are allowed, so the JavaScript can't touch the page.
 */
export function checkAnimation(code: string): CheckedAnimation {
  if (code.length > MAX_CODE_LENGTH) return { problems: [{ line: 1, message: `Code is longer than ${MAX_CODE_LENGTH} characters` }] }
  const { toks, problems } = tokenize(code)
  if (problems.length) return { problems }

  const declared = new Set<string>()
  const allowed = (v: string) => (INPUT_NAMES as readonly string[]).includes(v) || (OUTPUT_NAMES as readonly string[]).includes(v) || v in ANIM_HELPERS || v in CONSTANTS || declared.has(v)
  for (let k = 0; k < toks.length; k++) {
    const v = toks[k].v
    if (toks[k].k !== 'op') {
      if (TYPES.has(v) && toks[k - 1]?.v === '(' && toks[k + 1]?.v === ')') problems.push({ line: toks[k].line, message: `Casts like (${v}) aren't supported; use floor(…) for a whole number` })
      continue
    }
    if (v === '%' || v === '%=') problems.push({ line: toks[k].line, message: 'Use fmod(a, b) instead of % (the inputs are decimal numbers)' })
    if (['&', '|', '^', '~', '<<', '>>', '&=', '|=', '^=', '<<=', '>>='].includes(v)) problems.push({ line: toks[k].line, message: `"${v}" (bit operations) isn't supported in animation code` })
  }
  if (problems.length) return { problems }
  let depth = 0
  // Variables are declared once (C would refuse a second declaration in the same body; keep it simple: once anywhere).
  for (let k = 0; k < toks.length; k++) {
    const tk = toks[k]
    if (tk.k === 'op') {
      if (tk.v === '(' || tk.v === '{') depth++
      if (tk.v === ')' || tk.v === '}') depth--
      if (depth < 0) { problems.push({ line: tk.line, message: `Unmatched "${tk.v}"` }); depth = 0 }
      continue
    }
    if (tk.k !== 'id') continue
    if (TYPES.has(tk.v) || tk.v === 'const') {
      // A declaration: type name [= …] [, name [= …]] ;
      let q = k + 1
      while (q < toks.length && (TYPES.has(toks[q].v) || toks[q].v === 'const')) q++
      const name = toks[q]
      if (!name || name.k !== 'id' || TYPES.has(name.v) || KEYWORDS.has(name.v)) { problems.push({ line: tk.line, message: `Expected a variable name after "${tk.v}"` }); continue }
      if ((INPUT_NAMES as readonly string[]).includes(name.v) || (OUTPUT_NAMES as readonly string[]).includes(name.v) || name.v in ANIM_HELPERS || name.v in CONSTANTS) {
        problems.push({ line: name.line, message: `"${name.v}" is already a built-in name; pick another variable name` })
        continue
      }
      if (name.v.startsWith('__') || name.v.startsWith('lc_')) { problems.push({ line: name.line, message: `Variable names can't start with "${name.v.slice(0, 3)}"` }); continue }
      declared.add(name.v)
      // Further names in the same declaration: after a comma at the same depth.
      let d = 0
      for (let s = q + 1; s < toks.length && !(d === 0 && toks[s].v === ';'); s++) {
        if (toks[s].v === '(' ) d++
        if (toks[s].v === ')') d--
        if (d === 0 && toks[s].v === ',' && toks[s + 1]?.k === 'id') declared.add(toks[s + 1].v)
      }
      k = q
      continue
    }
    if (KEYWORDS.has(tk.v)) continue
    if (!allowed(tk.v)) {
      problems.push({ line: tk.line, message: `Unknown name "${tk.v}"${tk.v === 'do' ? ' (use while or for instead of do)' : ' (declare it first, e.g. float ' + tk.v + ' = 0;)'}` })
    } else if (tk.v in ANIM_HELPERS && toks[k + 1]?.v !== '(') {
      problems.push({ line: tk.line, message: `"${tk.v}" is a helper; call it like ${tk.v}(…)` })
    }
  }
  if (depth !== 0) problems.push({ line: toks[toks.length - 1]?.line ?? 1, message: 'Brackets ( ) or { } are not balanced' })
  if (!toks.some((tk) => (OUTPUT_NAMES as readonly string[]).includes(tk.v))) problems.push({ line: 1, message: 'The code never sets r, g or b, so it would not change any LED' })
  if (problems.length) return { problems }

  const js = toJs(toks)
  try {
    // Syntax check only; it isn't run here.
    new Function(...JS_PARAMS, js)
  } catch (e) {
    return { problems: [{ line: 1, message: `The code doesn't read as valid C: ${(e as Error).message}` }] }
  }
  return { problems: [], js, c: toC(toks, code) }
}

const JS_PARAMS = ['i', 'n', 'seg', 't', 'dur', 'x', 'y', 'speed', 'r1', 'g1', 'b1', 'r2', 'g2', 'b2', 'dancer', 'dancers', '__in', '__h']

/** Index of the bracket that closes the one at `open`. */
function closing(toks: Tok[], open: number) {
  let d = 0
  for (let k = open; k < toks.length; k++) {
    if (toks[k].v === '(' || toks[k].v === '{') d++
    if (toks[k].v === ')' || toks[k].v === '}') { d--; if (d === 0) return k }
  }
  return toks.length - 1
}

function toJs(toks: Tok[]): string {
  // Text to add before / after a token, by token index.
  const before = new Map<number, string>()
  const after = new Map<number, string>()
  const add = (m: Map<number, string>, k: number, text: string) => m.set(k, `${m.get(k) ?? ''} ${text}`)
  for (let k = 0; k < toks.length; k++) {
    const tk = toks[k]
    // Loop guards: a runaway loop throws instead of freezing the page.
    if (tk.v === 'while' && toks[k + 1]?.v === '(') {
      add(after, k + 1, '__g() && (')
      add(before, closing(toks, k + 1), ')')
    }
    if (tk.v === 'for' && toks[k + 1]?.v === '(') {
      const end = closing(toks, k + 1)
      const semis: number[] = []
      let d = 0
      for (let q = k + 2; q < end; q++) {
        if (toks[q].v === '(') d++
        if (toks[q].v === ')') d--
        if (d === 0 && toks[q].v === ';') semis.push(q)
      }
      if (semis.length === 2) {
        if (semis[1] === semis[0] + 1) add(after, semis[0], '__g()')
        else { add(after, semis[0], '__g() && ('); add(before, semis[1], ')') }
      }
    }
    // Whole-number declarations truncate like C: int a = 7 / 2.0 gives 3.
    if (INT_TYPES.has(tk.v) && !TYPES.has(toks[k - 1]?.v ?? '')) {
      let d = 0, open = false
      for (let s = k + 1; s < toks.length; s++) {
        const v = toks[s].v
        if (v === '(') d++
        if (v === ')') { if (d === 0) break; d-- }
        if (d === 0 && v === '=' && !open) { add(after, s, 'Math.trunc('); open = true }
        if (d === 0 && (v === ',' || v === ';')) {
          if (open) { add(before, s, ')'); open = false }
          if (v === ';') break
        }
      }
    }
  }
  const out: string[] = []
  for (let k = 0; k < toks.length; k++) {
    const tk = toks[k]
    if (before.has(k)) out.push(before.get(k)!)
    if (TYPES.has(tk.v) || tk.v === 'const') {
      // Type words become one "let" (casts like (float) were checked away earlier).
      if (!TYPES.has(toks[k - 1]?.v ?? '') && toks[k - 1]?.v !== 'const') out.push('let')
    } else if (tk.k === 'id' && tk.v in ANIM_HELPERS) out.push(ANIM_HELPERS[tk.v].js)
    else if (tk.k === 'id' && tk.v in CONSTANTS) out.push(CONSTANTS[tk.v].js)
    else out.push(tk.v)
    if (after.has(k)) out.push(after.get(k)!)
  }
  const helpers = 'const {__round,__fmod,__clamp,__wave,__noise,__hueR,__hueG,__hueB} = __h; let __n = 0; const __g = () => { if (++__n > ' + LOOP_LIMIT + ') throw new Error("loop ran too long"); return true };'
  return `"use strict"; ${helpers} let r = __in[0], g = __in[1], b = __in[2]; ${out.join(' ')}\n; __in[0] = r; __in[1] = g; __in[2] = b;`
}

/** Inputs that are constants of the costume firmware rather than function arguments. */
const C_INPUTS: Record<string, string> = { dancer: '((float)(DANCER_ID - 1))', dancers: '((float)NUM_DANCERS)' }

function toC(toks: Tok[], code: string): string {
  void toks
  // The user's code goes in as written (it is C), with helper names swapped for the firmware's.
  const lines = code.replace(/\r/g, '').split('\n')
  return lines.map((l) => {
    // Keep comments, swap names outside them.
    const cut = l.indexOf('//')
    const head = cut >= 0 ? l.slice(0, cut) : l
    const tail = cut >= 0 ? l.slice(cut) : ''
    return head.replace(/\b[A-Za-z_][A-Za-z0-9_]*\b/g, (w) => (w in ANIM_HELPERS ? ANIM_HELPERS[w].c : w in C_INPUTS ? C_INPUTS[w] : w === 'PI' ? CONSTANTS.PI.c : w)) + tail
  }).join('\n')
}

// ---- Preview: the same helpers as the firmware ----

/** Deterministic 0–1 from two numbers (same integer hash as lc_noise in the firmware). */
export function noise01(a: number, b: number) {
  let h = (Math.floor(a) * 374761393 + Math.floor(b) * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function hue(h: number, ch: 0 | 1 | 2) {
  const hh = ((h % 1) + 1) % 1
  const i = Math.floor(hh * 6), f = hh * 6 - i
  const q = 1 - f
  const rgb = [[1, f, 0], [q, 1, 0], [0, 1, f], [0, q, 1], [f, 0, 1], [1, 0, q]][i % 6]
  return rgb[ch] * 255
}
const HELPERS = {
  __round: (v: number) => (v < 0 ? -Math.round(-v) : Math.round(v)),
  __fmod: (a: number, b: number) => (b === 0 ? NaN : a % b),
  __clamp: (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v)),
  __wave: (p: number) => 0.5 - 0.5 * Math.cos(2 * Math.PI * p),
  __noise: noise01,
  __hueR: (h: number) => hue(h, 0),
  __hueG: (h: number) => hue(h, 1),
  __hueB: (h: number) => hue(h, 2),
}

/** Per-LED inputs, in the order the compiled function takes them. */
export interface AnimInput { i: number; n: number; seg: number; t: number; dur: number; x: number; y: number; speed: number; c1: [number, number, number]; c2: [number, number, number]; dancer?: number; dancers?: number }

export type AnimFn = (inp: AnimInput, rgb: Float32Array | number[]) => void

const fnCache = new Map<string, AnimFn | null>()

/**
 * The animation as a preview function, or null if its code has problems.
 * `rgb` holds the colour already there and gets the new one (0–255, clamped).
 * If the code fails while running (e.g. a loop that never ends) the LED is left as it was.
 */
export function compileAnimation(code: string): AnimFn | null {
  if (fnCache.has(code)) return fnCache.get(code)!
  const checked = checkAnimation(code)
  let fn: AnimFn | null = null
  if (checked.js) {
    const raw = new Function(...JS_PARAMS, checked.js) as (...a: unknown[]) => void
    const tmp = [0, 0, 0]
    fn = (p, rgb) => {
      tmp[0] = rgb[0]; tmp[1] = rgb[1]; tmp[2] = rgb[2]
      try {
        raw(p.i, p.n, p.seg, p.t, p.dur, p.x, p.y, p.speed, p.c1[0], p.c1[1], p.c1[2], p.c2[0], p.c2[1], p.c2[2], p.dancer ?? 0, p.dancers ?? 1, tmp, HELPERS)
      } catch {
        return
      }
      for (let k = 0; k < 3; k++) {
        const v = Number(tmp[k])
        rgb[k] = Number.isFinite(v) ? Math.max(0, Math.min(255, Math.trunc(v))) : 0
      }
    }
  }
  if (fnCache.size > 200) fnCache.clear()
  fnCache.set(code, fn)
  return fn
}

/** Animations read from a show file or storage: only well-formed ones are kept. */
export function parseAnimations(x: unknown): CustomAnimation[] {
  if (!Array.isArray(x)) return []
  const out: CustomAnimation[] = []
  const ids = new Set<string>()
  for (const raw of x.slice(0, MAX_ANIMATIONS)) {
    const r = (raw ?? {}) as Record<string, unknown>
    if (typeof r.id !== 'string' || !r.id || ids.has(r.id) || typeof r.code !== 'string' || r.code.length > MAX_CODE_LENGTH) continue
    const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, MAX_NAME_LENGTH) : 'Animation'
    ids.add(r.id)
    out.push({ id: r.id, name, code: r.code })
  }
  return out
}

/**
 * True when the code lights every LED of a segment the same colour: it doesn't use the
 * LED's place (i, x, y) and never reads the colour already there (r, g, b only appear as
 * `r = …`). The ESP32 then works it out once per segment instead of once per LED.
 */
export function isUniformAnim(code: string): boolean {
  const { toks, problems } = tokenize(code)
  if (problems.length) return false
  return toks.every((tk, k) => {
    if (tk.k !== 'id') return true
    if (tk.v === 'i' || tk.v === 'x' || tk.v === 'y') return false
    if ((OUTPUT_NAMES as readonly string[]).includes(tk.v)) return toks[k + 1]?.v === '='
    return true
  })
}

/** C identifier for an animation in the firmware. */
const cName = (k: number) => `anim_${k}`

/**
 * The firmware's ANIMS block: one C function per animation used, the helpers,
 * and runAnim(). Animations whose code has problems become an empty function
 * (their clips leave the LEDs as they are) — the app refuses to download in that case anyway.
 */
export function animsBlock(indent: string, anims: CustomAnimation[]): string {
  const I = indent
  const fns = anims.map((a, k) => {
    const checked = checkAnimation(a.code)
    const body = (checked.c ?? '// (code has problems: left out)').split('\n').map((l) => `${I}  ${l}`.trimEnd()).join('\n')
    return [
      `${I}// "${a.name.replace(/[^\x20-\x7e]/g, '?').replace(/\*\//g, '* /')}"`,
      `${I}void ${cName(k)}(float i, float n, float seg, float t, float dur, float x, float y, float speed,`,
      `${I}             float r1, float g1, float b1, float r2, float g2, float b2, float& r, float& g, float& b) {`,
      body,
      `${I}}`,
    ].join('\n')
  })
  const cases = anims.map((_, k) => `${I}    case ${k}: ${cName(k)}(i, n, seg, t, dur, x, y, speed, r1, g1, b1, r2, g2, b2, r, g, b); break;`)
  const uniform = anims.flatMap((a, k) => (checkAnimation(a.code).c && isUniformAnim(a.code) ? [k] : []))
  return [
    `${I}// ANIMS begin`,
    `${I}// Custom animations written in LumaCue. Helpers they can use:`,
    `${I}inline float lc_min(float a, float b) { return a < b ? a : b; }`,
    `${I}inline float lc_max(float a, float b) { return a > b ? a : b; }`,
    `${I}inline float lc_clamp(float v, float lo, float hi) { return v < lo ? lo : v > hi ? hi : v; }`,
    `${I}// sin / cos / wave from a 1024-step table (linear in between: within 0.000005 of sinf),`,
    `${I}// many times faster than sinf on the ESP32.`,
    `${I}float LC_SIN[1026];`,
    `${I}struct LcSinInit { LcSinInit() { for (int k = 0; k < 1026; k++) LC_SIN[k] = sinf(k * (6.28318531f / 1024)); } } lcSinInit;`,
    `${I}inline float lc_sint(float turns) {  // sin of a whole turn = 1`,
    `${I}  if (!(fabsf(turns) < 1.0e6f)) return sinf(turns * 6.28318531f);  // NaN, huge: the slow way`,
    `${I}  float p = (turns - floorf(turns)) * 1024;`,
    `${I}  int k = (int)p;`,
    `${I}  if (k > 1023) k = 1023;`,
    `${I}  if (k < 0) k = 0;`,
    `${I}  return LC_SIN[k] + (LC_SIN[k + 1] - LC_SIN[k]) * (p - k);`,
    `${I}}`,
    `${I}inline float lc_sin(float a) { return lc_sint(a * 0.159154943f); }`,
    `${I}inline float lc_cos(float a) { return lc_sint(a * 0.159154943f + 0.25f); }`,
    `${I}inline float lc_wave(float p) { return 0.5f - 0.5f * lc_sint(p + 0.25f); }`,
    `${I}// pow: the same few pow(…) calls repeat for every LED (e.g. from the speed), so keep the last 4`,
    `${I}// (one memory per core: both cores draw LEDs).`,
    `${I}inline float lc_pow(float a, float b) {`,
    `${I}  static float A[2][4], B[2][4], R[2][4];`,
    `${I}  static uint8_t used[2] = { 0, 0 }, next[2] = { 0, 0 };`,
    `${I}  uint8_t c = xPortGetCoreID() & 1;`,
    `${I}  for (uint8_t k = 0; k < used[c]; k++) if (A[c][k] == a && B[c][k] == b) return R[c][k];`,
    `${I}  float r = powf(a, b);`,
    `${I}  A[c][next[c]] = a; B[c][next[c]] = b; R[c][next[c]] = r;`,
    `${I}  next[c] = (next[c] + 1) & 3;`,
    `${I}  if (used[c] < 4) used[c]++;`,
    `${I}  return r;`,
    `${I}}`,
    `${I}inline float lc_noise(float a, float b) {`,
    `${I}  int32_t h = (int32_t)((uint32_t)(int32_t)floorf(a) * 374761393u + (uint32_t)(int32_t)floorf(b) * 668265263u);`,
    `${I}  h = (int32_t)((uint32_t)(h ^ (int32_t)((uint32_t)h >> 13)) * 1274126177u);`,
    `${I}  return (float)((uint32_t)(h ^ (int32_t)((uint32_t)h >> 16))) / 4294967296.0f;`,
    `${I}}`,
    `${I}inline float lc_hue(float h, uint8_t ch) {`,
    `${I}  h = h - floorf(h);`,
    `${I}  int s = (int)(h * 6); float f = h * 6 - s, q = 1 - f;`,
    `${I}  const float T[6][3] = { {1, f, 0}, {q, 1, 0}, {0, 1, f}, {0, q, 1}, {f, 0, 1}, {1, 0, q} };`,
    `${I}  return T[s % 6][ch] * 255;`,
    `${I}}`,
    `${I}inline float lc_hueR(float h) { return lc_hue(h, 0); }`,
    `${I}inline float lc_hueG(float h) { return lc_hue(h, 1); }`,
    `${I}inline float lc_hueB(float h) { return lc_hue(h, 2); }`,
    ...fns,
    `${I}const uint8_t NUM_ANIMS = ${anims.length};`,
    `${I}void runAnim(uint8_t which, float i, float n, float seg, float t, float dur, float x, float y, float speed,`,
    `${I}             float r1, float g1, float b1, float r2, float g2, float b2, float& r, float& g, float& b) {`,
    `${I}  switch (which) {`,
    ...cases,
    `${I}    default: break;`,
    `${I}  }`,
    `${I}}`,
    `${I}// Animations that light a whole segment one colour: worked out once per segment.`,
    `${I}bool animUniform(uint8_t which) {`,
    `${I}  switch (which) {`,
    ...uniform.map((k) => `${I}    case ${k}: return true;`),
    `${I}    default: return false;`,
    `${I}  }`,
    `${I}}`,
    `${I}// ANIMS end`,
  ].join('\n')
}
