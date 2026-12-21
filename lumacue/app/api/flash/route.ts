import { isLocalHost, isSameOrigin } from '@/lib/wifi/guard'
import { ALLOWED_FILES, MAX_FILE_BYTES, flashCostume, flashCostumeOverWifi, flasherStatus, sketchDancerId, sketchWifiPassword } from '@/lib/flash/flasher'
import { wifiBase } from '@/lib/wifi/wifi-base'
import { wifiLinkEnabled } from '@/lib/wifi/guard'
import type { FlashEvent } from '@/lib/flash/flasher'

/**
 * Flash a costume from Show Studio (see lib/flash/flasher.ts).
 *   GET  → { ready, cli, core, fastled, ports: [{ address, label, chip }], problems, busy }
 *   POST → { port, files: [{ path, text }] } → NDJSON stream of progress events
 *   POST → { wifi: true, files } → the same, sent over Wi-Fi to that dancer's costume (it must be
 *          online in Show Mode, not running a show, with firmware that has Wi-Fi updates)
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
  return Response.json({ ...(await flasherStatus()), wifi: wifiCostumes() }, { headers: { 'Cache-Control': 'no-store' } })
}

/** Costumes Show Mode's Wi-Fi link hears now, or undefined when the link is off here. */
function wifiCostumes() {
  if (!wifiLinkEnabled()) return undefined
  const base = wifiBase()
  return { open: base.isOpen(), costumes: base.list().map((c) => ({ dancer: c.dancer, ip: c.ip, state: c.state, online: c.online, kind: c.kind })) }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Waits up to ~45 s for the dancer to say hello again after restarting (nudging it to find LumaCue). */
async function waitBack(dancer: number, ip: string) {
  const base = wifiBase()
  await sleep(3000)
  for (let i = 0; i < 42; i++) {
    const c = base.list().find((x) => x.dancer === dancer)
    if (c && c.ageMs < 1500) return true
    if (i % 3 === 0) base.discover(c?.ip ?? ip)
    await sleep(1000)
  }
  return false
}

function ndjson(run: (emit: (e: FlashEvent) => void) => Promise<void>) {
  const enc = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: FlashEvent) => { try { controller.enqueue(enc.encode(JSON.stringify(e) + '\n')) } catch { /* page closed; keep flashing */ } }
      await run(emit)
      try { controller.close() } catch { /* closed */ }
    },
  })
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  const no = refuse(request, true)
  if (no) return no
  let body: { port?: unknown; files?: unknown; wifi?: unknown }
  try { body = await request.json() } catch { return Response.json({ error: 'bad request' }, { status: 400 }) }
  const files = Array.isArray(body.files) ? body.files : []
  const ok = files.length > 0 && files.every((f: unknown) => {
    const x = f as { path?: unknown; text?: unknown }
    return typeof x.path === 'string' && ALLOWED_FILES.test(x.path) && typeof x.text === 'string' && x.text.length <= MAX_FILE_BYTES
  }) && files.some((f: { path: string }) => f.path === 'costume/costume.ino')
  if (!ok) return Response.json({ error: 'Send the costume sketch: costume/costume.ino and costume/lumacue_protocol.h' }, { status: 400 })
  if (body.wifi === true) {
    // Only a costume Show Mode hears right now (never an arbitrary address), and never mid-show.
    const ino = (files as { path: string; text: string }[]).find((f) => f.path === 'costume/costume.ino')!.text
    const dancer = sketchDancerId(ino)
    const password = sketchWifiPassword(ino)
    if (!dancer) return Response.json({ error: 'This firmware has no dancer number.' }, { status: 400 })
    if (!password) return Response.json({ error: 'Flashing over Wi-Fi needs a hotspot with a password (it protects the update).' }, { status: 400 })
    const status = await flasherStatus()
    const toolsMissing = status.problems.filter((p) => !/USB ports/.test(p))
    if (toolsMissing.length) return Response.json({ error: toolsMissing.join(' ') }, { status: 503 })
    if (status.busy) return Response.json({ error: 'Another board is being flashed. Wait for it to finish.' }, { status: 409 })
    const base = wifiBase()
    if (!wifiLinkEnabled() || !base.isOpen()) return Response.json({ error: 'Press CONNECT WI-FI in Show Mode first, so LumaCue can see the costumes.' }, { status: 409 })
    const c = base.list().find((x) => x.dancer === dancer && x.online)
    if (!c) return Response.json({ error: `Dancer ${dancer} isn't online over Wi-Fi. Switch the costume on and wait for it in Show Mode.` }, { status: 409 })
    if (c.kind === 'studio') return Response.json({ error: `Dancer ${dancer} runs LED Dance Studio's firmware, which has no Wi-Fi updates. Flash it by USB.` }, { status: 409 })
    if (c.state === 'running') return Response.json({ error: `Dancer ${dancer} is playing the show. BLACKOUT first, then update.` }, { status: 409 })
    return ndjson((emit) => flashCostumeOverWifi(files as { path: string; text: string }[], c.ip, password, dancer, emit, () => waitBack(dancer, c.ip)))
  }

  // Only a USB port arduino-cli lists right now (never an arbitrary path).
  const status = await flasherStatus()
  if (!status.ready) return Response.json({ error: status.problems.join(' ') }, { status: 503 })
  if (status.busy) return Response.json({ error: 'Another board is being flashed. Wait for it to finish.' }, { status: 409 })
  const port = status.ports.find((p) => p.address === body.port)
  if (!port) return Response.json({ error: 'That USB port isn\'t connected any more. Refresh the port list.' }, { status: 400 })

  return ndjson((emit) => flashCostume(files as { path: string; text: string }[], port.address, emit))
}
