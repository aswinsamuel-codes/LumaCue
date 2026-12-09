import { describe, expect, it } from 'vitest'
import { makeZip, readZip } from '@/lib/zip'
import { firmwareFromZip } from '@/lib/flash/firmware-file'

const INO = `#include "lumacue_protocol.h"
const uint8_t     DANCER_ID     = 2;          // shown in Show Mode
constexpr uint8_t  NUM_ZONES = 3;
constexpr uint16_t ZONE_LEDS[NUM_ZONES] = { 63, 148, 34 };
constexpr uint8_t  ZONE_PINS[NUM_ZONES] = { 16, 18, 27 };
const char* const  ZONE_NAMES[NUM_ZONES] = { "Hat", "Body left", "Shoe left" };
`

const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer())

/** A zip with one deflated entry, as macOS "Compress" makes them. */
async function deflatedZip(path: string, text: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(text)
  const comp = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
  const stored = await bytes(makeZip([{ path, text }]))
  // Same layout as the stored zip, with method 8 and the compressed bytes swapped in.
  const name = new TextEncoder().encode(path)
  const out = new Uint8Array(stored.length - data.length + comp.length)
  out.set(stored.subarray(0, 30 + name.length)); out.set(comp, 30 + name.length)
  out.set(stored.subarray(30 + name.length + data.length), 30 + name.length + comp.length)
  const v = new DataView(out.buffer)
  v.setUint16(8, 8, true); v.setUint32(18, comp.length, true)
  const cd = 30 + name.length + comp.length
  v.setUint16(cd + 10, 8, true); v.setUint32(cd + 20, comp.length, true)
  v.setUint32(out.length - 22 + 16, cd, true)
  return out
}

describe('flash a firmware someone downloaded', () => {
  it('reads LumaCue’s own zips and finds the costume sketch inside its folder', async () => {
    const zip = await bytes(makeZip([
      { path: 'show_esp32_dancer2/README.txt', text: 'hi' },
      { path: 'show_esp32_dancer2/base/base.ino', text: 'base' },
      { path: 'show_esp32_dancer2/costume/costume.ino', text: INO },
      { path: 'show_esp32_dancer2/costume/lumacue_protocol.h', text: '#pragma once' },
    ]))
    const fw = firmwareFromZip(await readZip(zip))
    if ('error' in fw) throw new Error(fw.error)
    expect(fw.dancerId).toBe(2)
    expect(fw.leds).toBe(245)
    expect(fw.segments).toEqual([{ name: 'Hat', leds: 63, pin: 16 }, { name: 'Body left', leds: 148, pin: 18 }, { name: 'Shoe left', leds: 34, pin: 27 }])
    expect(fw.files.map((f) => f.path)).toEqual(['costume/costume.ino', 'costume/lumacue_protocol.h'])   // what /api/flash accepts
  })

  it('reads deflated zips too', async () => {
    const entries = await readZip(await deflatedZip('costume/costume.ino', INO))
    expect(new TextDecoder().decode(entries[0].data)).toBe(INO)
  })

  it('says what is wrong with other files', async () => {
    await expect(readZip(new TextEncoder().encode('not a zip at all, just text'))).rejects.toThrow(/isn’t a zip/)
    const nano = firmwareFromZip(await readZip(await bytes(makeZip([{ path: 'x/test_costume/test_costume.ino', text: '' }]))))
    expect(nano).toEqual({ error: expect.stringMatching(/Nano/) })
    const noHeader = firmwareFromZip(await readZip(await bytes(makeZip([{ path: 'costume/costume.ino', text: INO }]))))
    expect(noHeader).toEqual({ error: expect.stringMatching(/lumacue_protocol\.h/) })
    const other = firmwareFromZip(await readZip(await bytes(makeZip([{ path: 'costume/costume.ino', text: 'void setup(){}' }, { path: 'costume/lumacue_protocol.h', text: '' }]))))
    expect(other).toEqual({ error: expect.stringMatching(/doesn’t look like/) })
  })
})
