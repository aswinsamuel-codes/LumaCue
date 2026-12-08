import { describe, it, expect } from 'vitest'
import { ALLOWED_FILES, hint, lastError, parsePercent, parsePorts, plain } from '@/lib/flash/flasher'
import { GET, POST } from '@/app/api/flash/route'

const BOARD_LIST = JSON.stringify({
  detected_ports: [
    { port: { address: '/dev/cu.Bluetooth-Incoming-Port', label: '/dev/cu.Bluetooth-Incoming-Port', protocol: 'serial', properties: {} } },
    { port: { address: '/dev/cu.usbserial-0001', label: '/dev/cu.usbserial-0001', protocol: 'serial', properties: { pid: '0xEA60', vid: '0x10C4', serialNumber: '0001' } } },
    { port: { address: '/dev/cu.wchusbserial1410', label: '/dev/cu.wchusbserial1410', protocol: 'serial', properties: { pid: '0x7523', vid: '0x1a86' } } },
    { port: { address: '1.2.3.4', label: 'network', protocol: 'network', properties: { vid: '0x1', pid: '0x2' } } },
  ],
})

describe('flasher helpers', () => {
  it('lists only USB serial ports and names the USB chip', () => {
    expect(parsePorts(BOARD_LIST)).toEqual([
      { address: '/dev/cu.usbserial-0001', label: '/dev/cu.usbserial-0001', vid: '10C4', pid: 'EA60', chip: 'CP2102' },
      { address: '/dev/cu.wchusbserial1410', label: '/dev/cu.wchusbserial1410', vid: '1A86', pid: '7523', chip: 'CH340' },
    ])
    expect(parsePorts('{}')).toEqual([])
  })

  it('reads esptool upload progress (old and new styles)', () => {
    expect(parsePercent('Writing at 0x00010000 [====>      ]  23.4% 196608/839552 bytes...')).toBe(23.4)
    expect(parsePercent('Writing at 0x00010000... (12 %)')).toBe(12)
    expect(parsePercent('Compressed 1023831 bytes to 650000...')).toBeNull()
    expect(parsePercent('Writing at 0x00001000 [====>      ]  50.0% 8192/16384 bytes...')).toBeNull()  // bootloader: not the bar
    expect(plain('\x1b[1A\x1b[2KHash of data verified.')).toBe('Hash of data verified.')
    expect(parsePercent('50% of something else')).toBeNull()
  })

  it('picks the useful error line and explains common upload failures', () => {
    expect(lastError('Connecting....\nA fatal error occurred: Failed to connect to ESP32: No serial data received.\n')).toMatch(/Failed to connect/)
    expect(hint('A fatal error occurred: Failed to connect to ESP32: Wrong boot mode detected')).toMatch(/BOOT button/)
    expect(hint('Could not open /dev/cu.usbserial-0001, the port is busy or doesn\'t exist.')).toMatch(/in use/)
    expect(hint('could not open port /dev/x: No such file or directory')).toMatch(/unplugged/)
  })

  it('accepts only the costume sketch files', () => {
    expect(ALLOWED_FILES.test('costume/costume.ino')).toBe(true)
    expect(ALLOWED_FILES.test('costume/lumacue_protocol.h')).toBe(true)
    for (const bad of ['../costume/costume.ino', 'costume/../../etc/passwd', 'base/base.ino', 'costume/evil.cpp', '/costume/costume.ino']) {
      expect(ALLOWED_FILES.test(bad)).toBe(false)
    }
  })
})

describe('/api/flash guard', () => {
  const req = (method: string, headers: Record<string, string>, body?: unknown) =>
    new Request('http://127.0.0.1:3000/api/flash', { method, headers, body: body ? JSON.stringify(body) : undefined })

  it('refuses requests not addressed to this computer', async () => {
    expect((await GET(req('GET', { host: 'evil.example' }))).status).toBe(403)
  })

  it('refuses a flash from another site', async () => {
    const res = await POST(req('POST', { host: 'localhost:3000', origin: 'http://evil.example', 'content-type': 'application/json' }, { port: '/dev/x', files: [] }))
    expect(res.status).toBe(403)
  })

  it('refuses files other than the costume sketch', async () => {
    const res = await POST(req('POST', { host: 'localhost:3000', origin: 'http://localhost:3000', 'content-type': 'application/json' }, { port: '/dev/x', files: [{ path: '../x.ino', text: '' }] }))
    expect(res.status).toBe(400)
  })

  it('can be switched off', async () => {
    process.env.LUMACUE_FLASH = 'off'
    try {
      expect((await GET(req('GET', { host: 'localhost:3000' }))).status).toBe(503)
    } finally {
      delete process.env.LUMACUE_FLASH
    }
  })
})
