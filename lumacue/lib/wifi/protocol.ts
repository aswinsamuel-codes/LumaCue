/**
 * The costume link protocol in TypeScript: the 10-byte Packet and the 12-byte
 * Hello from firmware/esp32/costume/lumacue_protocol.h (little-endian, packed).
 * Keep in step with that header: tests/wifi.test.ts reads it and checks.
 */

export const MAGIC = 'L'.charCodeAt(0)
export const PROTO_VERSION = 1
export const COSTUME_PORT = 4210
export const APP_PORT = 4211

export const PKT = { ARM: 1, START: 2, BEACON: 3, BLACKOUT: 4, HELLO: 5, DISCOVER: 6, FRAME: 7 } as const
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
  /** 'studio': a suit with LED Dance Studio's firmware, driven over HTTP (lib/wifi/studio-suits.ts); no signal reading. */
  kind?: 'studio'
}

/**
 * Live frame (Show Studio → costume): LED colours to show right now, instead of
 * the costume's stored show. One frame goes out in chunks of up to
 * FRAME_CHUNK_LEDS LEDs so each packet fits one Wi-Fi frame (no IP fragments).
 *   [0] magic [1] version [2] FRAME [3] dancer (1-based) [4] frame id
 *   [5] flags: bit0 last chunk of the frame, bit1 live mode ends (no LEDs)
 *   [6..7] first LED (LE) [8..9] LED count (LE), then count × R,G,B.
 * The costume leaves live mode by itself when no frame came for ~1.5 s.
 */
export const FRAME_HEADER = 10
export const FRAME_CHUNK_LEDS = 450
export const FRAME_FLAG_LAST = 1
export const FRAME_FLAG_END = 2

function frameChunk(dancer: number, frameId: number, flags: number, start: number, rgb: Uint8Array): Uint8Array {
  const count = rgb.length / 3
  const b = new Uint8Array(FRAME_HEADER + rgb.length)
  const v = new DataView(b.buffer)
  b[0] = MAGIC
  b[1] = PROTO_VERSION
  b[2] = PKT.FRAME
  b[3] = dancer & 255
  b[4] = frameId & 255
  b[5] = flags
  v.setUint16(6, start, true)
  v.setUint16(8, count, true)
  b.set(rgb, FRAME_HEADER)
  return b
}

/** One frame for one costume (rgb = LED count × 3 bytes), as packets. */
export function encodeFrame(dancer: number, frameId: number, rgb: Uint8Array): Uint8Array[] {
  const leds = Math.floor(rgb.length / 3)
  const out: Uint8Array[] = []
  for (let s = 0; s < leds || out.length === 0; s += FRAME_CHUNK_LEDS) {
    const n = Math.min(FRAME_CHUNK_LEDS, leds - s)
    out.push(frameChunk(dancer, frameId, s + n >= leds ? FRAME_FLAG_LAST : 0, s, rgb.subarray(s * 3, (s + n) * 3)))
  }
  return out
}

/** "Live mode is over": the costume goes dark and back to its stored show's idle state. */
export function encodeFrameEnd(dancer: number, frameId: number): Uint8Array {
  return frameChunk(dancer, frameId, FRAME_FLAG_LAST | FRAME_FLAG_END, 0, new Uint8Array(0))
}

export interface FrameChunk { dancer: number; frameId: number; last: boolean; end: boolean; start: number; rgb: Uint8Array }

export function decodeFrame(b: Uint8Array): FrameChunk | null {
  if (b.length < FRAME_HEADER || b[0] !== MAGIC || b[1] !== PROTO_VERSION || b[2] !== PKT.FRAME) return null
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const count = v.getUint16(8, true)
  if (b.length !== FRAME_HEADER + count * 3) return null
  return { dancer: b[3], frameId: b[4], last: (b[5] & FRAME_FLAG_LAST) !== 0, end: (b[5] & FRAME_FLAG_END) !== 0, start: v.getUint16(6, true), rgb: b.subarray(FRAME_HEADER) }
}
