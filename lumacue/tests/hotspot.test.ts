import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { buildFirmware, hotspotProblems } from '@/lib/show/firmware-bundle'
import { clip, FIRMWARE_DIR, project, ZONE_IDS } from './helpers/fixtures'

const ESP32_DIR = path.resolve(FIRMWARE_DIR, '..', 'esp32')
const readEsp = (rel: string) => readFileSync(path.join(ESP32_DIR, rel), 'utf8').replace(/\r\n/g, '\n')
const templates = () => ({
  baseIno: readEsp('base/base.ino'), baseProtocol: readEsp('base/lumacue_protocol.h'),
  costumeIno: readEsp('costume/costume.ino'), costumeProtocol: readEsp('costume/lumacue_protocol.h'),
})

describe('the hotspot the costumes join', () => {
  it('asks for the hotspot name and password before a Wi-Fi firmware is made', () => {
    expect(hotspotProblems({ mode: 'wifi', ssid: '', password: '' })[0]).toMatch(/Wi-Fi name/)
    expect(hotspotProblems({ mode: 'wifi', ssid: 'Show', password: '' })[0]).toMatch(/hotspot password/)
    expect(hotspotProblems({ mode: 'wifi', ssid: 'Show', password: 'short' })[0]).toMatch(/8–63/)
    expect(hotspotProblems({ mode: 'wifi', ssid: 'Show', password: 'longenough1' })).toEqual([])
    expect(hotspotProblems({ mode: 'wifi', ssid: 'Show', password: '', open: true })).toEqual([])   // an open hotspot
    expect(hotspotProblems({ mode: 'espnow' })).toEqual([])                                           // base station: no hotspot
  })

  it('a Wi-Fi firmware has the hotspot in it, and its README lists the same pins as the sketch', () => {
    const pins = [16, 18, 17, 13, 19, 23, 27, 12]
    const p = project([clip({ durationMs: 2000 })], { lengthMs: 5000 })
    const files = buildFirmware(templates(), p, ZONE_IDS, 1, 'strip', new Date(), {
      zoneLeds: [63, 148, 146, 58, 106, 105, 34, 36], brightnessPct: 25, pins,
      names: ['Hat', 'Body left', 'Body right', 'Belt', 'Leg left', 'Leg right', 'Shoe left', 'Shoe right'],
      link: { mode: 'wifi', ssid: 'Show Hotspot', password: 'testpass123' },
    }, 'esp32')
    const costume = files.find((f) => f.path === 'costume/costume.ino')!.text
    const readme = files.find((f) => f.path === 'README.txt')!.text
    expect(costume).toContain('#define LINK_MODE LINK_WIFI')
    expect(costume).toContain('WIFI_SSID     = "Show Hotspot"')
    expect(costume).toContain(`ZONE_PINS[NUM_ZONES] = { ${pins.join(', ')} };`)
    const readmePins = [...readme.matchAll(/LEDs {2}GPIO (\d+)/g)].map((m) => Number(m[1]))
    expect(readmePins).toEqual(pins)
    expect(readme).not.toContain('testpass123')   // the password stays in the sketch only
  })
})
