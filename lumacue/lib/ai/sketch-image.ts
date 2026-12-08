/**
 * A sketch or photo for Claude to read (browser only): longest side at most
 * 1568 px (larger gains nothing for the model), JPEG on white paper.
 */
import { MAX_SKETCH_B64, type Sketch } from '@/lib/ai/twin'

export const SKETCH_MAX_SIDE = 1568
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024

export function sketchSize(w: number, h: number, maxSide = SKETCH_MAX_SIDE) {
  const k = Math.min(1, maxSide / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

export async function sketchFromFile(file: File): Promise<Sketch & { name: string; url: string }> {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name}: choose a picture (JPG, PNG or WebP).`)
  if (file.size > MAX_UPLOAD_BYTES) throw new Error(`${file.name} is over 25 MB.`)
  const src = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error(`${file.name} couldn’t be opened.`))
      i.src = src
    })
    const { w, h } = sketchSize(img.naturalWidth, img.naturalHeight)
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const ctx = c.getContext('2d')
    if (!ctx) throw new Error('This browser can’t resize pictures.')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    const url = c.toDataURL('image/jpeg', 0.85)
    const data = url.slice(url.indexOf(',') + 1)
    if (data.length > MAX_SKETCH_B64) throw new Error(`${file.name} is still too big after shrinking it.`)
    return { media_type: 'image/jpeg', data, name: file.name, url }
  } finally {
    URL.revokeObjectURL(src)
  }
}
