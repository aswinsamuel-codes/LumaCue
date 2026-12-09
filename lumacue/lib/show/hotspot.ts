/**
 * The show hotspot: the one Wi-Fi network (a phone hotspot or a router) every
 * ESP32 costume joins and this computer joins too. Set once per show in
 * Costume setup → 📶 Show hotspot and written into every firmware LumaCue
 * builds. Saved in the signed-in person's workspace (HOTSPOT_KEY), password
 * included, so flashing later doesn't need it typed again.
 *
 * ESP-NOW with a base station ESP32 is still possible (advanced); Wi-Fi is the
 * default.
 */
export const HOTSPOT_KEY = 'lumacue.hotspot.v1'
/** Before the show hotspot: link mode and name only, shared by everyone. Read once to carry the name over. */
export const LEGACY_LINK_KEY = 'lumacue.link.v1'

export interface SavedHotspot {
  link: 'wifi' | 'espnow'
  ssid: string
  password: string
  open: boolean
}

export const EMPTY_HOTSPOT: SavedHotspot = { link: 'wifi', ssid: '', password: '', open: false }

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

/** A saved hotspot (anything damaged → empty). */
export function parseHotspot(raw: string | null): SavedHotspot | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Record<string, unknown> | null
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null
    const open = v.open === true
    return { link: v.link === 'espnow' ? 'espnow' : 'wifi', ssid: str(v.ssid, 32), password: open ? '' : str(v.password, 63), open }
  } catch {
    return null
  }
}

/**
 * The old shared link setting, carried over once: the hotspot name and "no
 * password" tick. Its link mode is not: ESP-NOW there was the old default and
 * left costumes without the hotspot, so the show hotspot starts on Wi-Fi.
 */
export function fromLegacyLink(raw: string | null): SavedHotspot | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Record<string, unknown> | null
    if (!v || typeof v !== 'object') return null
    return { ...EMPTY_HOTSPOT, ssid: str(v.wifiSsid, 32), open: v.wifiOpen === true }
  } catch {
    return null
  }
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** This person's show hotspot, or the carried-over old setting, or empty. */
export function loadHotspot(store: Store | null): SavedHotspot {
  if (!store) return { ...EMPTY_HOTSPOT }
  return parseHotspot(store.getItem(HOTSPOT_KEY)) ?? fromLegacyLink(store.getItem(LEGACY_LINK_KEY)) ?? { ...EMPTY_HOTSPOT }
}

export function saveHotspot(store: Store, h: SavedHotspot) {
  store.setItem(HOTSPOT_KEY, JSON.stringify({ link: h.link, ssid: h.ssid, password: h.open ? '' : h.password, open: h.open }))
  store.removeItem(LEGACY_LINK_KEY)   // carried over now
}

/** Same network? The costume firmware matches names ignoring spaces and capitals; so does this. */
export const sameHotspot = (a: string, b: string) => a.replace(/\s+/g, '').toLowerCase() === b.replace(/\s+/g, '').toLowerCase()

export type HotspotStatus =
  | { kind: 'ok' }
  | { kind: 'never' }                       // no firmware built or flashed by LumaCue for this dancer yet
  | { kind: 'unknown' }                     // built before LumaCue remembered the hotspot
  | { kind: 'espnow' }                      // built for ESP-NOW: no hotspot in it
  | { kind: 'other'; ssid: string }         // built for a different hotspot

/** Does this dancer's last firmware (from this computer) join the show hotspot? */
export function hotspotStatus(rec: { link?: 'wifi' | 'espnow'; hotspot?: string } | undefined, show: SavedHotspot): HotspotStatus {
  if (!rec) return { kind: 'never' }
  if (rec.link === 'espnow') return show.link === 'espnow' ? { kind: 'ok' } : { kind: 'espnow' }
  if (rec.hotspot === undefined) return { kind: 'unknown' }
  if (show.link === 'espnow') return { kind: 'other', ssid: rec.hotspot }
  return sameHotspot(rec.hotspot, show.ssid) ? { kind: 'ok' } : { kind: 'other', ssid: rec.hotspot }
}
