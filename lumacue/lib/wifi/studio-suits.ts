/**
 * Suits flashed with LED Dance Studio's firmware (LED_Dance_Suit.ino), driven from Show Mode.
 *
 * Those suits carry the show themselves (built in, or sent from the Studio) and their own
 * dancer number. They talk HTTP on port 80, not LumaCue's UDP protocol:
 *   GET /state          → { dancer (0-based), playing, pos, len, sig, clips, src, ... }
 *   GET /set?play=MS    → play the show from MS
 *   GET /sync?ms=MS     → the show should be at MS now (snaps over 150 ms, eases in below)
 *   GET /set?stop=1     → stop, dark
 * Timing, as in the Studio: the request reaches the suit about 70 % of the way through
 * its round trip, so each one carries the show time + 0.7 × that suit's measured round trip;
 * while running, every suit gets /sync every 500 ms.
 *
 * Server side (Node), owned by the Wi-Fi base (lib/wifi/wifi-base.ts).
 */
import type { CostumeInfo } from '@/lib/wifi/protocol'

export type FetchJson = (url: string, timeoutMs: number) => Promise<unknown>

export interface StudioSuitsOptions {
  /** Addresses to look for suits on; default: every host on this computer's networks. */
  hosts: () => string[]
  fetchJson?: FetchJson
  now?: () => number
  scanMs?: number        // look for new suits this often while stopped
  pollMs?: number        // ask known suits for /state this often while stopped
  syncMs?: number        // re-sync running suits this often
  wait?: (ms: number) => Promise<void>
  offlineMs?: number
  say?: (line: string) => void
}

export interface SuitState {
  dancer: number        // 0-based, as the suit reports it
  playing: boolean
  pos: number
  len?: number
  sig?: string
  clips?: number
  src?: string
}

interface Suit {
  ip: string
  state: SuitState
  lastSeen: number
  rttMs: number | null
  offlineSaid: boolean
}

/** A /state answer from LED Dance Studio's suit firmware (it has a signature and a dancer number). */
export function parseSuitState(v: unknown): SuitState | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (typeof o.sig !== 'string' || typeof o.dancer !== 'number' || !Number.isInteger(o.dancer) || o.dancer < 0 || o.dancer > 254) return null
  return {
    dancer: o.dancer,
    playing: o.playing === true,
    pos: typeof o.pos === 'number' ? o.pos : 0,
    len: typeof o.len === 'number' ? o.len : undefined,
    sig: o.sig,
    clips: typeof o.clips === 'number' ? o.clips : undefined,
    src: typeof o.src === 'string' ? o.src : undefined,
  }
}

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/

/** Plain fetch with a timeout; only to IPv4 addresses on this computer's networks. */
export const defaultFetchJson: FetchJson = async (url, timeoutMs) => {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return await r.json()
  } finally {
    clearTimeout(t)
  }
}

const SCAN_TIMEOUT_MS = 1500
const CMD_TIMEOUT_MS = 1500
const SCAN_PARALLEL = 48
const DEFAULT_RTT_MS = 60
const ARM_BLINKS = 3
const ARM_BLINK_MS = 200
const ARM_COLOUR = 'a06400'   // amber, as costume.ino blinks on ARM (160, 100, 0)

export class StudioSuits {
  private readonly suits = new Map<string, Suit>()   // by IP
  private lastScan = -Infinity
  private lastPoll = -Infinity
  private lastSync = -Infinity
  private scanning = false
  private polling = false
  private syncing = false
  private blinkGen = 0                                // START / stop end a running ARM blink
  private readonly o: Required<Omit<StudioSuitsOptions, 'say'>> & { say: (line: string) => void }

  constructor(opts: StudioSuitsOptions) {
    this.o = {
      hosts: opts.hosts,
      fetchJson: opts.fetchJson ?? defaultFetchJson,
      now: opts.now ?? (() => performance.now()),
      scanMs: opts.scanMs ?? 15000,
      pollMs: opts.pollMs ?? 2000,
      syncMs: opts.syncMs ?? 500,
      offlineMs: opts.offlineMs ?? 6000,
      wait: opts.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
      say: opts.say ?? (() => {}),
    }
  }

  private now() { return Math.floor(this.o.now()) }

  private url(ip: string, path: string) {
    if (!IPV4.test(ip)) throw new Error(`not an IPv4 address: ${ip}`)
    return `http://${ip}${path}`
  }

  /** Ask one address; records it if a Studio suit answers. Returns its state or null. */
  async probe(ip: string, timeoutMs = SCAN_TIMEOUT_MS): Promise<SuitState | null> {
    let st: SuitState | null = null
    try { st = parseSuitState(await this.o.fetchJson(this.url(ip, '/state'), timeoutMs)) } catch { st = null }
    if (st) this.seen(ip, st)
    return st
  }

  private seen(ip: string, state: SuitState) {
    const prev = this.suits.get(ip)
    const now = this.now()
    // One suit per dancer number: an older address with the same number is the same suit, moved.
    for (const [k, s] of this.suits) if (k !== ip && s.state.dancer === state.dancer) this.suits.delete(k)
    this.suits.set(ip, { ip, state, lastSeen: now, rttMs: prev?.rttMs ?? null, offlineSaid: false })
    if (!prev || prev.offlineSaid) this.o.say(`LED Dance Studio suit ${state.dancer + 1} online ip=${ip}${state.clips != null ? ` show=${state.clips} clips` : ''}${state.sig ? ` sig=${state.sig}` : ''}`)
  }

  /** Looks for suits on every address (a few seconds; skipped if one is already running). */
  async scan() {
    if (this.scanning) return
    this.scanning = true
    this.lastScan = this.now()
    try {
      const ips = this.o.hosts().filter((ip) => !this.suits.has(ip))
      let next = 0
      const worker = async () => { while (next < ips.length) await this.probe(ips[next++]) }
      await Promise.all(Array.from({ length: Math.min(SCAN_PARALLEL, ips.length) }, worker))
    } finally {
      this.scanning = false
    }
  }

  private async poll() {
    if (this.polling) return
    this.polling = true
    this.lastPoll = this.now()
    try { await Promise.all([...this.suits.keys()].map((ip) => this.probe(ip))) } finally { this.polling = false }
  }

  private online() { return [...this.suits.values()].filter((s) => this.now() - s.lastSeen < this.o.offlineMs) }

  count() { return this.online().length }

  /** Sends one timed request to every suit, with its own Wi-Fi delay added to the show time. */
  private async timed(path: (ms: number) => string, showMs: () => number) {
    await Promise.all(this.online().map(async (s) => {
      const t0 = this.o.now()
      const ms = Math.max(0, Math.round(showMs() + 0.7 * (s.rttMs ?? DEFAULT_RTT_MS)))
      try {
        const r = await this.o.fetchJson(this.url(s.ip, path(ms)), CMD_TIMEOUT_MS)
        const rtt = this.o.now() - t0
        if (s.rttMs == null) s.rttMs = rtt
        else if (rtt < s.rttMs * 3) s.rttMs = s.rttMs * 0.7 + rtt * 0.3   // ignore one-off slow answers
        s.lastSeen = this.now()
        if (r && typeof r === 'object' && typeof (r as { pos?: unknown }).pos === 'number') {
          s.state = { ...s.state, pos: (r as { pos: number }).pos, playing: (r as { playing?: unknown }).playing !== false }
        }
      } catch { /* one late answer is fine: the next sync catches it up */ }
    }))
  }

  /** START (or start from a point): every suit plays from showMs. */
  async play(showMs: () => number) {
    this.blinkGen++
    if (!this.online().length) await this.poll()
    await this.timed((ms) => `/set?play=${ms}`, showMs)
    const n = this.online().length
    if (n) this.o.say(`START sent to ${n} LED Dance Studio suit${n === 1 ? '' : 's'}`)
  }

  /**
   * ARM: the suit firmware has no armed state, so show it like LumaCue's costumes do:
   * the whole suit blinks amber 3 times (200 ms on, 200 ms off), then back to dark show mode.
   */
  async armBlink() {
    const gen = ++this.blinkGen
    const list = this.online().filter((s) => !s.state.playing)
    // Nothing more once START or BLACKOUT came (its own request then decides what the suit does).
    const send = async (s: Suit, path: string) => { if (gen === this.blinkGen) await this.o.fetchJson(this.url(s.ip, path), CMD_TIMEOUT_MS).catch(() => null) }
    await Promise.all(list.map(async (s) => {
      for (let i = 0; i < ARM_BLINKS; i++) {
        await send(s, `/set?c=${ARM_COLOUR}&all=1&mode=solid`)
        await this.o.wait(ARM_BLINK_MS)
        await send(s, '/set?mode=off')
        await this.o.wait(ARM_BLINK_MS)
      }
      await send(s, '/set?stop=1')       // back to show mode, stopped and dark, ready for START
    }))
  }

  /** BLACKOUT / show ended: stop and go dark. */
  async stop() {
    this.blinkGen++
    const list = this.online()
    await Promise.all(list.map(async (s) => {
      try { await this.o.fetchJson(this.url(s.ip, '/set?stop=1'), CMD_TIMEOUT_MS); s.state = { ...s.state, playing: false, pos: 0 } } catch { /* offline */ }
    }))
    if (list.length) this.o.say(`stop sent to ${list.length} LED Dance Studio suit${list.length === 1 ? '' : 's'}`)
  }

  /** Called often by the Wi-Fi base: re-syncs while running, finds suits while stopped. */
  tick(running: boolean, showMs: () => number) {
    const now = this.now()
    for (const s of this.suits.values()) {
      if (!s.offlineSaid && now - s.lastSeen >= this.o.offlineMs) {
        s.offlineSaid = true
        this.o.say(`LED Dance Studio suit ${s.state.dancer + 1} offline (no answer for ${Math.round((now - s.lastSeen) / 1000)} s)`)
      }
    }
    if (running) {
      if (!this.syncing && now - this.lastSync >= this.o.syncMs) {
        this.lastSync = now
        this.syncing = true
        void this.timed((ms) => `/sync?ms=${ms}`, showMs).finally(() => { this.syncing = false })
      }
      return
    }
    if (now - this.lastScan >= this.o.scanMs) void this.scan()
    else if (now - this.lastPoll >= this.o.pollMs) void this.poll()
  }

  /** For Show Mode's costume list (dancer numbers 1-based, like LumaCue's costumes). */
  list(): CostumeInfo[] {
    const now = this.now()
    return [...this.suits.values()].map((s) => ({
      dancer: s.state.dancer + 1, ip: s.ip, state: s.state.playing ? 'running' as const : 'idle' as const,
      runId: 0, rssi: 0, showMs: s.state.pos, ageMs: now - s.lastSeen, online: now - s.lastSeen < this.o.offlineMs,
      offsetMs: null, kind: 'studio' as const,
    }))
  }
}
