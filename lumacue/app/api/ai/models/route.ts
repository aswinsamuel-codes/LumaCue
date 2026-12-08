import Anthropic from '@anthropic-ai/sdk'
import { isLocalHost, isSameOrigin } from '@/lib/wifi/guard'
import { AI_MODEL } from '@/lib/ai/twin'
import { PROVIDERS, parseKey, suggestModel } from '@/lib/ai/providers'
import { AiError, listModels } from '@/lib/ai/other-providers'

/**
 * Check an API key and list the models it can use (👤 My profile).
 *   POST { key } → { provider, models, suggested } | { error }
 * Free: only the services' model lists are read, no AI is asked anything.
 * The key is used for this one request and never stored or logged here.
 */
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(request: Request) {
  const host = request.headers.get('host')
  if (!isLocalHost(host) || !isSameOrigin(request.headers.get('origin'), host)) return new Response('Forbidden', { status: 403 })
  if (Number(request.headers.get('content-length') ?? 0) > 4096) return Response.json({ error: 'bad request' }, { status: 413 })

  let body: { key?: unknown }
  try { body = await request.json() } catch { return Response.json({ error: 'bad request' }, { status: 400 }) }
  const parsed = parseKey(body.key)
  if (parsed === null) {
    return Response.json({ error: `LumaCue doesn’t recognise that key. It reads keys from ${Object.values(PROVIDERS).map((p) => `${p.label} (${p.looks})`).join(', ')}.` }, { status: 400 })
  }

  const noStore = { headers: { 'Cache-Control': 'no-store' } }
  if (parsed === '' || parsed.provider === 'anthropic') {
    // LumaCue's Claude requests use one tested model; listing checks the key (or this computer's sign-in).
    const client = parsed ? new Anthropic({ apiKey: parsed.key, maxRetries: 0, timeout: 20_000 }) : new Anthropic({ maxRetries: 0, timeout: 20_000 })
    try {
      await client.models.list({ limit: 1 })
      return Response.json({ provider: 'anthropic', models: [AI_MODEL], suggested: AI_MODEL }, noStore)
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) return Response.json({ error: parsed ? 'Anthropic didn’t accept that API key.' : 'This computer isn’t signed in: run `ant auth login`, or paste a key.' }, { status: 401 })
      if (err instanceof Anthropic.APIConnectionError) return Response.json({ error: 'Couldn’t reach Anthropic. Is this computer online?' }, { status: 503 })
      if (err instanceof Anthropic.APIError) return Response.json({ error: `Anthropic error ${err.status ?? ''}. Try again.` }, { status: 502 })
      if (err instanceof Error && /credentials|apiKey|authToken/i.test(err.message)) {
        return Response.json({ error: 'This computer isn’t signed in: run `ant auth login`, or paste a key.' }, { status: 401 })
      }
      return Response.json({ error: 'Couldn’t check the key.' }, { status: 500 })
    }
  }

  try {
    const models = await listModels(parsed.provider, parsed.key)
    if (!models.length) return Response.json({ error: `${PROVIDERS[parsed.provider].label} lists no models for this key that can read pictures.` }, { status: 404 })
    return Response.json({ provider: parsed.provider, models, suggested: suggestModel(parsed.provider, models) }, noStore)
  } catch (err) {
    if (err instanceof AiError) return Response.json({ error: err.message }, { status: err.status })
    return Response.json({ error: 'Couldn’t check the key.' }, { status: 500 })
  }
}
