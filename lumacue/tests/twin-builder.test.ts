import { describe, expect, it } from 'vitest'
import { MAX_PATHS, MAX_PATH_POINTS } from '@/lib/show/body'
import { TWIN_SYSTEM, aiCostumeToZones, validChat, validSketches, type AiCostume } from '@/lib/ai/twin'
import { parseKey } from '@/lib/ai/providers'
import { sketchSize } from '@/lib/ai/sketch-image'
import { draftProblem, editablePaths, mergeAiZones, withPaths, type DraftZone } from '@/lib/show/twin-draft'
import { addPointToPaths, undoPoint } from '@/components/costume/LineCanvas'
import { POST } from '@/app/api/ai/twin/route'

const line = (pts: [number, number][], side: 'front' | 'back' = 'front') => ({ side, points: pts.map(([x, y]) => ({ x, y })) })

describe('Claude’s costume → Costume setup zones', () => {
  it('keeps good segments, clamps numbers and drops bad pins and empty segments', () => {
    const c: AiCostume = {
      name: 'Suit',
      segments: [
        { name: ' Hat ', leds: 63.4, pin: 16, paths: [line([[38, 16], [62, 16]])] },
        { name: 'Belt', leds: 900, pin: 6, paths: [line([[38, 103], [62, 103]]), line([[62, 107], [38, 107]])] },  // GPIO 6 = flash chip
        { name: 'Shoe', leds: 0, pin: null, paths: [line([[-20, 250], [130, 195]], 'back')] },
        { name: 'Ghost', leds: 10, pin: 4, paths: [] },
      ],
    }
    const z = aiCostumeToZones(c)
    expect(z.map((x) => [x.id, x.name, x.leds, x.pin])).toEqual([['a', 'Hat', 63, 16], ['b', 'Belt', 300, undefined], ['c', 'Shoe', 1, undefined]])
    expect(z[2].paths[0]).toEqual({ side: 'back', points: [{ x: 0, y: 200 }, { x: 100, y: 195 }] })
    expect(z.every((x) => x.placement === 'custom')).toBe(true)
  })

  it('caps the segments at what one ESP32 costume takes', () => {
    const many: AiCostume = { name: 'x', segments: Array.from({ length: 30 }, (_, i) => ({ name: `S${i}`, leds: 5, pin: null, paths: [line([[10, 10], [20, 20]])] })) }
    expect(aiCostumeToZones(many)).toHaveLength(16)
  })
})

describe('Sketch → Twin draft', () => {
  const draft: DraftZone[] = [
    { id: 'hat1', name: 'Hat', leds: 63, placement: 'hat', pin: 16 },
    { id: 'belt1', name: 'Belt', leds: 58, placement: 'custom', pin: 13, paths: [line([[38, 103], [62, 103]])] },
  ]

  it('Claude’s segments keep the ids and pins of same-named ones, so cues stay', () => {
    const next = mergeAiZones(draft, [
      { id: 'a', name: 'hat', leds: 70, placement: 'custom', paths: [line([[40, 15], [60, 15]])] },
      { id: 'b', name: 'Glove left', leds: 12, placement: 'custom', paths: [line([[85, 110], [89, 116]])] },
      { id: 'c', name: 'Belt', leds: 58, placement: 'custom', pin: 14, paths: [line([[38, 103], [62, 103]])] },
    ])
    expect(next.map((z) => [z.id, z.name, z.pin])).toEqual([['hat1', 'hat', 16], [next[1].id, 'Glove left', undefined], ['belt1', 'Belt', 14]])
    expect(['hat1', 'belt1']).not.toContain(next[1].id)
  })

  it('a ready-made shape becomes editable lines; drawing makes it a drawn segment', () => {
    const lines = editablePaths(draft[0])
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.every((l) => l.side === 'front')).toBe(true)
    const drawn = withPaths(draft[0], [...lines, line([[50, 8], [50, 14]])])
    expect(drawn.placement).toBe('custom')
    expect(drawn.paths).toHaveLength(lines.length + 1)
  })

  it('says what’s missing before it can be used', () => {
    expect(draftProblem([])).toMatch(/at least one/)
    expect(draftProblem([{ id: 'x', name: 'Cape', leds: 10, placement: 'custom', paths: [] }])).toMatch(/Cape/)
    expect(draftProblem([{ ...draft[1], name: ' ' }])).toMatch(/name/)
    expect(draftProblem(draft)).toBeNull()
  })

  it('drawing: points join the last line on the same side; new line or other side starts one; limits hold', () => {
    let p = addPointToPaths([], 'front', { x: 1, y: 1 }, false)!
    p = addPointToPaths(p, 'front', { x: 2, y: 2 }, false)!
    p = addPointToPaths(p, 'back', { x: 3, y: 3 }, false)!
    p = addPointToPaths(p, 'back', { x: 4, y: 4 }, true)!
    expect(p.map((l) => [l.side, l.points.length])).toEqual([['front', 2], ['back', 1], ['back', 1]])
    expect(undoPoint(undoPoint(p)).map((l) => l.points.length)).toEqual([2])
    const full = Array.from({ length: MAX_PATHS }, () => line([[1, 1]]))
    expect(addPointToPaths(full, 'front', { x: 5, y: 5 }, true)).toBeNull()
    const long = [{ side: 'front' as const, points: Array.from({ length: MAX_PATH_POINTS }, () => ({ x: 1, y: 1 })) }]
    expect(addPointToPaths(long, 'front', { x: 5, y: 5 }, false)).toBeNull()
  })
})

describe('AI request checks', () => {
  it('accepts only sensible chats, sketches and keys', () => {
    expect(validChat([{ role: 'user', text: 'hi' }])).toEqual([{ role: 'user', text: 'hi' }])
    expect(validChat([{ role: 'assistant', text: 'hi' }])).toBeNull()                    // must start with the person
    expect(validChat([{ role: 'user', text: 'a' }, { role: 'assistant', text: 'b' }])).toBeNull() // and end with them
    expect(validChat([{ role: 'system', text: 'x' }])).toBeNull()
    expect(validSketches(undefined)).toEqual([])
    expect(validSketches([{ media_type: 'image/jpeg', data: 'QUJD' }])).toHaveLength(1)
    expect(validSketches([{ media_type: 'image/gif', data: 'QUJD' }])).toBeNull()
    expect(validSketches([{ media_type: 'image/png', data: 'not base64!' }])).toBeNull()
    expect(parseKey('')).toBe('')
    expect(parseKey(' sk-ant-api03-abcdefghijklmnopqrstuvwxyz ')).toEqual({ provider: 'anthropic', key: 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz' })
    expect(parseKey('hello')).toBeNull()
  })

  it('tells Claude the twin’s box, the left/right rule and the pin rule', () => {
    expect(TWIN_SYSTEM).toMatch(/100 wide × 200 tall/)
    expect(TWIN_SYSTEM).toMatch(/LEFT side is on the RIGHT/)
    expect(TWIN_SYSTEM).toMatch(/never invent pins/)
    expect(TWIN_SYSTEM).not.toMatch(/\d{4}-\d{2}-\d{2}/)   // no dates: the prompt stays cacheable
  })

  it('shrinks big sketches to 1568 px on the long side, never enlarges', () => {
    expect(sketchSize(4000, 3000)).toEqual({ w: 1568, h: 1176 })
    expect(sketchSize(800, 600)).toEqual({ w: 800, h: 600 })
  })

  it('the route answers only LumaCue on this computer and checks the key before calling anyone', async () => {
    const req = (headers: Record<string, string>, body: unknown) =>
      new Request('http://localhost:3000/api/ai/twin', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
    const ok = { host: 'localhost:3000', origin: 'http://localhost:3000' }
    expect((await POST(req({ host: 'evil.example', origin: 'http://evil.example' }, {}))).status).toBe(403)
    expect((await POST(req({ host: 'localhost:3000', origin: 'http://evil.example' }, {}))).status).toBe(403)
    const bad = await POST(req(ok, { key: 'nope', chat: [{ role: 'user', text: 'hi' }] }))
    expect(bad.status).toBe(400)
    expect((await bad.json()).error).toMatch(/doesn’t recognise/)
    expect((await POST(req(ok, { chat: [] }))).status).toBe(400)
    // Another service's key needs a model before anything is sent.
    const noModel = await POST(req(ok, { key: 'sk-proj-' + 'a'.repeat(40), chat: [{ role: 'user', text: 'hi' }] }))
    expect(noModel.status).toBe(400)
    expect((await noModel.json()).error).toMatch(/OpenAI.*model/)
  })
})

describe('LED strip pieces', () => {
  it('a dropped piece is centred where it lands, inside the box, in strip order', async () => {
    const { STRIP_PIECES, placePiece, PIECE_HALF_SIZE } = await import('@/lib/show/strip-pieces')
    const straight = STRIP_PIECES.find((p) => p.id === 'straight')!
    expect(placePiece(straight, { x: 50, y: 100 }, 'front')).toEqual({ side: 'front', points: [{ x: 50 - PIECE_HALF_SIZE, y: 100 }, { x: 50 + PIECE_HALF_SIZE, y: 100 }] })
    const ring = placePiece(STRIP_PIECES.find((p) => p.id === 'ring')!, { x: 2, y: 199 }, 'back')
    expect(ring.side).toBe('back')
    expect(ring.points.every((q) => q.x >= 0 && q.x <= 100 && q.y >= 0 && q.y <= 200)).toBe(true)
    expect(ring.points[0]).toEqual(ring.points[ring.points.length - 1])   // closed loop
    expect(new Set(STRIP_PIECES.map((p) => p.id)).size).toBe(STRIP_PIECES.length)
  })

  it('move stays inside, resize keeps the centre, rotate turns, mirror swaps sides', async () => {
    const { moveLine, scaleLine, rotateLine, mirrorLine, reverseLine, bbox } = await import('@/lib/show/strip-pieces')
    const l = line([[40, 100], [60, 100]])
    expect(moveLine(l, 5, -10).points).toEqual([{ x: 45, y: 90 }, { x: 65, y: 90 }])
    expect(moveLine(l, 80, 0).points).toEqual([{ x: 80, y: 100 }, { x: 100, y: 100 }])     // stops at the edge
    expect(scaleLine(l, 0.5).points).toEqual([{ x: 45, y: 100 }, { x: 55, y: 100 }])
    expect(bbox(scaleLine(l, 0.0001).points).maxX - bbox(scaleLine(l, 0.0001).points).minX).toBeCloseTo(1, 5)  // never vanishes
    expect(rotateLine(l, 90).points).toEqual([{ x: 50, y: 90 }, { x: 50, y: 110 }])
    expect(mirrorLine(line([[70, 30], [80, 40]])).points).toEqual([{ x: 30, y: 30 }, { x: 20, y: 40 }])
    expect(reverseLine(l).points[0]).toEqual({ x: 60, y: 100 })
  })

  it('finds the line under the pointer on the right side only', async () => {
    const { lineAt } = await import('@/lib/show/strip-pieces')
    const paths = [line([[10, 10], [30, 10]]), line([[10, 50], [30, 50]], 'back'), line([[10, 12], [30, 12]])]
    expect(lineAt(paths, 'front', { x: 20, y: 12.5 })).toBe(2)   // nearest
    expect(lineAt(paths, 'front', { x: 20, y: 50 })).toBe(-1)    // that one is on the back
    expect(lineAt(paths, 'back', { x: 20, y: 51 })).toBe(1)
  })
})
