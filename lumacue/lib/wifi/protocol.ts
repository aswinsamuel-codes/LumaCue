/**
 * The costume link protocol in TypeScript: the 10-byte Packet and the 12-byte
 * Hello from firmware/esp32/costume/lumacue_protocol.h (little-endian, packed).
 * Keep in step with that header: tests/wifi.test.ts reads it and checks.
 */

export const MAGIC = 'L'.charCodeAt(0)
export const PROTO_VERSION = 1
export const COSTUME_PORT = 4210
export const APP_PORT = 4211

export const PKT = { ARM: 1, START: 2, BEACON: 3, BLACKOUT: 4, HELLO: 5, DISCOVER: 6 } as const
export type PacketType = typeof PKT.ARM | typeof PKT.START | typeof PKT.BEACON | typeof PKT.BLACKOUT | typeof PKT.DISCOVER

export const PACKET_SIZE = 10
export const HELLO_SIZE = 12

export interface Packet {
  type: PacketType
  showId: number
  runId: number
  seq: number
  showMs: number
}

export function encodePacket(p: Packet): Uint8Array {
  const b = new Uint8Array(PACKET_SIZE)
  const v = new DataView(b.buffer)
  b[0] = MAGIC
  b[1] = PROTO_VERSION
  b[2] = p.type
  b[3] = p.showId & 255
  b[4] = p.runId & 255
  b[5] = p.seq & 255
  v.setUint32(6, Math.max(0, Math.floor(p.showMs)) >>> 0, true)
  return b
}

export function decodePacket(b: Uint8Array): Packet | null {
  if (b.length !== PACKET_SIZE || b[0] !== MAGIC || b[1] !== PROTO_VERSION) return null
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  return { type: b[2] as PacketType, showId: b[3], runId: b[4], seq: b[5], showMs: v.getUint32(6, true) }
}

export const COSTUME_STATES = ['idle', 'armed', 'running', 'done'] as const
export type CostumeState = (typeof COSTUME_STATES)[number]

export interface Hello {
  showId: number
  dancer: number      // 1-based
  state: CostumeState
  runId: number
  rssi: number        // dBm
  showMs: number
}

export function decodeHello(b: Uint8Array): Hello | null {
  if (b.length !== HELLO_SIZE || b[0] !== MAGIC || b[1] !== PROTO_VERSION || b[2] !== PKT.HELLO) return null
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  return {
    showId: b[3],
    dancer: b[4],
    state: COSTUME_STATES[b[5]] ?? 'idle',
    runId: b[6],
    rssi: v.getInt8(7),
    showMs: v.getUint32(8, true),
  }
}

export function encodeHello(h: Hello): Uint8Array {
  const b = new Uint8Array(HELLO_SIZE)
  const v = new DataView(b.buffer)
  b[0] = MAGIC
  b[1] = PROTO_VERSION
  b[2] = PKT.HELLO
  b[3] = h.showId
  b[4] = h.dancer
  b[5] = Math.max(0, COSTUME_STATES.indexOf(h.state))
  b[6] = h.runId
  v.setInt8(7, Math.max(-128, Math.min(127, Math.round(h.rssi))))
  v.setUint32(8, h.showMs >>> 0, true)
  return b
}

/** A costume seen on the network, as Show Mode lists it. */
export interface CostumeInfo {
  dancer: number
  ip: string
  state: CostumeState
  runId: number
  rssi: number
  showMs: number
  /** ms since its last hello. */
  ageMs: number
  online: boolean
  /** Its show clock minus LumaCue's when it last said hello (running only), ms. Includes Wi-Fi delay. */
  offsetMs: number | null
}
