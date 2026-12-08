import { isLocalHost, isSameOrigin } from '@/lib/wifi/guard'
import { resetBanner, resetCodes } from '@/lib/auth/recovery'

/**
 * "Forgot access code?" (see lib/auth/recovery.ts).
 *   POST { action: 'start', name } → prints a reset code in the server's terminal → { ok: true }
 *   POST { action: 'check', name, code } → { ok, reason? }
 * Only LumaCue open on this computer may use it.
 */
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(request: Request) {
  const host = request.headers.get('host')
  if (!isLocalHost(host) || !isSameOrigin(request.headers.get('origin'), host)) return new Response('Forbidden', { status: 403 })
  let body: { action?: unknown; name?: unknown; code?: unknown }
  try { body = await request.json() } catch { return Response.json({ ok: false, error: 'bad request' }, { status: 400 }) }
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 32).replace(/[^\p{L}\p{N} ._'-]/gu, '?') : ''
  if (!name) return Response.json({ ok: false, error: 'bad request' }, { status: 400 })
  if (body.action === 'start') {
    console.log(resetBanner(name, resetCodes.start(name)))
    return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  }
  if (body.action === 'check' && typeof body.code === 'string' && body.code.length <= 32) {
    return Response.json(resetCodes.check(body.code, name), { headers: { 'Cache-Control': 'no-store' } })
  }
  return Response.json({ ok: false, error: 'bad request' }, { status: 400 })
}
