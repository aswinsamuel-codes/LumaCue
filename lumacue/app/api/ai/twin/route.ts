import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import { isLocalHost, isSameOrigin } from '@/lib/wifi/guard'
import { parseCostume } from '@/lib/show/model'
import { AI_MODEL, TWIN_JSON_SHAPE, TWIN_SYSTEM, validChat, validSketches, type AiReply } from '@/lib/ai/twin'
import { PROVIDERS, parseKey, validModel } from '@/lib/ai/providers'
import { AiError, askOther, jsonIn, type Turn } from '@/lib/ai/other-providers'

/**
 * Sketch → digital twin (see lib/ai/twin.ts).
 *   POST { key?, model?, sketches?: [{ media_type, data }], chat: [{ role, text }], draft?: { zones } }
 *     → { reply, costume } | { error }
 * The key is the person's own API key from 👤 My profile, used for this one
 * request and never stored or logged here. Its prefix says which service it
 * belongs to (lib/ai/providers): Anthropic goes through its SDK with structured
 * output; OpenAI, Google, OpenRouter, Groq and xAI through their REST APIs,
 * with the answer checked against the same schema. Empty key: this computer's
 * own Claude credentials (ANTHROPIC_API_KEY or `ant auth login`).
 * Only LumaCue open on this computer may call it.
 */
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 300

const Point = z.object({ x: z.number(), y: z.number() })
const Path = z.object({ side: z.enum(['front', 'back']), points: z.array(Point) })
const Segment = z.object({ name: z.string(), leds: z.number(), pin: z.number().nullable(), paths: z.array(Path) })
const Reply = z.object({
  reply: z.string(),
  costume: z.object({ name: z.string(), segments: z.array(Segment) }).nullable(),
})

const MAX_BODY = 40 * 1024 * 1024

export async function POST(request: Request) {
  const host = request.headers.get('host')
  if (!isLocalHost(host) || !isSameOrigin(request.headers.get('origin'), host)) return new Response('Forbidden', { status: 403 })
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return Response.json({ error: 'Too much at once: use fewer or smaller sketches.' }, { status: 413 })

  let body: { key?: unknown; model?: unknown; sketches?: unknown; chat?: unknown; draft?: unknown }
  try { body = await request.json() } catch { return Response.json({ error: 'bad request' }, { status: 400 }) }
  const parsed = parseKey(body.key)
  if (parsed === null) return Response.json({ error: 'LumaCue doesn’t recognise the API key in your profile. Paste it again in 👤 My profile.' }, { status: 400 })
  const sketches = validSketches(body.sketches)
  const chat = validChat(body.chat)
  if (!sketches || !chat) return Response.json({ error: 'bad request' }, { status: 400 })
  const draft = body.draft ? parseCostume({ zones: (body.draft as { zones?: unknown }).zones, brightness: 25 }) : null

  // The sketches go with the first message; the twin as it is now goes with the last one, so edits refer to it.
  const turns: Turn[] = chat.map((t, i) => {
    if (t.role === 'assistant') return { role: 'assistant', images: [], texts: [t.text] }
    const texts: string[] = []
    if (i === chat.length - 1 && draft) {
      texts.push(`The twin on screen now (zones; paths in the 100 × 200 box):\n${JSON.stringify(draft.zones.map((z) => ({ name: z.name, leds: z.leds, pin: z.pin ?? null, paths: z.paths ?? [] })))}`)
    }
    texts.push(t.text)
    return { role: 'user', images: i === 0 ? sketches : [], texts }
  })

  if (parsed && parsed.provider !== 'anthropic') {
    const model = validModel(body.model)
    if (!model) return Response.json({ error: `Pick a ${PROVIDERS[parsed.provider].label} model in 👤 My profile first.` }, { status: 400 })
    try {
      const text = await askOther(parsed.provider, parsed.key, model, TWIN_SYSTEM + TWIN_JSON_SHAPE, turns)
      const out = Reply.safeParse(jsonIn(text))
      if (!out.success) return Response.json({ error: `${model}’s answer wasn’t in the shape LumaCue needs. Try again, or pick a stronger model in 👤 My profile.` }, { status: 502 })
      const reply: AiReply = out.data
      return Response.json(reply, { headers: { 'Cache-Control': 'no-store' } })
    } catch (err) {
      if (err instanceof AiError) return Response.json({ error: err.message }, { status: err.status })
      return Response.json({ error: 'Something went wrong talking to the AI.' }, { status: 500 })
    }
  }

  const key = parsed ? parsed.key : ''
  const messages: Anthropic.Beta.BetaMessageParam[] = turns.map((t) => t.role === 'assistant'
    ? { role: 'assistant', content: t.texts.join('\n\n') }
    : { role: 'user', content: [
      ...t.images.map((s): Anthropic.Beta.BetaContentBlockParam => ({ type: 'image', source: { type: 'base64', media_type: s.media_type, data: s.data } })),
      ...t.texts.map((text): Anthropic.Beta.BetaContentBlockParam => ({ type: 'text', text })),
    ] })

  const client = key ? new Anthropic({ apiKey: key }) : new Anthropic()
  try {
    const response = await client.beta.messages.parse({
      model: AI_MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      cache_control: { type: 'ephemeral' },
      system: TWIN_SYSTEM,
      output_config: { effort: 'medium', format: betaZodOutputFormat(Reply) },
      messages,
    })
    if (response.stop_reason === 'refusal') {
      return Response.json({ error: 'Claude declined this request. Try a different sketch or describe the costume in words.' }, { status: 422 })
    }
    if (response.stop_reason === 'max_tokens' || !response.parsed_output) {
      return Response.json({ error: 'The answer was cut off. Ask for fewer segments at a time, or try again.' }, { status: 502 })
    }
    const out: AiReply = response.parsed_output
    return Response.json(out, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return Response.json({ error: key ? 'Anthropic didn’t accept the API key in your profile.' : 'No API key: paste yours in 👤 My profile, or sign in on this computer with `ant auth login`.' }, { status: 401 })
    if (err instanceof Anthropic.PermissionDeniedError) return Response.json({ error: 'That API key can’t use this model.' }, { status: 403 })
    if (err instanceof Anthropic.RateLimitError) return Response.json({ error: 'Too many requests for this key right now. Wait a minute and try again.' }, { status: 429 })
    if (err instanceof Anthropic.BadRequestError) return Response.json({ error: `Anthropic refused the request: ${err.message.slice(0, 300)}` }, { status: 400 })
    if (err instanceof Anthropic.APIConnectionError) return Response.json({ error: 'Couldn’t reach Anthropic. Is this computer online?' }, { status: 503 })
    if (err instanceof Anthropic.APIError) return Response.json({ error: `Anthropic error ${err.status ?? ''}. Try again.` }, { status: 502 })
    if (err instanceof Error && /credentials|apiKey|authToken/i.test(err.message)) {
      return Response.json({ error: 'No API key: paste yours in 👤 My profile, or sign in on this computer with `ant auth login`.' }, { status: 401 })
    }
    return Response.json({ error: 'Something went wrong talking to Claude.' }, { status: 500 })
  }
}
