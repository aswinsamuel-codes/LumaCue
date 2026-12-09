/**
 * Minimal ZIP writer (stored, no compression) for small text bundles such as
 * firmware sketches. Avoids pulling in a zip library for a few kilobytes.
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(data: Uint8Array) {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function dosDateTime(d: Date) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2)
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  return { time, date }
}

export function makeZip(files: { path: string; text: string }[], when = new Date()): Blob {
  const enc = new TextEncoder()
  const { time, date } = dosDateTime(when)
  const chunks: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0

  for (const f of files) {
    const name = enc.encode(f.path)
    const data = enc.encode(f.text)
    const crc = crc32(data)

    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)          // version needed
    local.setUint16(6, 0x0800, true)      // UTF-8 names
    local.setUint16(8, 0, true)           // stored
    local.setUint16(10, time, true)
    local.setUint16(12, date, true)
    local.setUint32(14, crc, true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, data.length, true)
    local.setUint16(26, name.length, true)
    local.setUint16(28, 0, true)
    chunks.push(new Uint8Array(local.buffer), name, data)

    const cd = new DataView(new ArrayBuffer(46))
    cd.setUint32(0, 0x02014b50, true)
    cd.setUint16(4, 20, true)
    cd.setUint16(6, 20, true)
    cd.setUint16(8, 0x0800, true)
    cd.setUint16(10, 0, true)
    cd.setUint16(12, time, true)
    cd.setUint16(14, date, true)
    cd.setUint32(16, crc, true)
    cd.setUint32(20, data.length, true)
    cd.setUint32(24, data.length, true)
    cd.setUint16(28, name.length, true)
    cd.setUint32(42, offset, true)        // other fields stay 0
    central.push(new Uint8Array(cd.buffer), name)

    offset += 30 + name.length + data.length
  }

  const cdSize = central.reduce((n, c) => n + c.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, cdSize, true)
  end.setUint32(16, offset, true)

  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)].map((c) => c.slice().buffer as ArrayBuffer), { type: 'application/zip' })
}

export interface ZipEntry { path: string; data: Uint8Array }

/** Limits for reading a zip someone picked: a firmware download is a few hundred kB. */
export const READ_LIMITS = { entries: 200, totalBytes: 20_000_000 }

async function inflateRaw(data: Uint8Array, size: number): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  const out = new Uint8Array(await new Response(stream).arrayBuffer())
  if (out.length !== size) throw new Error('A file in the zip is damaged.')
  return out
}

/**
 * Read a zip (stored or deflated entries, as LumaCue, macOS and Windows make
 * them) from its central directory. Folders are skipped. Throws with a
 * message for anything else: encrypted, zip64, damaged or too big.
 */
export async function readZip(bytes: Uint8Array): Promise<ZipEntry[]> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('That isn’t a zip file.')
  const count = v.getUint16(eocd + 10, true)
  let p = v.getUint32(eocd + 16, true)
  if (count > READ_LIMITS.entries) throw new Error('That zip has too many files to be a LumaCue firmware.')
  const dec = new TextDecoder()
  const out: ZipEntry[] = []
  let total = 0
  for (let n = 0; n < count; n++) {
    if (p + 46 > bytes.length || v.getUint32(p, true) !== 0x02014b50) throw new Error('The zip file is damaged.')
    const flags = v.getUint16(p + 8, true)
    const method = v.getUint16(p + 10, true)
    const csize = v.getUint32(p + 20, true)
    const size = v.getUint32(p + 24, true)
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true)
    const local = v.getUint32(p + 42, true)
    const path = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen))
    p += 46 + nameLen + extraLen + commentLen
    if (path.endsWith('/')) continue
    if (flags & 1) throw new Error('The zip is password-protected.')
    if (csize === 0xffffffff || size === 0xffffffff) throw new Error('That zip is too big to be a LumaCue firmware.')
    total += size
    if (total > READ_LIMITS.totalBytes) throw new Error('That zip is too big to be a LumaCue firmware.')
    if (local + 30 > bytes.length || v.getUint32(local, true) !== 0x04034b50) throw new Error('The zip file is damaged.')
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true)
    const raw = bytes.subarray(start, start + csize)
    if (raw.length !== csize) throw new Error('The zip file is cut short.')
    if (method === 0) out.push({ path, data: raw.slice() })
    else if (method === 8) out.push({ path, data: await inflateRaw(raw, size) })
    else throw new Error('The zip uses a compression LumaCue can’t read. Zip it again with the normal settings.')
  }
  return out
}
