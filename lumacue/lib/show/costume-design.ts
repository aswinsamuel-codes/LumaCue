/**
 * Costume design files and pictures: share a whole costume (segments, LED
 * lines, counts, pins, brightness and the design pictures) as one file, and
 * shrink an uploaded sketch or photo to a size the browser can keep.
 */
import { parseCostume } from '@/lib/show/model'
import type { SavedCostume } from '@/lib/show/model'
import { validDesignImage } from '@/store/useDesignStore'
import type { CostumeDesign } from '@/store/useDesignStore'

export const DESIGN_FILE_KIND = 'lumacue-costume'
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
/** Pictures are kept at most this tall (and half as wide): the twin is 100 × 200 units. */
export const DESIGN_MAX_H = 640

export interface DesignFile {
  costume: SavedCostume
  design: CostumeDesign
  name?: string
}

/** The design file's JSON. */
export function designFileJson(name: string, costume: SavedCostume, design: CostumeDesign) {
  return JSON.stringify({ kind: DESIGN_FILE_KIND, version: 1, name, costume, design: { front: design.front, back: design.back } }, null, 2)
}

/**
 * Reads a costume design file, or the costume inside a saved show file
 * (.lumacue.json), so either can be used to bring in a design.
 */
export function parseDesignFile(text: string): { ok: true; file: DesignFile } | { ok: false; error: string } {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { return { ok: false, error: 'This file isn\'t a LumaCue costume design or show file (not JSON).' } }
  const r = (raw ?? {}) as Record<string, unknown>
  const costumeRaw = r.kind === DESIGN_FILE_KIND || r.clips !== undefined ? r.costume : r
  const costume = parseCostume(costumeRaw)
  if (!costume) return { ok: false, error: 'No costume setup found in this file (export one with "Export design" in Costume setup).' }
  const d = (r.design ?? {}) as Record<string, unknown>
  return {
    ok: true,
    file: {
      costume,
      design: { front: validDesignImage(d.front), back: validDesignImage(d.back) },
      name: typeof r.name === 'string' ? r.name.slice(0, 60) : undefined,
    },
  }
}

/** Size to keep a w × h picture at: no taller than DESIGN_MAX_H, no wider than half that, never enlarged. */
export function fitSize(w: number, h: number, maxH = DESIGN_MAX_H) {
  const k = Math.min(1, maxH / h, maxH / 2 / w)
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

/** An uploaded sketch or photo as a small JPEG data URL (browser only). */
export async function designImageFromFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a picture (JPG, PNG or WebP) of the costume.')
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('That picture is over 20 MB. Use a smaller one.')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error('That picture couldn\'t be opened.'))
      i.src = url
    })
    const { w, h } = fitSize(img.naturalWidth, img.naturalHeight)
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const ctx = c.getContext('2d')
    if (!ctx) throw new Error('This browser can\'t resize pictures.')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)  // transparent PNGs: white paper, like a sketch
    ctx.drawImage(img, 0, 0, w, h)
    const data = c.toDataURL('image/jpeg', 0.82)
    if (!validDesignImage(data)) throw new Error('That picture is still too big after shrinking it.')
    return data
  } finally {
    URL.revokeObjectURL(url)
  }
}
