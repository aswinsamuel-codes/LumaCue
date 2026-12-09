import { describe, expect, it } from 'vitest'
import {
  EMPTY_HOTSPOT, HOTSPOT_KEY, LEGACY_LINK_KEY, hotspotStatus, loadHotspot, parseHotspot, sameHotspot, saveHotspot,
} from '@/lib/show/hotspot'
import { WORKSPACE_KEYS } from '@/lib/auth/profiles'
import { makeZip, readZip } from '@/lib/zip'
import { firmwareFromZip } from '@/lib/flash/firmware-file'

function memStore() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m }
}

describe('the show hotspot', () => {
  it('is saved per person, password included', () => {
    expect(WORKSPACE_KEYS).toContain(HOTSPOT_KEY)
    const s = memStore()
    saveHotspot(s, { link: 'wifi', ssid: 'Stage', password: 'testpass123', open: false })
    expect(loadHotspot(s)).toEqual({ link: 'wifi', ssid: 'Stage', password: 'testpass123', open: false })
  })

  it('carries over the old shared name once, on Wi-Fi even if the old setting was ESP-NOW', () => {
    const s = memStore()
    s.setItem(LEGACY_LINK_KEY, JSON.stringify({ link: 'espnow', wifiSsid: 'Stage', wifiOpen: false }))
    expect(loadHotspot(s)).toEqual({ ...EMPTY_HOTSPOT, ssid: 'Stage' })
    saveHotspot(s, loadHotspot(s))
    expect(s.getItem(LEGACY_LINK_KEY)).toBeNull()
  })

  it('ignores damaged data and drops a password on an open hotspot', () => {
    expect(parseHotspot('{nope')).toBeNull()
    expect(parseHotspot('[]')).toBeNull()
    expect(parseHotspot(JSON.stringify({ ssid: 'A', password: 'x', open: true }))?.password).toBe('')
    expect(loadHotspot(memStore())).toEqual(EMPTY_HOTSPOT)
  })

  it('matches names like the costume firmware: spaces and capitals ignored', () => {
    expect(sameHotspot('Show Hotspot ', 'showhotspot')).toBe(true)
    expect(sameHotspot('Show', 'Shows')).toBe(false)
  })

  it('tells per dancer whether their last firmware joins the show hotspot', () => {
    const show = { link: 'wifi' as const, ssid: 'Stage', password: 'p', open: false }
    expect(hotspotStatus(undefined, show).kind).toBe('never')
    expect(hotspotStatus({}, show).kind).toBe('unknown')
    expect(hotspotStatus({ link: 'espnow', hotspot: '' }, show).kind).toBe('espnow')
    expect(hotspotStatus({ link: 'wifi', hotspot: 'stage' }, show).kind).toBe('ok')
    expect(hotspotStatus({ link: 'wifi', hotspot: 'Home' }, show)).toEqual({ kind: 'other', ssid: 'Home' })
    expect(hotspotStatus({ link: 'espnow', hotspot: '' }, { ...show, link: 'espnow' }).kind).toBe('ok')
  })
})

describe('a downloaded firmware file says which hotspot it joins', () => {
  const ino = (link: string) => `#include "lumacue_protocol.h"
#define LINK_MODE ${link}
const char* const WIFI_SSID     = "My \\"Hot\\" spot";  // the show's Wi-Fi router
const char* const WIFI_PASSWORD = "secretpass";
const uint8_t     DANCER_ID     = 2;
constexpr uint8_t  NUM_ZONES = 1;
constexpr uint16_t ZONE_LEDS[NUM_ZONES] = { 10 };
constexpr uint8_t  ZONE_PINS[NUM_ZONES] = { 16 };
`
  const read = async (text: string) => {
    const zip = new Uint8Array(await makeZip([{ path: 'x/costume/costume.ino', text }, { path: 'x/costume/lumacue_protocol.h', text: '' }]).arrayBuffer())
    return firmwareFromZip(await readZip(zip))
  }
  it('Wi-Fi: the hotspot name, never the password', async () => {
    const f = await read(ino('LINK_WIFI'))
    expect(f).toMatchObject({ link: 'wifi', ssid: 'My "Hot" spot' })
    expect(JSON.stringify({ ...f, files: [] })).not.toContain('secretpass')
  })
  it('ESP-NOW: no hotspot', async () => {
    expect(await read(ino('LINK_ESPNOW'))).toMatchObject({ link: 'espnow', ssid: '' })
  })
})
