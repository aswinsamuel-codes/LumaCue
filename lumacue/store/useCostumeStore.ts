import { create } from 'zustand'
import { BaseStationSerial, findKnownPort, isWebSerialSupported, onKnownPortPlugged } from '@/lib/base-station-serial'
import type { BaseCommand, BaseLink, SerialPortLike } from '@/lib/base-station-serial'
import { SimulatedBase } from '@/lib/sync/simulated-base'
import { WifiBaseLink } from '@/lib/wifi/wifi-link'
import { loadHotspot, saveHotspot } from '@/lib/show/hotspot'
import type { CostumeInfo } from '@/lib/wifi/protocol'
import { useShowStore } from '@/store/useShowStore'
import { useDashboardStore } from '@/store/useDashboardStore'
import type { LogType } from '@/store/useDashboardStore'
import { PLACEMENTS } from '@/lib/show/body'
import { parseCostume } from '@/lib/show/model'
import type { PropSetup, Props } from '@/lib/show/model'
import type { DancerSegment, PerDancer } from '@/lib/show/model'
import { COSTUME_TEMPLATES } from '@/lib/show/templates'
import { withoutDancer } from '@/lib/show/dancers'
import type { Placement, StripPath } from '@/lib/show/body'

export interface CostumeZone {
  id: string
  name: string
  leds: number
  placement: Placement   // where the strip sits on the body (digital twin)
  paths?: StripPath[]    // drawn LED lines (front/back) when placement is 'custom'
  pin?: number           // ESP32 GPIO data pin for this segment (written into the costume firmware)
}

interface CostumeState {
  zones: CostumeZone[]
  /** Each dancer's own LED counts and pins (measured on their costume); see zonesForDancer. */
  perDancer: PerDancer
  /** Performers that are props (logo, 40…) with their own segments; see zonesForDancer. */
  props: Props
  /** Make performer `dancer` a prop (its own segments, counts and pins), or with null a costume again. */
  setProp: (dancer: number, prop: PropSetup | null) => void
  /** Set (or with null, go back to the shared value for) one dancer's LED count or pin on a segment. */
  setDancerSegment: (dancer: number, zoneId: string, patch: { leds?: number | null; pin?: number | null }) => void
  /** Forget a removed dancer's own counts and pins; later dancers' move down one. */
  removeDancerSetup: (dancer: number) => void
  /** Use the shared setup again for every segment of this dancer. */
  resetDancer: (dancer: number) => void
  brightness: number          // % of full, applied in costume firmware
  baseConnected: boolean
  baseKind: 'usb' | 'simulator' | 'wifi' | null
  /** Wi-Fi link: costumes that have said hello (dancer, IP, state, signal). */
  costumes: CostumeInfo[]
  /** How ESP32 costumes get the show commands: the show's Wi-Fi router, or ESP-NOW from a base station on USB. */
  link: 'wifi' | 'espnow'
  /** The show router's Wi-Fi name, written into ESP32 firmware. */
  wifiSsid: string
  /** Its password: saved with the show hotspot in this person's workspace on this computer. */
  wifiPassword: string
  /** The hotspot has no password (an open network): then an empty password is meant. */
  wifiOpen: boolean
  setLink: (patch: Partial<{ link: 'wifi' | 'espnow'; wifiSsid: string; wifiPassword: string; wifiOpen: boolean }>) => void
  /** Show Mode over the show router: this computer becomes the base station (desktop app or npm run dev). */
  connectWifi: () => Promise<void>
  /** Keep the base station's show clock on the music (T command every 2 s). */
  musicSync: boolean
  /** Show Studio sends its preview to the costumes over Wi-Fi while playing or scrubbing. */
  liveSuit: boolean
  setLiveSuit: (on: boolean) => void
  /** One live frame per dancer (1-based → R,G,B bytes); only over the Wi-Fi link. */
  liveFrame: (frames: Map<number, Uint8Array>) => void
  /** Ends the live preview: costumes go dark. */
  liveEnd: () => void
  /** Base clock minus music at the last sync, ms (+ = base was ahead). */
  baseDriftMs: number | null
  /**
   * How long the venue's speakers lag the laptop (mixer, wireless, Bluetooth), ms.
   * START and music sync are held back by this much so lights land on what the audience hears.
   */
  speakerDelayMs: number
  setSpeakerDelay: (ms: number) => void
  /** SHOW_LENGTH_MS compiled into the base station (from STATUS), if known. */
  baseShowLengthMs: number | null
  armed: boolean
  running: boolean
  beaconsOn: boolean
  addZone: (name: string, leds: number) => void
  /** Add the left and right glove strips at the end of the segment list (each its own pin). */
  addGloves: (left: { leds: number; pin: number }, right: { leds: number; pin: number }) => void
  updateZone: (id: string, patch: Partial<Omit<CostumeZone, 'id'>>) => void
  deleteZone: (id: string) => void
  /** Replace every zone, e.g. from a costume template (each dancer's own values are cleared unless given). */
  setZones: (zones: CostumeZone[], label?: string, perDancer?: PerDancer, props?: Props) => void
  setBrightness: (v: number) => void
  connectBase: (port?: SerialPortLike) => Promise<void>
  connectSimulator: () => Promise<void>
  setMusicSync: (on: boolean) => void
  /** Tell the base where the music is now. Called by Show Mode while running. */
  syncToMusic: (musicMs: number) => void
  /** Base clock error in parts per million, measured with music sync off (bench test T12). */
  baseDriftPpm: number | null
  /** With music sync off: ask the base for its show time to measure its drift against the music. */
  measureDrift: (musicNow: () => number) => void
  watchBaseStation: () => void
  disconnectBase: () => Promise<void>
  arm: () => void
  /** Start the costumes, optionally from the middle of the show (rehearsal). */
  start: (fromMs?: number) => void
  blackout: () => void
  toggleBeacons: () => void
  showEnded: () => void
}

// The bench base station and costume firmware both use show id 1 (SHOW_ID).
export const FIRMWARE_SHOW_ID = 1

function makeId() {
  return Math.random().toString(36).slice(2, 9)
}

function log(type: LogType, message: string) {
  useDashboardStore.getState().addLog(type, `Costume · ${message}`)
}

const SPEAKER_DELAY_KEY = 'lumacue.speakerDelayMs'
export const MAX_SPEAKER_DELAY_MS = 1000

function loadSpeakerDelay() {
  try {
    const v = Number(typeof window !== 'undefined' ? window.localStorage.getItem(SPEAKER_DELAY_KEY) : 0)
    return Number.isFinite(v) ? Math.max(0, Math.min(MAX_SPEAKER_DELAY_MS, v)) : 0
  } catch {
    return 0
  }
}

/**
 * A STATUS asked for by measureDrift(): the music time when it was sent, and a
 * way to read it again when the answer comes, so the round trip can be halved
 * out. Cleared on start, blackout, sync changes and disconnects.
 */
let pendingDrift: { sentMusicMs: number; musicNow: () => number; speakerDelayMs: number; at: number } | null = null
const DRIFT_REPLY_TIMEOUT_MS = 1000
/** Where the current run started (Start from), for the drift rate. */
let startedFromMs = 0

const usbBase = new BaseStationSerial()
let base: BaseLink = usbBase
let watching = false

/** Handles a line printed by the base station (real or simulated). */
function onBaseLine(line: string) {
  const store = useCostumeStore.getState()
  const sync = /^sync err_ms=(-?\d+)$/.exec(line)
  if (sync) {
    const err = Number(sync[1])
    useCostumeStore.setState({ baseDriftMs: err })
    // Only big corrections are worth a log line; small ones are routine.
    if (Math.abs(err) >= 20) log('WARN', `Base clock was ${err > 0 ? '+' : ''}${err} ms off the music; corrected`)
    return
  }
  if (line === 'start point is past the end of the show') {
    // The base's firmware is for a shorter show: nothing started.
    useCostumeStore.setState({ running: false, armed: false })
    log('ERROR', 'Base station refused the start point (past the end of the show its firmware has), so the costumes did NOT start. Upload base_station.ino for this show')
    return
  }
  if (/^unknown command: S\d+/.test(line)) {
    // Older base firmware: the costumes did not start.
    useCostumeStore.setState({ running: false, armed: false })
    log('ERROR', 'This base station firmware cannot start from the middle, so the costumes did NOT start. Upload the latest base_station.ino, or start from 0:00')
    return
  }
  if (/^unknown command: T\d+/.test(line)) {
    if (store.musicSync) log('WARN', 'This base station firmware has no music sync (T command). Upload the latest base_station.ino; sync turned off')
    useCostumeStore.setState({ musicSync: false })
    return
  }
  const len = /\blen=(\d+)\b/.exec(line)
  if (len) useCostumeStore.setState({ baseShowLengthMs: Number(len[1]) })
  // A STATUS asked for by measureDrift(): compare the base's show time with the music.
  const t = /\brunning=yes t=(\d+)\b/.exec(line)
  if (t && pendingDrift && performance.now() - pendingDrift.at < DRIFT_REPLY_TIMEOUT_MS) {
    // The base read its clock somewhere between send and reply: compare with the music at the midpoint.
    const musicAtBase = (pendingDrift.sentMusicMs + pendingDrift.musicNow()) / 2 - pendingDrift.speakerDelayMs
    const drift = Math.round(Number(t[1]) - musicAtBase)
    const elapsed = musicAtBase - startedFromMs // drift builds up from START, not from 0:00
    const ppm = elapsed > 5000 ? Math.round((drift / elapsed) * 1e6) : null
    pendingDrift = null
    useCostumeStore.setState({ baseDriftMs: drift, baseDriftPpm: ppm })
    return // routine: not worth a log line every 5 s
  }
  log('INFO', `Base: ${line}`)
  if (line === 'show ended') store.showEnded()
}

function onBaseClosed(unexpected: boolean) {
  pendingDrift = null
  const wasWifi = useCostumeStore.getState().baseKind === 'wifi'
  useCostumeStore.setState({ baseConnected: false, baseKind: null, baseDriftMs: null, baseDriftPpm: null, baseShowLengthMs: null, costumes: [] })
  if (wasWifi) {
    log(unexpected ? 'ERROR' : 'INFO', unexpected
      ? 'Wi-Fi link lost (LumaCue server stopped). Costumes keep playing their stored show; press CONNECT WI-FI again'
      : 'Wi-Fi link stopped')
    return
  }
  log(
    unexpected ? 'ERROR' : 'INFO',
    unexpected
      ? 'Base station USB lost. Costumes keep playing their stored show; plug it back in to reconnect automatically'
      : 'Base station disconnected',
  )
}

async function sendToBase(command: BaseCommand) {
  if (!base.isConnected()) return
  try {
    await base.send(command)
  } catch (e) {
    log('ERROR', `Failed to send ${command}: ${(e as Error).message}`)
  }
}

// The "Bench test" template: matches the bench firmware, 3 zones × 20 LEDs (1 m of 60 LED/m)
const DEFAULT_ZONES: CostumeZone[] = COSTUME_TEMPLATES.find((t) => t.id === 'bench')!.zones.map((z) => ({ ...z }))
const COSTUME_KEY = 'lumacue.costume.v1'
/** The show hotspot saved in this person's workspace (password included), or the carried-over old setting. */
function loadLink(): { link: 'wifi' | 'espnow'; wifiSsid: string; wifiPassword: string; wifiOpen: boolean } {
  let store: Storage | null = null
  try { store = typeof window !== 'undefined' ? window.localStorage : null } catch { /* storage blocked */ }
  try {
    const h = loadHotspot(store)
    return { link: h.link, wifiSsid: h.ssid, wifiPassword: h.password, wifiOpen: h.open }
  } catch {
    return { link: 'wifi', wifiSsid: '', wifiPassword: '', wifiOpen: false }
  }
}

/** Costume setup saved in this browser (same checks as a show file's); defaults if missing or damaged. */
function loadCostume(): { zones: CostumeZone[]; brightness: number; perDancer: PerDancer; props: Props } {
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(COSTUME_KEY) : null
    const saved = raw ? parseCostume(JSON.parse(raw)) : null
    return saved ? { perDancer: {}, props: {}, ...saved } : { zones: DEFAULT_ZONES, brightness: 25, perDancer: {}, props: {} }
  } catch {
    return { zones: DEFAULT_ZONES, brightness: 25, perDancer: {}, props: {} }
  }
}

export const useCostumeStore = create<CostumeState>((set, get) => ({
  ...loadCostume(),
  ...loadLink(),
  costumes: [],
  baseConnected: false,
  baseKind: null,
  musicSync: true,
  liveSuit: true,
  setLiveSuit: (on) => {
    set({ liveSuit: on })
    if (!on) get().liveEnd()
    log('INFO', `Live preview on the suit ${on ? 'on: Show Studio drives the costumes over Wi-Fi' : 'off'}`)
  },
  liveFrame: (frames) => {
    if (!(base instanceof WifiBaseLink) || !base.isConnected()) return
    // A stored-show run gives way to the live preview (the server stops its beacons).
    if (get().running || get().armed) set({ running: false, armed: false })
    base.liveFrame(frames)
  },
  liveEnd: () => {
    if (base instanceof WifiBaseLink) void base.liveEnd()
  },
  baseDriftMs: null,
  baseShowLengthMs: null,
  baseDriftPpm: null,
  speakerDelayMs: loadSpeakerDelay(),
  setSpeakerDelay: (ms) => {
    const v = Math.max(0, Math.min(MAX_SPEAKER_DELAY_MS, Math.round(ms) || 0))
    set({ speakerDelayMs: v })
    try { window.localStorage.setItem(SPEAKER_DELAY_KEY, String(v)) } catch { /* storage blocked */ }
  },
  armed: false,
  running: false,
  beaconsOn: true,

  addZone: (name, leds) => {
    const used = new Set(get().zones.map((z) => z.placement))
    const placement = PLACEMENTS.find((pl) => !used.has(pl.id))?.id ?? 'belt'
    set((s) => ({ zones: [...s.zones, { id: makeId(), name, leds, placement }] }))
    log('ACTION', `${name} added (${leds} LEDs)`)
  },

  addGloves: (left, right) => {
    const gloves: CostumeZone[] = [
      { id: makeId(), name: 'Glove left', leds: left.leds, placement: 'glove-l', pin: left.pin },
      { id: makeId(), name: 'Glove right', leds: right.leds, placement: 'glove-r', pin: right.pin },
    ]
    set((s) => ({ zones: [...s.zones, ...gloves] }))
    log('ACTION', `Gloves added: left ${left.leds} LEDs on GPIO ${left.pin}, right ${right.leds} LEDs on GPIO ${right.pin}`)
  },

  updateZone: (id, patch) => {
    set((s) => ({ zones: s.zones.map((z) => (z.id === id ? { ...z, ...patch } : z)) }))
  },

  deleteZone: (id) => {
    const zone = get().zones.find((z) => z.id === id)
    set((s) => ({ zones: s.zones.filter((z) => z.id !== id) }))
    if (zone) log('WARN', `${zone.name} removed`)
  },

  setZones: (zones, label, perDancer, props) => {
    set((s) => {
      // A show file brings its own props; anything else changes the suits only, so a prop keeps its own counts and pins.
      if (props) return { zones, perDancer: perDancer ?? {}, props }
      const next: PerDancer = { ...(perDancer ?? {}) }
      for (const d of Object.keys(s.props).map(Number)) {
        if (s.perDancer[d]) next[d] = s.perDancer[d]
        else delete next[d]
      }
      return { zones, perDancer: next }
    })
    log('ACTION', `Costume set up${label ? ` (${label})` : ''}: ${zones.length} zones, ${zones.reduce((n, z) => n + z.leds, 0)} LEDs`)
  },

  setBrightness: (v) => set({ brightness: v }),

  setDancerSegment: (dancer, zoneId, patch) => {
    set((s) => {
      const own: Record<string, DancerSegment> = { ...(s.perDancer[dancer] ?? {}) }
      const seg: DancerSegment = { ...(own[zoneId] ?? {}) }
      for (const k of ['leds', 'pin'] as const) {
        if (patch[k] === null) delete seg[k]
        else if (patch[k] !== undefined) seg[k] = patch[k]!
      }
      if (Object.keys(seg).length) own[zoneId] = seg
      else delete own[zoneId]
      const perDancer = { ...s.perDancer }
      if (Object.keys(own).length) perDancer[dancer] = own
      else delete perDancer[dancer]
      return { perDancer }
    })
  },

  removeDancerSetup: (dancer) => set((s) => ({ perDancer: withoutDancer(s.perDancer, dancer), props: withoutDancer(s.props, dancer) })),

  setProp: (dancer, prop) => {
    set((s) => {
      const props = { ...s.props }
      if (prop) props[dancer] = prop
      else delete props[dancer]
      // Counts and pins set for what this performer was before don't apply any more.
      const perDancer = { ...s.perDancer }
      delete perDancer[dancer]
      return { props, perDancer }
    })
    if (prop) log('ACTION', `${prop.name} set up as a prop: ${prop.zones.length} segments, ${prop.zones.reduce((n, z) => n + z.leds, 0)} LEDs`)
  },

  resetDancer: (dancer) => {
    set((s) => {
      const perDancer = { ...s.perDancer }
      delete perDancer[dancer]
      return { perDancer }
    })
    log('INFO', `Dancer ${dancer + 1} uses the shared costume setup again`)
  },

  connectBase: async (port) => {
    if (!isWebSerialSupported()) {
      log('ERROR', 'USB serial needs Chrome or Edge on a desktop')
      return
    }
    if (base.isConnected()) return
    try {
      base = usbBase
      await base.connect(onBaseLine, onBaseClosed, port)
      // Opening the port resets the Nano, so the base starts fresh: idle, beacons on.
      if (get().running) log('WARN', 'Base station restarted: its show clock was reset. Costumes keep their own clock')
      set({ baseConnected: true, baseKind: 'usb', beaconsOn: true, armed: false, running: false, baseDriftMs: null, baseShowLengthMs: null })
      // Opening the port resets the Nano; ask for its show length once it has booted.
      setTimeout(() => void sendToBase('STATUS'), 2500)
      log('SYNC', `Base station connected (USB${port ? ', automatic' : ''})`)
    } catch (e) {
      const msg = (e as Error).message
      // Closing the port picker without choosing is not an error worth shouting about.
      if (msg.includes('No port selected')) log('INFO', 'Base station not connected: no port chosen')
      else log('ERROR', `Base station not connected: ${msg}. Is the Arduino Serial Monitor still open on that port?`)
    }
  },

  connectSimulator: async () => {
    if (base.isConnected()) return
    base = new SimulatedBase({ showLengthMs: () => useShowStore.getState().project.lengthMs })
    await base.connect(onBaseLine, onBaseClosed)
    set({ baseConnected: true, baseKind: 'simulator', beaconsOn: true, armed: false, running: false, baseDriftMs: null, baseShowLengthMs: null })
    void sendToBase('STATUS')
    log('SYNC', 'Simulated base station connected (no hardware). Its clock runs 0.2 % fast on purpose')
  },

  setLink: (patch) => {
    set(patch)
    const { link, wifiSsid, wifiPassword, wifiOpen } = get()
    try { saveHotspot(window.localStorage, { link, ssid: wifiSsid, password: wifiPassword, open: wifiOpen }) } catch { /* storage blocked */ }
  },

  connectWifi: async () => {
    if (base.isConnected()) return
    const wifi = new WifiBaseLink(() => useShowStore.getState().project.lengthMs, (costumes) => set({ costumes }))
    try {
      await wifi.connect(onBaseLine, (unexpected) => {
        set({ costumes: [] })
        onBaseClosed(unexpected)
      })
    } catch (e) {
      log('ERROR', `Wi-Fi link not started: ${(e as Error).message}`)
      return
    }
    base = wifi
    set({ baseConnected: true, baseKind: 'wifi', beaconsOn: true, armed: false, running: false, baseDriftMs: null, baseShowLengthMs: null })
    void sendToBase('STATUS')
    log('SYNC', 'Wi-Fi link started: this computer is the base station on the show router. Costumes appear below as they say hello')
  },

  setMusicSync: (on) => {
    // The readout means something different in each mode, so start it afresh.
    pendingDrift = null
    set({ musicSync: on, baseDriftMs: null, baseDriftPpm: null })
    log('INFO', `Music sync ${on ? 'on' : 'off: the base station keeps its own clock'}`)
  },

  measureDrift: (musicNow) => {
    const { running, baseConnected, musicSync, speakerDelayMs } = get()
    if (!running || !baseConnected || musicSync) return
    pendingDrift = { sentMusicMs: musicNow(), musicNow, speakerDelayMs, at: performance.now() }
    void sendToBase('STATUS')
  },

  syncToMusic: (musicMs) => {
    const { running, baseConnected, musicSync } = get()
    if (!running || !baseConnected || !musicSync) return
    // The audience hears the music speakerDelayMs late, so the lights run that much behind the laptop.
    const heard = musicMs - get().speakerDelayMs
    if (heard < 0) return
    void sendToBase(`T${Math.round(heard)}`)
  },

  watchBaseStation: () => {
    if (watching || !isWebSerialSupported()) return
    watching = true
    // Reconnect to a base station picked earlier: now, and whenever it is plugged back in.
    void findKnownPort().then((port) => { if (port) void get().connectBase(port) })
    onKnownPortPlugged((port) => {
      log('INFO', 'Base station plugged in')
      if (!base.isConnected()) void get().connectBase(port)
    })
  },

  disconnectBase: async () => {
    await base.disconnect()
  },

  arm: () => {
    set({ armed: true })
    log('ACTION', `ARM show ${FIRMWARE_SHOW_ID}${get().baseConnected ? '' : ' (preview only, no base station)'}`)
    void sendToBase('ARM')
  },

  start: (fromMs = 0) => {
    const from = Math.max(0, Math.round(fromMs))
    startedFromMs = from
    pendingDrift = null
    set({ running: true, baseDriftMs: null, baseDriftPpm: null })
    log('SYNC', `START show ${FIRMWARE_SHOW_ID}${from ? ` from ${(from / 1000).toFixed(1)} s` : ''}${get().baseConnected ? '' : ' (preview only, no base station)'}`)
    void sendToBase(from ? `S${from}` : 'START')
  },

  blackout: () => {
    pendingDrift = null
    set({ running: false, armed: false })
    log('ERROR', 'BLACKOUT — all costumes off')
    void sendToBase('BLACKOUT')
  },

  toggleBeacons: () => {
    const beaconsOn = !get().beaconsOn
    set({ beaconsOn })
    log('INFO', `Time beacons ${beaconsOn ? 'on' : 'off (drift test)'}`)
    void sendToBase('BEACONS')
  },

  showEnded: () => {
    if (!get().running) return
    set({ running: false, armed: false })
    log('INFO', 'Show ended')
  },
}))

// Keep Costume setup across reloads (sections and firmware downloads refer to these zone ids).
useCostumeStore.subscribe((s, prev) => {
  if (s.zones === prev.zones && s.brightness === prev.brightness && s.perDancer === prev.perDancer && s.props === prev.props) return
  try { window.localStorage.setItem(COSTUME_KEY, JSON.stringify({ zones: s.zones, brightness: s.brightness, perDancer: s.perDancer, props: s.props })) } catch { /* storage blocked */ }
})

/** Load the costume setup saved in this browser again (after a different person signs in). */
export function reloadCostumeFromStorage() {
  useCostumeStore.setState({ ...loadCostume(), ...loadLink() })
}
