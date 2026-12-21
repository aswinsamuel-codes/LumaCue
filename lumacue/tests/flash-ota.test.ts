import { describe, expect, it } from 'vitest'
import { otaHint, parseOtaPercent, sketchDancerId, sketchWifiPassword } from '@/lib/flash/flasher'

// Test values only (no real hotspot).
const ino = [
  '// LINK begin',
  '#define LINK_MODE LINK_WIFI',
  'const char* const WIFI_SSID     = "Show Net";  // the show\'s Wi-Fi router',
  'const char* const WIFI_PASSWORD = "te\\"st\\\\pw";',
  'const uint8_t     DANCER_ID     = 3;          // shown in Show Mode',
  '// LINK end',
].join('\n')

describe('flash over Wi-Fi helpers', () => {
  it('reads the hotspot password back from the C string (escapes undone)', () => {
    expect(sketchWifiPassword(ino)).toBe('te"st\\pw')
    expect(sketchWifiPassword('const char* const WIFI_PASSWORD = "";')).toBe('')
    expect(sketchWifiPassword('no link block')).toBeNull()
  })
  it('reads the dancer number', () => {
    expect(sketchDancerId(ino)).toBe(3)
    expect(sketchDancerId('nothing')).toBeNull()
  })
  it('reads espota progress', () => {
    expect(parseOtaPercent('Uploading: [=====                ] 45% ')).toBe(45)
    expect(parseOtaPercent('Uploading: [====================] 100% Done...')).toBe(100)
    expect(parseOtaPercent('Authenticating...OK')).toBeNull()
  })
  it('explains the usual failures', () => {
    expect(otaHint('Authentication Failed: wrong')).toMatch(/password/)
    expect(otaHint('No response from device')).toMatch(/firewall/)
  })
})
