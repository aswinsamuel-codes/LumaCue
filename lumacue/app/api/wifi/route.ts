import { wifiBase } from '@/lib/wifi/wifi-base'
import { isLocalHost, isSameOrigin, WIFI_COMMANDS, wifiLinkEnabled } from '@/lib/wifi/guard'

/**
 * Show Mode's Wi-Fi link: this server is the base station on the show router.
 *   GET  → event stream: `line` events (what a base station prints) and
 *          `costumes` events (who is online), until the page closes it.
 *   POST → { action: 'open' | 'close', showLengthMs } or { command: 'ARM' | 'START' | … , showLengthMs }
 *          or { live: { [dancer]: base64 R,G,B } } (Show Studio's live preview) or { liveEnd: true }
 * Only Show Studio open on this computer may use it (see lib/wifi/guard.ts).
 */
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MAX_LIVE_LEDS = 2000

function refuse(request: Request, needOrigin: boolean) {
  if (!wifiLinkEnabled()) return new Response('Wi-Fi link is off here (LUMACUE_WIFI=off)', { status: 503 })
  const host = request.headers.get('host')
  if (!isLocalHost(host)) return new Response('Forbidden', { status: 403 })
  if (needOrigin && !isSameOrigin(request.headers.get('origin'), host)) return new Response('Forbidden', { status: 403 })
  return null
}

export async function GET(request: Request) {
  const no = refuse(request, false)
  if (no) return no
  const base = wifiBase()
  const enc = new TextEncoder()
  let stop = () => {}
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: string) => {
        try { controller.enqueue(enc.encode(`event: ${event}\ndata: ${data}\n\n`)) } catch { stop() }
      }
      const unsub = base.subscribe((line) => send('line', JSON.stringify(line)))
      const list = () => send('costumes', JSON.stringify({ open: base.isOpen(), costumes: base.list() }))
      list()
      const timer = setInterval(list, 500)
      stop = () => { unsub(); clearInterval(timer) }
      request.signal.addEventListener('abort', () => { stop(); try { controller.close() } catch { /* closed */ } })
    },
    cancel() { stop() },
  })
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' } })
}

export async function POST(request: Request) {
  const no = refuse(request, true)
  if (no) return no
  let body: { action?: unknown; command?: unknown; showLengthMs?: unknown; live?: unknown; liveEnd?: unknown }
  try { body = await request.json() } catch { return Response.json({ error: 'bad request' }, { status: 400 }) }
  const base = wifiBase()
  const len = typeof body.showLengthMs === 'number' ? body.showLengthMs : NaN
  try {
    if (body.action === 'open') {
      await base.open(len)
      return Response.json({ ok: true })
    }
    if (body.action === 'close') {
      await base.close()
      return Response.json({ ok: true })
    }
    if (body.live && typeof body.live === 'object') {
      if (!base.isOpen()) return Response.json({ error: 'Wi-Fi link not open' }, { status: 409 })
      const frames = new Map<number, Uint8Array>()
      for (const [k, v] of Object.entries(body.live as Record<string, unknown>)) {
        const dancer = Number(k)
        if (!Number.isInteger(dancer) || dancer < 1 || dancer > 255 || typeof v !== 'string' || v.length > 8000) continue
        const rgb = new Uint8Array(Buffer.from(v, 'base64'))
        if (rgb.length % 3 === 0 && rgb.length <= MAX_LIVE_LEDS * 3) frames.set(dancer, rgb)
      }
      base.liveFrame(frames)
      return Response.json({ ok: true })
    }
    if (body.liveEnd === true) {
      await base.liveEnd()
      return Response.json({ ok: true })
    }
    if (typeof body.command === 'string' && WIFI_COMMANDS.test(body.command)) {
      if (!base.isOpen()) return Response.json({ error: 'Wi-Fi link not open' }, { status: 409 })
      base.setShowLength(len)
      await base.command(body.command)
      return Response.json({ ok: true })
    }
    return Response.json({ error: 'unknown request' }, { status: 400 })
  } catch (e) {
    const msg = (e as Error).message
    const hint = /EADDRINUSE/.test(msg) ? ' (UDP port 4211 is in use: is another LumaCue open?)' : ''
    return Response.json({ error: msg + hint }, { status: 500 })
  }
}
