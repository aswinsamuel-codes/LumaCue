/**
 * LumaCue as the base station, over the show's Wi-Fi router (server side, Node).
 *
 * Does what firmware/esp32/base/base.ino does over ESP-NOW, with the same
 * commands and the same printed lines (so Show Mode drives it unchanged):
 * owns the show clock, sends ARM / START / time BEACONs / BLACKOUT, and takes
 * music sync. The packets go by UDP to every costume that has said hello.
 *
 * Timing-critical packets (START, BEACON) go only to known costumes, one by one
 * (unicast: the router acknowledges and retries them, and sends them at once).
 * Broadcasts can sit in the router until its next DTIM beacon, so they are only
 * used for ARM and BLACKOUT, as a safety copy. Costumes not yet seen join from
 * the next beacon, as they would after a reboot.
 */
import dgram from 'node:dgram'
import os from 'node:os'
import { APP_PORT, COSTUME_PORT, decodeHello, encodeFrame, encodeFrameEnd, encodePacket, PKT } from '@/lib/wifi/protocol'
import type { CostumeInfo, Hello, PacketType } from '@/lib/wifi/protocol'
import { StudioSuits } from '@/lib/wifi/studio-suits'
import type { StudioSuitsOptions } from '@/lib/wifi/studio-suits'

export interface WifiBaseOptions {
  appPort?: number                 // where hellos arrive (default 4211)
  costumePort?: number             // where costumes listen (default 4210)
  /** Broadcast addresses for ARM / BLACKOUT copies; default: every IPv4 network of this computer. [] = none. */
  broadcast?: string[]
  /** Addresses to send DISCOVER to when no costume is online; default: every host on this computer's networks. [] = none. */
  discover?: string[]
  discoverMs?: number
  showId?: number
  now?: () => number
  beaconMs?: number
  offlineMs?: number
  /**
   * Also drive suits flashed with LED Dance Studio's firmware (HTTP, see lib/wifi/studio-suits.ts).
   * Default: on, looking on this computer's networks. null = off (tests).
   */
  studio?: Partial<StudioSuitsOptions> | null
}

const START_REPEATS = 3
const START_REPEAT_GAP_MS = 20

/** Broadcast address of each IPv4 network this computer is on (the router's network among them). */
export function subnetBroadcasts(): string[] {
  const out = new Set<string>()
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal || !a.netmask) continue
      const ip = a.address.split('.').map(Number), mask = a.netmask.split('.').map(Number)
      out.add(ip.map((o, i) => (o & mask[i]) | (~mask[i] & 255)).join('.'))
    }
  }
  return [...out]
}

/**
 * Every host address of each IPv4 network this computer is on (networks of up to 1024 addresses).
 * Phone hotspots often drop broadcasts between devices, so a costume never hears LumaCue's
 * broadcast; a packet sent straight to each address reaches it, and it answers to the sender.
 */
export function subnetHosts(): string[] {
  const out: string[] = []
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal || !a.netmask) continue
      const toInt = (q: string) => q.split('.').reduce((n, o) => n * 256 + Number(o), 0)
      const ip = toInt(a.address), mask = toInt(a.netmask)
      const net = ip - (ip % (2 ** 32 - mask)), size = 2 ** 32 - mask
      if (size > 1024 || size < 4) continue
      for (let h = net + 1; h < net + size - 1; h++) {
        if (h !== ip) out.push([24, 16, 8, 0].map((s) => Math.floor(h / 2 ** s) % 256).join('.'))
      }
    }
  }
  return out
}

interface Known extends Hello {
  ip: string
  lastSeen: number
  offsetMs: number | null
  offlineSaid: boolean
}

export class WifiBase {
  private sock: dgram.Socket | null = null
  private readonly listeners = new Set<(line: string) => void>()
  private readonly costumes = new Map<number, Known>()   // by dancer number
  private running = false
  /** ARM sent and no START / BLACKOUT since: Studio suits (no armed state of their own) are listed as armed. */
  private armed = false
  private beacons = true
  private runId = 0
  private seq = 0
  private runStart = 0
  private lastBeacon = 0
  private lastDiscover = -Infinity
  private frameId = 0
  private live = false
  private showLengthMs = 30000
  private timer: ReturnType<typeof setInterval> | null = null
  private readonly o: Required<Omit<WifiBaseOptions, 'broadcast' | 'discover' | 'studio'>> & { broadcast: string[] | null; discover: string[] | null }
  private readonly studio: StudioSuits | null

  constructor(opts: WifiBaseOptions = {}) {
    this.o = {
      appPort: opts.appPort ?? APP_PORT,
      costumePort: opts.costumePort ?? COSTUME_PORT,
      broadcast: opts.broadcast ?? null,
      discover: opts.discover ?? null,
      discoverMs: opts.discoverMs ?? 3000,
      showId: opts.showId ?? 1,
      now: opts.now ?? (() => performance.now()),
      beaconMs: opts.beaconMs ?? 250,
      offlineMs: opts.offlineMs ?? 3500,
    }
    this.studio = opts.studio === null ? null : new StudioSuits({
      hosts: () => this.o.discover ?? subnetHosts(),
      now: this.o.now,
      ...opts.studio,
      say: (line) => this.say(line),
    })
  }

  isOpen() { return this.sock !== null }

  /** The UDP port hellos arrive on (useful when opened on port 0). */
  port() { return this.sock?.address().port ?? null }

  /** Lines as the base station prints them; returns an unsubscribe. */
  subscribe(fn: (line: string) => void) {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  private say(line: string) { for (const fn of this.listeners) fn(line) }
  private now() { return Math.floor(this.o.now()) }
  private showMs() { return this.now() - this.runStart }

  async open(showLengthMs: number) {
    this.setShowLength(showLengthMs)
    if (this.sock) return
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true })
    await new Promise<void>((resolve, reject) => {
      sock.once('error', reject)
      sock.bind(this.o.appPort, () => { sock.off('error', reject); resolve() })
    })
    sock.setBroadcast(true)
    sock.on('message', (msg, rinfo) => this.onMessage(new Uint8Array(msg), rinfo.address))
    sock.on('error', (e) => this.say(`network error: ${e.message}`))
    this.sock = sock
    this.timer = setInterval(() => this.loop(), 20)
    this.say('LumaCue Wi-Fi base (this computer) - Powered by Aswin Samuel')
    this.say(`Listening for costumes on UDP ${this.o.appPort}. Commands: ARM START BLACKOUT BEACONS STATUS`)
  }

  async close() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.running = false
    const sock = this.sock
    this.sock = null
    if (sock) await new Promise<void>((r) => sock.close(() => r()))
  }

  setShowLength(ms: number) {
    if (Number.isFinite(ms) && ms > 0) this.showLengthMs = Math.round(ms)
  }

  /** Costumes heard from, for Show Mode: LumaCue's costumes first, then LED Dance Studio suits. */
  list(): CostumeInfo[] {
    const now = this.now()
    const own: CostumeInfo[] = [...this.costumes.values()].sort((a, b) => a.dancer - b.dancer).map((c) => ({
      dancer: c.dancer, ip: c.ip, state: c.state, runId: c.runId, rssi: c.rssi, showMs: c.showMs,
      ageMs: now - c.lastSeen, online: now - c.lastSeen < this.o.offlineMs, offsetMs: c.offsetMs,
    }))
    // A dancer number LumaCue's own costume has online wins over a Studio suit with the same number.
    const taken = new Set(own.filter((c) => c.online).map((c) => c.dancer))
    const studio = (this.studio?.list() ?? []).filter((c) => !taken.has(c.dancer)).sort((a, b) => a.dancer - b.dancer)
      .map((c) => (this.armed && c.state === 'idle' ? { ...c, state: 'armed' as const } : c))
    return [...own.filter((c) => c.online || !studio.some((s) => s.dancer === c.dancer && s.online)), ...studio]
  }

  private onMessage(b: Uint8Array, ip: string) {
    const h = decodeHello(b)
    if (!h) return
    const now = this.now()
    const prev = this.costumes.get(h.dancer)
    const offsetMs = this.running && h.state === 'running' && h.runId === (this.runId & 255) ? h.showMs - this.showMs() : null
    this.costumes.set(h.dancer, { ...h, ip, lastSeen: now, offsetMs, offlineSaid: false })
    if (h.showId !== this.o.showId) {
      if (!prev || prev.showId !== h.showId) this.say(`costume ${h.dancer} has show ${h.showId}, LumaCue runs show ${this.o.showId}: upload this show's firmware`)
    }
    if (!prev || prev.offlineSaid || now - prev.lastSeen >= this.o.offlineMs) this.say(`costume ${h.dancer} online ip=${ip} state=${h.state} rssi=${h.rssi}`)
    else if (prev.ip !== ip) this.say(`costume ${h.dancer} moved to ip=${ip}`)
  }

  private sendTo(ip: string, type: PacketType, showMs: number, countSeq = true) {
    // DISCOVER doesn't take a sequence number, so costumes don't count it as a lost command.
    this.sock?.send(encodePacket({ type, showId: this.o.showId, runId: this.runId, seq: countSeq ? this.seq++ : this.seq, showMs }), this.o.costumePort, ip)
  }

  /** Unicast to every costume heard from recently. */
  private sendAll(type: PacketType, showMs: () => number) {
    for (const c of this.costumes.values()) if (this.now() - c.lastSeen < this.o.offlineMs * 3) this.sendTo(c.ip, type, showMs())
  }

  /** Tell one address where LumaCue is (a costume that just restarted, e.g. after a Wi-Fi update). */
  discover(ip: string) {
    this.sendTo(ip, PKT.DISCOVER, 0, false)
  }

  private broadcastCopy(type: PacketType) {
    for (const addr of this.o.broadcast ?? subnetBroadcasts()) this.sendTo(addr, type, 0)
  }

  private online() { return this.list().filter((c) => c.online).length }

  /**
   * Show Studio's live preview: show these LED colours on the costumes now
   * (dancer number, 1-based → R,G,B bytes). Stops a stored-show run's beacons.
   */
  liveFrame(frames: Map<number, Uint8Array>) {
    if (!this.sock) throw new Error('Wi-Fi base not open')
    this.armed = false
    if (this.running) { this.running = false; this.say('live preview from Show Studio: stored show stopped') }
    if (!this.live) { this.live = true; this.say('live preview on: costumes show Show Studio\'s frames') }
    this.frameId = (this.frameId + 1) & 255
    for (const c of this.costumes.values()) {
      const rgb = frames.get(c.dancer)
      if (!rgb || this.now() - c.lastSeen >= this.o.offlineMs * 3) continue
      for (const pkt of encodeFrame(c.dancer, this.frameId, rgb)) this.sock.send(pkt, this.o.costumePort, c.ip)
    }
  }

  /** Ends the live preview: costumes go dark (repeated, in case one is lost). */
  async liveEnd() {
    if (!this.sock) return
    for (let i = 0; i < 3; i++) {
      for (const c of this.costumes.values()) this.sock?.send(encodeFrameEnd(c.dancer, this.frameId), this.o.costumePort, c.ip)
      await sleep(5)
    }
    if (this.live) this.say('live preview off')
    this.live = false
  }

  async command(cmd: string) {
    if (!this.sock) throw new Error('Wi-Fi base not open')
    if (cmd === 'ARM') {
      for (let i = 0; i < 3; i++) { this.sendAll(PKT.ARM, () => 0); this.broadcastCopy(PKT.ARM); await sleep(START_REPEAT_GAP_MS) }
      this.armed = true
      this.say(`ARM sent for show ${this.o.showId} to ${this.online()} costume${this.online() === 1 ? '' : 's'}`)
      // Studio suits blink amber in the background (about 1.2 s), so ARM answers at once.
      if (this.studio?.count()) { void this.studio.armBlink(); this.say(`ARM blink sent to ${this.studio.count()} LED Dance Studio suit${this.studio.count() === 1 ? '' : 's'}`) }
    } else if (cmd === 'START' || /^S\d+$/.test(cmd)) {
      this.live = false
      const from = cmd === 'START' ? 0 : Number(cmd.slice(1))
      if (from >= this.showLengthMs) return this.say('start point is past the end of the show')
      this.armed = false
      this.runId = (this.runId + 1) & 255
      this.runStart = this.now() - from
      this.running = true
      // Each repeat carries the real elapsed show time, like the base station.
      for (let i = 0; i < START_REPEATS; i++) {
        this.sendAll(PKT.START, () => this.showMs())
        if (i + 1 < START_REPEATS) await sleep(START_REPEAT_GAP_MS)
      }
      this.lastBeacon = this.showMs()
      this.say(`START run ${this.runId}${from ? ` from ${from}` : ''}`)
      if (this.studio) await this.studio.play(() => this.showMs())
    } else if (cmd === 'BLACKOUT') {
      this.running = false
      this.armed = false
      for (let i = 0; i < 5; i++) { this.sendAll(PKT.BLACKOUT, () => 0); this.broadcastCopy(PKT.BLACKOUT); await sleep(5) }
      this.say('BLACKOUT sent')
      if (this.studio) await this.studio.stop()
    } else if (cmd === 'BEACONS') {
      this.beacons = !this.beacons
      this.say(`beacons ${this.beacons ? 'on' : 'off'}`)
    } else if (cmd === 'STATUS') {
      this.say(`show=${this.o.showId} len=${this.showLengthMs} run=${this.runId} running=${this.running ? 'yes' : 'no'}${this.running ? ` t=${this.showMs()}` : ''} beacons=${this.beacons ? 'on' : 'off'} costumes=${this.online()}${this.studio ? ` studio_suits=${this.studio.count()}` : ''}`)
    } else if (/^T\d+$/.test(cmd)) {
      // Music sync: the music plays on this same computer, so this only takes out the small gap between the two clocks.
      if (!this.running) return
      const music = Number(cmd.slice(1))
      const err = this.showMs() - music
      this.runStart = this.now() - music
      if (this.lastBeacon > music) this.lastBeacon = music
      this.say(`sync err_ms=${err}`)
    } else {
      this.say(`unknown command: ${cmd}`)
    }
  }

  private loop() {
    const now = this.now()
    // Until a costume has said hello (and not mid-show, to keep the air clear), tell every
    // address where LumaCue is: works on hotspots that drop the costumes' broadcast hellos.
    if (!this.running && this.online() === 0 && now - this.lastDiscover >= this.o.discoverMs) {
      this.lastDiscover = now
      for (const ip of this.o.discover ?? subnetHosts()) this.sendTo(ip, PKT.DISCOVER, 0, false)
    }
    for (const c of this.costumes.values()) {
      if (!c.offlineSaid && now - c.lastSeen >= this.o.offlineMs) {
        c.offlineSaid = true
        this.say(`costume ${c.dancer} offline (no hello for ${Math.round((now - c.lastSeen) / 1000)} s)`)
      }
    }
    this.studio?.tick(this.running, () => this.showMs())
    if (!this.running) return
    const t = this.showMs()
    if (t >= this.showLengthMs) {
      this.running = false
      this.say('show ended')
      void this.studio?.stop()
      return
    }
    if (this.beacons && t - this.lastBeacon >= this.o.beaconMs) {
      this.sendAll(PKT.BEACON, () => this.showMs())
      this.lastBeacon = t
    }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** One Wi-Fi base per server process (kept across dev hot reloads). */
export function wifiBase(): WifiBase {
  const g = globalThis as unknown as { __lumacueWifiBase?: WifiBase }
  // After a code change in dev the kept instance is of the old class: close it and start fresh.
  if (g.__lumacueWifiBase && !(g.__lumacueWifiBase instanceof WifiBase)) {
    void (g.__lumacueWifiBase as { close?: () => Promise<void> }).close?.()
    g.__lumacueWifiBase = undefined
  }
  g.__lumacueWifiBase ??= new WifiBase()
  return g.__lumacueWifiBase
}
