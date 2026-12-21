import { isLocalHost, isSameOrigin } from '@/lib/wifi/guard'
import { checkItems, checkKeys, storeDb } from '@/lib/server/store-db'

/**
 * LumaCue's local database (lib/server/store-db.ts). Only LumaCue open on this computer may use it:
 * the request must be addressed to 127.0.0.1/localhost (no DNS rebinding), come from the page's own
 * origin (no other site), and carry X-LumaCue (a cross-site page can't add it without a preflight
 * this route never answers). Everything is a POST so the Origin header is always sent.
 *
 *   { op: 'load' }                                  → { id, items }
 *   { op: 'save', set: {k: v}, remove: [k] }        → { ok }
 *   { op: 'replace', items: {k: v}, source }        → { ok }   (the current contents are backed up first)
 *   { op: 'backup', items: {k: v}, source }         → { ok }   (a browser's own data, kept aside)
 */
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NO_STORE = { 'Cache-Control': 'no-store' }
const bad = (error: string, status = 400) => Response.json({ ok: false, error }, { status, headers: NO_STORE })

export async function POST(request: Request) {
  const host = request.headers.get('host')
  const site = request.headers.get('sec-fetch-site')
  if (!isLocalHost(host) || !isSameOrigin(request.headers.get('origin'), host) || request.headers.get('x-lumacue') !== '1' || (site && site !== 'same-origin')) {
    return new Response('Forbidden', { status: 403 })
  }
  let body: { op?: unknown; set?: unknown; remove?: unknown; items?: unknown; source?: unknown }
  try { body = await request.json() } catch { return bad('bad request') }
  const source = typeof body.source === 'string' ? body.source.slice(0, 200) : 'a browser'

  let db
  try { db = storeDb() } catch (e) { return bad(`LumaCue's database could not be opened: ${(e as Error).message}`, 500) }

  switch (body.op) {
    case 'load':
      return Response.json({ ok: true, id: db.id, items: db.load() }, { headers: NO_STORE })
    case 'save': {
      const set = body.set ?? {}, remove = body.remove ?? []
      const err = checkItems(set) ?? checkKeys(remove)
      if (err) return bad(err)
      db.save(set as Record<string, string>, remove as string[])
      return Response.json({ ok: true }, { headers: NO_STORE })
    }
    case 'replace':
    case 'backup': {
      const err = checkItems(body.items)
      if (err) return bad(err)
      if (body.op === 'replace') db.replace(body.items as Record<string, string>, source)
      else db.backup(source, body.items as Record<string, string>)
      return Response.json({ ok: true }, { headers: NO_STORE })
    }
    default:
      return bad('unknown op')
  }
}
