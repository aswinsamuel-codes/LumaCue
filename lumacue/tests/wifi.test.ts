import { afterEach, describe, expect, it } from 'vitest'
import dgram from 'node:dgram'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { APP_PORT, COSTUME_PORT, decodeFrame, decodeHello, decodePacket, encodeFrame, encodeFrameEnd, encodeHello, encodePacket, FRAME_CHUNK_LEDS, FRAME_HEADER, HELLO_SIZE, PACKET_SIZE, PKT } from '@/lib/wifi/protocol'
import type { Packet } from '@/lib/wifi/protocol'
import { subnetHosts, WifiBase } from '@/lib/wifi/wifi-base'
import { isLocalHost, isSameOrigin, WIFI_COMMANDS, wifiLinkEnabled } from '@/lib/wifi/guard'
import { buildFirmware, buildFirmwareForAll, checkWifi } from '@/lib/show/firmware-bundle'
import { benchFingerprint } from '@/lib/show/bench'
import { showChecklist } from '@/lib/show/checklist'
import { clip, FIRMWARE_DIR, project, ZONE_IDS } from './helpers/fixtures'

const ESP32_DIR = path.resolve(FIRMWARE_DIR, '..', 'esp32')
const readEsp = (rel: string) => readFileSync(path.join(ESP32_DIR, rel), 'utf8').replace(/\r\n/g, '\n')
const esp32Templates = () => ({
  baseIno: readEsp('base/base.ino'),
  baseProtocol: readEsp('base/lumacue_protocol.h'),
  costumeIno: readEsp('costume/costume.ino'),
  costumeProtocol: readEsp('costume/lumacue_protocol.h'),
})

describe('Wi-Fi protocol matches the firmware header', () => {
  const h = readEsp('costume/lumacue_protocol.h')
  it('uses the same ports, packet types and sizes', () => {
    expect(h).toContain(`#define LUMACUE_COSTUME_PORT ${COSTUME_PORT}`)
    expect(h).toContain(`#define LUMACUE_APP_PORT     ${APP_PORT}`)
    expect(h).toContain(`#define LUMACUE_PKT_HELLO    ${PKT.HELLO}`)
    for (const [name, n] of Object.entries({ PKT_ARM: PKT.ARM, PKT_START: PKT.START, PKT_BEACON: PKT.BEACON, PKT_BLACKOUT: PKT.BLACKOUT })) {
      expect(h).toMatch(new RegExp(`${name}\\s*=\\s*${n},`))
    }
    // Field sizes in the packed structs add up to the TypeScript sizes.
    const size = (struct: string) => {
      const body = new RegExp(`struct __attribute__\\(\\(packed\\)\\) ${struct} \\{([\\s\\S]*?)\\};`).exec(h)![1]
      return [...body.matchAll(/\b(u?int)(8|16|32)_t\s+\w+;/g)].reduce((n, m) => n + Number(m[2]) / 8, 0)
    }
    expect(size('Packet')).toBe(PACKET_SIZE)
    expect(size('Hello')).toBe(HELLO_SIZE)
  })

  it('encodes and decodes little-endian like the ESP32', () => {
    const p: Packet = { type: PKT.BEACON, showId: 1, runId: 7, seq: 200, showMs: 123456 }
    const b = encodePacket(p)
    expect(Array.from(b)).toEqual([76, 1, 3, 1, 7, 200, 0x40, 0xe2, 0x01, 0x00])
    expect(decodePacket(b)).toEqual(p)
    const hello = { showId: 1, dancer: 3, state: 'running' as const, runId: 2, rssi: -61, showMs: 5000 }
    expect(decodeHello(encodeHello(hello))).toEqual(hello)
    expect(decodeHello(b)).toBeNull()
  })

  it('live frames: same type number and header as the firmware, chunks fit one Wi-Fi frame', () => {
    expect(h).toMatch(new RegExp(`PKT_FRAME\\s*=\\s*${PKT.FRAME},`))
    expect(h).toContain(`#define LUMACUE_FRAME_HEADER    ${FRAME_HEADER}`)
    const rgb = new Uint8Array(696 * 3).map((_, i) => i & 255)
    const chunks = encodeFrame(2, 9, rgb)
    expect(chunks).toHaveLength(2)
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(1472)  // UDP payload in one 1500-byte frame
    const [a, b] = chunks.map((c) => decodeFrame(c)!)
    expect(a).toMatchObject({ dancer: 2, frameId: 9, last: false, end: false, start: 0 })
    expect(b).toMatchObject({ last: true, start: FRAME_CHUNK_LEDS })
    expect([...a.rgb, ...b.rgb]).toEqual([...rgb])
    expect(Array.from(chunks[1].subarray(0, FRAME_HEADER))).toEqual([76, 1, 7, 2, 9, 1, 450 & 255, 450 >> 8, 246, 0])
    expect(decodeFrame(encodeFrameEnd(2, 9))).toMatchObject({ end: true, last: true, rgb: new Uint8Array(0) })
  })
})

describe('LumaCue as the base station over UDP', () => {
  const open: { close: () => unknown }[] = []
  afterEach(async () => { for (const x of open.splice(0)) await x.close() })

  async function setup(discover: string[] = []) {
    const costume = dgram.createSocket('udp4')
    await new Promise<void>((r) => costume.bind(0, '127.0.0.1', () => r()))
    open.push({ close: () => new Promise<void>((r) => costume.close(() => r())) })
    const got: Packet[] = []
    costume.on('message', (m) => { const p = decodePacket(new Uint8Array(m)); if (p) got.push(p) })
    const base = new WifiBase({ appPort: 0, costumePort: costume.address().port, broadcast: [], discover, discoverMs: 40, beaconMs: 50, offlineMs: 400, studio: null })
    const lines: string[] = []
    base.subscribe((l) => lines.push(l))
    await base.open(2000)
    open.push(base)
    const hello = (state: 'idle' | 'running' = 'idle') =>
      costume.send(encodeHello({ showId: 1, dancer: 2, state, runId: 0, rssi: -50, showMs: 0 }), base.port()!, '127.0.0.1')
    return { base, got, lines, hello }
  }
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

  it('sends Show Studio\'s live frames to each costume, and the end of live mode', async () => {
    const { base, hello } = await setup()
    const frames: ReturnType<typeof decodeFrame>[] = []
    const sock = (base as unknown as { sock: dgram.Socket }).sock
    const send = sock.send.bind(sock)
    ;(sock as unknown as { send: (b: Uint8Array, port: number, ip: string) => void }).send = (b, port, ip) => { const f = decodeFrame(b); if (f) frames.push(f); else send(b, port, ip) }
    hello()
    await wait(50)
    base.liveFrame(new Map([[2, new Uint8Array(30).fill(200)], [5, new Uint8Array(3)]]))
    expect(frames).toHaveLength(1)  // dancer 5 isn't online
    expect(frames[0]).toMatchObject({ dancer: 2, last: true, start: 0 })
    expect(frames[0]!.rgb).toEqual(new Uint8Array(30).fill(200))
    await base.liveEnd()
    expect(frames.slice(1).every((f) => f!.end)).toBe(true)
    expect(frames).toHaveLength(4)
  })

  it('lists a costume once it says hello', async () => {
    const { base, lines, hello } = await setup()
    hello()
    await wait(50)
    expect(base.list()).toMatchObject([{ dancer: 2, ip: '127.0.0.1', online: true, state: 'idle', rssi: -50 }])
    expect(lines).toContain('costume 2 online ip=127.0.0.1 state=idle rssi=-50')
    await wait(500)
    expect(base.list()[0].online).toBe(false)
    expect(lines.some((l) => l.startsWith('costume 2 offline'))).toBe(true)
  })

  it('sends ARM, START (x3, real show time), beacons and BLACKOUT to the costume', async () => {
    const { base, got, lines, hello } = await setup()
    hello()
    await wait(30)
    await base.command('ARM')
    await base.command('START')
    await wait(180)
    await base.command('BLACKOUT')
    await wait(30)
    const types = got.map((p) => p.type)
    expect(types.filter((t) => t === PKT.ARM)).toHaveLength(3)
    const starts = got.filter((p) => p.type === PKT.START)
    expect(starts).toHaveLength(3)
    expect(starts.every((p) => p.runId === 1 && p.showId === 1)).toBe(true)
    expect(starts[2].showMs).toBeGreaterThanOrEqual(starts[0].showMs + 30)
    const beacons = got.filter((p) => p.type === PKT.BEACON)
    expect(beacons.length).toBeGreaterThanOrEqual(2)
    expect(beacons[1].showMs).toBeGreaterThan(beacons[0].showMs)
    expect(types.filter((t) => t === PKT.BLACKOUT)).toHaveLength(5)
    // Every packet numbered, like the base station (costumes count drops from seq).
    expect(got.map((p) => p.seq)).toEqual(got.map((_, i) => i))
    expect(lines).toEqual(expect.arrayContaining(['ARM sent for show 1 to 1 costume', 'START run 1', 'BLACKOUT sent']))
  })

  it('sends DISCOVER straight to each address until a costume says hello (hotspots drop broadcasts)', async () => {
    const { got, hello } = await setup(['127.0.0.1'])
    await wait(130)
    const before = got.filter((p) => p.type === PKT.DISCOVER).length
    expect(before).toBeGreaterThanOrEqual(2)
    expect(got.every((p) => p.seq === 0)).toBe(true)   // DISCOVER uses no sequence numbers
    hello()
    await wait(130)
    expect(got.filter((p) => p.type === PKT.DISCOVER).length).toBeLessThanOrEqual(before + 1)
  })

  it('finds every host address of a small network', () => {
    const hosts = subnetHosts()
    expect(hosts.every((h) => /^\d+\.\d+\.\d+\.\d+$/.test(h))).toBe(true)
  })

  it('answers like the base station: status, music sync, start from a point, show end', async () => {
    const { base, lines, hello } = await setup()
    hello()
    await wait(20)
    await base.command('S1500')
    expect(lines).toContain('START run 1 from 1500')
    await base.command('T1500')
    expect(lines.some((l) => /^sync err_ms=\d+$/.test(l))).toBe(true)
    await base.command('STATUS')
    expect(lines.at(-1)).toMatch(/^show=1 len=2000 run=1 running=yes t=\d+ beacons=on costumes=1$/)
    await base.command('S5000')
    expect(lines.at(-1)).toBe('start point is past the end of the show')
    await wait(650)
    expect(lines).toContain('show ended')
  })
})

describe('Wi-Fi API guard', () => {
  it('only takes requests addressed to this computer, from Show Studio itself', () => {
    expect(isLocalHost('localhost:3000')).toBe(true)
    expect(isLocalHost('127.0.0.1:51234')).toBe(true)
    expect(isLocalHost('[::1]:3000')).toBe(true)
    expect(isLocalHost('evil.example:3000')).toBe(false)
    expect(isLocalHost('192.168.1.10:3000')).toBe(false)
    expect(isLocalHost(null)).toBe(false)
    expect(isSameOrigin('http://localhost:3000', 'localhost:3000')).toBe(true)
    expect(isSameOrigin('https://evil.example', 'localhost:3000')).toBe(false)
    expect(isSameOrigin(null, 'localhost:3000')).toBe(false)
    expect(isSameOrigin('http://192.168.1.10:3000', '192.168.1.10:3000')).toBe(false)
  })
  it('accepts only base station commands, and can be switched off', () => {
    for (const ok of ['ARM', 'START', 'BLACKOUT', 'BEACONS', 'STATUS', 'S1500', 'T42']) expect(WIFI_COMMANDS.test(ok)).toBe(true)
    for (const bad of ['arm', 'START\n', 'S', 'T-1', 'RESET', 'S12345678901']) expect(WIFI_COMMANDS.test(bad)).toBe(false)
    expect(wifiLinkEnabled({})).toBe(true)
    expect(wifiLinkEnabled({ LUMACUE_WIFI: 'off' })).toBe(false)
  })
})

describe('Wi-Fi costume firmware download', () => {
  const p = project([clip({ durationMs: 3000 })], { lengthMs: 20000, dancers: 3 })
  const strip = (link: { mode: 'wifi' | 'espnow'; ssid?: string; password?: string }) => ({ zoneLeds: [20, 20, 20], brightnessPct: 25, link })

  it('writes the router, password and dancer number, and leaves out the base station', () => {
    const files = buildFirmware(esp32Templates(), p, ZONE_IDS, 1, 'strip', new Date(), strip({ mode: 'wifi', ssid: 'Show "Net" \\1', password: 'secret123' }), 'esp32')
    expect(files.map((f) => f.path)).toEqual(['costume/costume.ino', 'costume/lumacue_protocol.h', 'README.txt'])
    const ino = files[0].text
    expect(ino).toContain('#define LINK_MODE LINK_WIFI')
    expect(ino).toContain('const char* const WIFI_SSID     = "Show \\"Net\\" \\\\1";')
    expect(ino).toContain('const char* const WIFI_PASSWORD = "secret123";')
    expect(ino).toContain('const uint8_t     DANCER_ID     = 2;')
    expect(files[2].text).toContain('CONNECT WI-FI')
  })

  it('gives every dancer its own number in the all-dancers zip', () => {
    const files = buildFirmwareForAll(esp32Templates(), p, ZONE_IDS, 'strip', new Date(), strip({ mode: 'wifi', ssid: 'LumaCue Show', password: '' }), 'esp32')
    expect(files.some((f) => f.path.startsWith('base/'))).toBe(false)
    for (const d of [1, 2, 3]) expect(files.find((f) => f.path === `dancer_0${d}/costume/costume.ino`)!.text).toContain(`DANCER_ID     = ${d};`)
  })

  it('keeps ESP-NOW and the base station when asked', () => {
    const files = buildFirmware(esp32Templates(), p, ZONE_IDS, 0, 'strip', new Date(), strip({ mode: 'espnow' }), 'esp32')
    expect(files[0].path).toBe('base/base.ino')
    expect(files[2].text).toContain('#define LINK_MODE LINK_ESPNOW')
  })

  it('refuses Wi-Fi settings a costume could not join with', () => {
    expect(checkWifi({ mode: 'wifi', ssid: '', password: '' })).toHaveLength(1)
    expect(checkWifi({ mode: 'wifi', ssid: 'x'.repeat(33) })).toHaveLength(1)
    expect(checkWifi({ mode: 'wifi', ssid: 'Show', password: 'short' })).toHaveLength(1)
    expect(checkWifi({ mode: 'wifi', ssid: 'Shöw' })).toHaveLength(1)
    expect(checkWifi({ mode: 'wifi', ssid: 'Show', password: '' })).toEqual([])
    expect(() => buildFirmware(esp32Templates(), p, ZONE_IDS, 0, 'strip', new Date(), strip({ mode: 'wifi', ssid: '' }), 'esp32')).toThrow(/Wi-Fi name/)
  })

  it('a different router means new firmware; the password is not part of the record', () => {
    const fp = (ssid: string) => benchFingerprint(p, ZONE_IDS, 0, { output: 'strip', board: 'esp32', zoneLeds: [20, 20, 20], brightnessPct: 25, link: { mode: 'wifi', ssid } })
    expect(fp('ShowA')).not.toBe(fp('ShowB'))
    expect(fp('ShowA')).toBe(fp('ShowA'))
  })
})

describe('Show checklist on Wi-Fi', () => {
  const base = { baseShowLengthMs: 30000, showLengthMs: 30000, firmware: [], showAudioName: null, loadedAudioName: null, musicSync: true, speakerDelayMs: 0, worstCaseMa: 0, showPower: null, currentLimitMa: 1000, fiveMmCount: 0, dancers: 5 }
  it('names the costumes that are not online', () => {
    const items = showChecklist({ ...base, baseKind: 'wifi', costumesOnline: [1, 2, 4] } as Parameters<typeof showChecklist>[0])
    expect(items.find((i) => i.id === 'costumes-online')).toMatchObject({ level: 'warn', text: 'Costumes not online: dancer 3, 5' })
    const all = showChecklist({ ...base, baseKind: 'wifi', costumesOnline: [1, 2, 3, 4, 5] } as Parameters<typeof showChecklist>[0])
    expect(all.find((i) => i.id === 'costumes-online')).toMatchObject({ level: 'ok' })
  })
})

describe('live preview frames', () => {
  it('turns the renderer\'s floats into bytes', async () => {
    const { frameBytes } = await import('@/lib/show/use-live-suit')
    expect(Array.from(frameBytes(new Float32Array([0, 127.6, 300, -4, 12.2, 255]), 2))).toEqual([0, 128, 255, 0, 12, 255])
  })
})
