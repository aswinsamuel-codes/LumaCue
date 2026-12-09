/**
 * "Forgot access code?" — a one-time reset code that only someone at this
 * computer can read: the LumaCue server prints it in the terminal it runs in
 * (or the desktop app's log). The page never receives it; it sends back what
 * the person typed and the server says yes or no. After a yes, the page lets
 * that person choose a new code. Their shows, cues and dancers aren't touched.
 *
 * Server-side only. Kept in memory: restarting the server cancels a reset.
 */
import { createHash, randomInt, timingSafeEqual } from 'node:crypto'

export const RESET_TTL_MS = 10 * 60_000
export const RESET_MAX_TRIES = 5
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O, 1/I

interface Pending { hash: Buffer; expires: number; tries: number; name: string }

const sha = (s: string) => createHash('sha256').update(s).digest()
const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')

export class ResetCodes {
  private pending: Pending | null = null
  constructor(private readonly now: () => number = Date.now) {}

  /** Make a new reset code for `name` (replaces any earlier one). Returns it, for printing on the server only. */
  start(name: string): string {
    const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')
    this.pending = { hash: sha(code), expires: this.now() + RESET_TTL_MS, tries: 0, name }
    return `${code.slice(0, 4)}-${code.slice(4)}`
  }

  /** Check a typed code. Right → true, and the code is used up. Too many wrong tries or too late → cancelled. */
  check(typed: string, name: string): { ok: boolean; reason?: 'none' | 'expired' | 'wrong' | 'locked' } {
    const p = this.pending
    if (!p || p.name !== name) return { ok: false, reason: 'none' }
    if (this.now() > p.expires) { this.pending = null; return { ok: false, reason: 'expired' } }
    if (timingSafeEqual(sha(norm(typed)), p.hash)) { this.pending = null; return { ok: true } }
    p.tries += 1
    if (p.tries >= RESET_MAX_TRIES) { this.pending = null; return { ok: false, reason: 'locked' } }
    return { ok: false, reason: 'wrong' }
  }
}

/** The server's one store (survives hot reloads in development). */
const g = globalThis as unknown as { __lumacueReset?: ResetCodes }
export const resetCodes = g.__lumacueReset ??= new ResetCodes()

/** What the terminal shows. */
export function resetBanner(name: string, code: string): string {
  const line = '─'.repeat(52)
  return `\n┌${line}┐\n  LumaCue access code reset for "${name}"\n  Reset code:  ${code}\n  Type it on the LumaCue screen within 10 minutes.\n  Didn't ask for this? Ignore it; nothing changes.\n└${line}┘\n`
}
