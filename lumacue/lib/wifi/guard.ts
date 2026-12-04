/**
 * Who may drive the costumes through /api/wifi: only Show Studio open on this
 * computer. The server listens on 127.0.0.1 (desktop app, `npm run dev`), and
 * these checks also stop a web page in another browser tab from sending
 * commands (cross-site request) or reaching it by DNS rebinding.
 */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

function hostname(hostHeader: string | null) {
  if (!hostHeader) return null
  try {
    return new URL(`http://${hostHeader}`).hostname
  } catch {
    return null
  }
}

/** The request was addressed to this computer's loopback name. */
export function isLocalHost(hostHeader: string | null) {
  const h = hostname(hostHeader)
  return !!h && LOCAL_HOSTS.has(h)
}

/** A command from a page: it must come from Show Studio's own origin. */
export function isSameOrigin(origin: string | null, hostHeader: string | null) {
  if (!origin || !hostHeader) return false
  try {
    const o = new URL(origin)
    return (o.protocol === 'http:' || o.protocol === 'https:') && o.host === hostHeader && isLocalHost(hostHeader)
  } catch {
    return false
  }
}

/** Off in places where a network link makes no sense or could be reached by others (Docker sets LUMACUE_WIFI=off). */
export function wifiLinkEnabled(env: Record<string, string | undefined> = process.env) {
  return env.LUMACUE_WIFI !== 'off'
}

export const WIFI_COMMANDS = /^(ARM|START|BLACKOUT|BEACONS|STATUS|S\d{1,9}|T\d{1,9})$/
