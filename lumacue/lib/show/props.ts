import type { Pt, StripPath } from '@/lib/show/body'
import type { PropSetup } from '@/lib/show/model'

/**
 * Ready-made props: boards with LED lines on their edges, each with its own
 * ESP32. Lines are in the same 100 × 200 front-view box as a costume, in strip
 * order. LED counts and pins are first guesses: set the real ones in Costume
 * setup (they are kept per performer).
 *
 * The Karunya logo is traced from a photo of the cut-outs (pixels of a
 * 576 × 1024 photo, mapped into the box); the 40 is drawn as block digits.
 */

const K = 96 / 360 // logo photo: x 100…460 px → 2…98
const photo = (pts: [number, number][]): Pt[] =>
  pts.map(([x, y]) => ({ x: Math.round((2 + (x - 100) * K) * 10) / 10, y: Math.round((60 + (y - 425) * K) * 10) / 10 }))
const front = (points: Pt[]): StripPath[] => [{ side: 'front', points }]

/** A gear outline: `teeth` square teeth round a circle (photo pixels). */
function gear(cx: number, cy: number, rOut: number, rIn: number, teeth: number): [number, number][] {
  const out: [number, number][] = []
  for (let t = 0; t < teeth; t++) {
    const a = (t / teeth) * Math.PI * 2 - Math.PI / 2
    const w = Math.PI / teeth / 2 // half a tooth
    // Root, tooth corner, tooth corner; the next tooth's root closes the gap.
    for (const [r, da] of [[rIn, -w * 2], [rOut, -w], [rOut, w]] as [number, number][]) {
      out.push([cx + r * Math.cos(a + da), cy + r * Math.sin(a + da)])
    }
  }
  out.push(out[0])
  return out
}

function ellipse(cx: number, cy: number, rx: number, ry: number, segments = 32): Pt[] {
  // Starts at the bottom, where the data wire usually comes in.
  return Array.from({ length: segments + 1 }, (_, i) => {
    const a = Math.PI / 2 + (i / segments) * Math.PI * 2
    return { x: Math.round((cx + rx * Math.cos(a)) * 10) / 10, y: Math.round((cy + ry * Math.sin(a)) * 10) / 10 }
  })
}

/** The flame's edge (photo pixels), shrunk towards its middle for the inner layers. */
const FLAME: [number, number][] = [
  [385, 582], [361, 578], [347, 561], [345, 536], [352, 516], [358, 503], [369, 520], [380, 499], [388, 485],
  [396, 505], [403, 514], [411, 498], [419, 519], [426, 540], [424, 561], [412, 577], [385, 582],
]
const flameLayer = (k: number): [number, number][] => FLAME.map(([x, y]) => [386 + (x - 386) * k, 548 + (y - 548) * k])

const zone = (id: string, name: string, leds: number, pin: number, paths: StripPath[]): PropSetup['zones'][number] =>
  ({ id, name, leds, placement: 'custom', paths, pin })

export const LOGO_PROP: PropSetup = {
  kind: 'logo',
  name: 'Karunya logo',
  zones: [
    // The flame: four nested layers of strip, outer edge (Fire 1) to the core (Fire 4), each on its own pin,
    // so a glow can roll through them like a wave (the Fire wave animation).
    zone('lg-fire1', 'Fire 1 (outer)', 70, 18, front(photo(flameLayer(1)))),
    zone('lg-fire2-line', 'Fire 2', 55, 19, front(photo(flameLayer(0.74)))),
    zone('lg-fire3-line', 'Fire 3', 40, 23, front(photo(flameLayer(0.5)))),
    zone('lg-fire4-line', 'Fire 4 (core)', 25, 25, front(photo(flameLayer(0.27)))),
    // The stem going down from the hand.
    zone('lg-stem', 'Stem', 30, 22, front(photo([[375, 670], [378, 720], [410, 718], [408, 678], [375, 670]]))),
    // The pointing hand (without the stem).
    zone('lg-hand', 'Hand', 80, 21, front(photo([
      [252, 640], [300, 618], [350, 612], [355, 595], [420, 592], [425, 606], [440, 612], [448, 622], [445, 638],
      [455, 650], [448, 665], [420, 672], [408, 678], [375, 670], [300, 662], [285, 666], [252, 640],
    ]))),
    zone('lg-gear', 'Gear', 60, 17, front(photo(gear(268, 516, 46, 35, 10)))),
    // The head: top bar, round back of the head, face profile, the point at the bottom, then the inner curve round the gear.
    zone('lg-head', 'Head', 120, 16, front(photo([
      [430, 428], [340, 429], [250, 431], [205, 442], [165, 468], [138, 503], [118, 543], [104, 567],
      [126, 573], [128, 590], [117, 601], [131, 612], [122, 623], [133, 632], [125, 641], [141, 660], [174, 668],
      [181, 716], [240, 657], [300, 598], [245, 590], [214, 570], [202, 532], [216, 496], [250, 472], [330, 470], [396, 470], [430, 428],
    ]))),
  ],
}

export const FORTY_PROP: PropSetup = {
  kind: 'forty',
  name: '40',
  zones: [
    // Block "4": outside edge, then the triangle hole inside it.
    zone('f40-4-out', '4 outer border', 110, 16, front([
      { x: 33, y: 140 }, { x: 33, y: 121 }, { x: 4, y: 121 }, { x: 4, y: 110 }, { x: 31, y: 60 }, { x: 44, y: 60 },
      { x: 44, y: 110 }, { x: 48, y: 110 }, { x: 48, y: 121 }, { x: 44, y: 121 }, { x: 44, y: 140 }, { x: 33, y: 140 },
    ])),
    zone('f40-4-in', '4 inner border', 40, 17, front([{ x: 33, y: 110 }, { x: 33, y: 80 }, { x: 17, y: 110 }, { x: 33, y: 110 }])),
    zone('f40-0-out', '0 outer border', 120, 18, front(ellipse(75, 100, 22, 40))),
    zone('f40-0-in', '0 inner border', 90, 19, front(ellipse(75, 100, 11, 28))),
  ],
}

export const PROP_TEMPLATES: PropSetup[] = [LOGO_PROP, FORTY_PROP]

/** A segment drawn on the board (an inner fire layer), not the edge of a cut-out. */
export const isPropLine = (id: string) => id.endsWith('-line')

/** The board's outline: each edge segment's first line is the edge of its cut-out (holes included). */
export const boardEdges = (zones: { id: string; paths?: StripPath[] }[]): StripPath[] =>
  zones.flatMap((z) => (!isPropLine(z.id) && z.paths?.[0] && z.paths[0].side === 'front' ? [z.paths[0]] : []))

/**
 * The prop's board, in figure units: its edges filled dark (holes left open),
 * like the silhouette under a costume's LEDs.
 */
export function drawPropBoard(ctx: CanvasRenderingContext2D, zones: { id: string; paths?: StripPath[] }[]) {
  ctx.save()
  ctx.beginPath()
  for (const p of boardEdges(zones)) {
    if (!p.points.length) continue
    ctx.moveTo(p.points[0].x, p.points[0].y)
    for (const q of p.points.slice(1)) ctx.lineTo(q.x, q.y)
    ctx.closePath()
  }
  ctx.fillStyle = '#17151f'
  ctx.fill('evenodd')
  ctx.strokeStyle = '#2c2838'
  ctx.lineWidth = 0.8
  ctx.stroke()
  ctx.restore()
}
