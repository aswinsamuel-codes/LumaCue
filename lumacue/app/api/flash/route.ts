import { isLocalHost, isSameOrigin } from '@/lib/wifi/guard'
import { ALLOWED_FILES, MAX_FILE_BYTES, flashCostume, flasherStatus } from '@/lib/flash/flasher'
import type { FlashEvent } from '@/lib/flash/flasher'

/**
 * Flash a costume from Show Studio (see lib/flash/flasher.ts).
 *   GET  → { ready, cli, core, fastled, ports: [{ address, label, chip }], problems, busy }
 *   POST → { port, files: [{ path, text }] } → NDJSON stream of progress events
 * Only Show Studio open on this computer may use it, like /api/wifi.
 * LUMACUE_FLASH=off turns it off (the Docker image has no USB).
 */
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function refuse(request: Request, needOrigin: boolean) {
  if (process.env.LUMACUE_FLASH === 'off') return new Response('Flashing is off here (LUMACUE_FLASH=off)', { status: 503 })
  const host = request.headers.get('host')
  if (!isLocalHost(host)) return new Response('Forbidden', { status: 403 })
  if (needOrigin && !isSameOrigin(request.headers.get('origin'), host)) return new Response('Forbidden', { status: 403 })
  return null
}

export async function GET(request: Request) {
  const no = refuse(request, false)
  if (no) return no
  return Response.json(await flasherStatus(), { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  const no = refuse(request, true)
  if (no) return no
  let body: { port?: unknown; files?: unknown }
  try { body = await request.json() } catch { return Response.json({ error: 'bad request' }, { status: 400 }) }
  const files = Array.isArray(body.files) ? body.files : []
  const ok = files.length > 0 && files.every((f: unknown) => {
    const x = f as { path?: unknown; text?: unknown }
    return typeof x.path === 'string' && ALLOWED_FILES.test(x.path) && typeof x.text === 'string' && x.text.length <= MAX_FILE_BYTES
  }) && files.some((f: { path: string }) => f.path === 'costume/costume.ino')
  if (!ok) return Response.json({ error: 'Send the costume sketch: costume/costume.ino and costume/lumacue_protocol.h' }, { status: 400 })
  // Only a USB port arduino-cli lists right now (never an arbitrary path).
  const status = await flasherStatus()
  if (!status.ready) return Response.json({ error: status.problems.join(' ') }, { status: 503 })
  if (status.busy) return Response.json({ error: 'Another board is being flashed. Wait for it to finish.' }, { status: 409 })
  const port = status.ports.find((p) => p.address === body.port)
  if (!port) return Response.json({ error: 'That USB port isn\'t connected any more. Refresh the port list.' }, { status: 400 })

  const enc = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: FlashEvent) => { try { controller.enqueue(enc.encode(JSON.stringify(e) + '\n')) } catch { /* page closed; keep flashing */ } }
      await flashCostume(files as { path: string; text: string }[], port.address, emit)
      try { controller.close() } catch { /* closed */ }
    },
  })
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' } })
}
