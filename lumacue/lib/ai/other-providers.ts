/**
 * Server only: the non-Anthropic services for Sketch → Twin, over their
 * public REST APIs. Every address is fixed here, never taken from the user.
 * (Anthropic goes through its SDK in app/api/ai/twin/route.ts.)
 */
import { PROVIDERS, sortModels, type ProviderId } from '@/lib/ai/providers'
import type { Sketch } from '@/lib/ai/twin'

export type OtherProvider = Exclude<ProviderId, 'anthropic'>

/** One chat turn, sketches already attached where they belong. */
export interface Turn { role: 'user' | 'assistant'; images: Sketch[]; texts: string[] }

/** What went wrong, in words for the person, with an HTTP status for LumaCue's answer. */
export class AiError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

const OPENAI_STYLE: Record<Exclude<OtherProvider, 'google'>, string> = {
  openai: 'https://api.openai.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  groq: 'https://api.groq.com/openai/v1',
  xai: 'https://api.x.ai/v1',
}
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta'

const TIMEOUT_MS = 280_000

function headers(p: OtherProvider, key: string): Record<string, string> {
  return p === 'google'
    ? { 'x-goog-api-key': key, 'Content-Type': 'application/json' }
    : { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
}

async function call(p: OtherProvider, key: string, url: string, init: RequestInit = {}, timeout = TIMEOUT_MS): Promise<unknown> {
  const name = PROVIDERS[p].label
  let res: Response
  try {
    res = await fetch(url, { ...init, headers: headers(p, key), signal: AbortSignal.timeout(timeout), cache: 'no-store' })
  } catch {
    throw new AiError(`Couldn’t reach ${name}. Is this computer online?`, 503)
  }
  const text = await res.text()
  let json: unknown = null
  try { json = JSON.parse(text) } catch { /* not JSON */ }
  if (res.ok) return json
  // Provider messages are short and useful; never echo the key back.
  const raw = (json as { error?: { message?: unknown } } | { error?: unknown }[] | null)
  const msg = String((Array.isArray(raw) ? (raw[0] as { error?: { message?: unknown } })?.error?.message : (raw as { error?: { message?: unknown } })?.error?.message) ?? '')
    .split(key).join('…').slice(0, 300)
  if (res.status === 401 || (p === 'google' && /API key not valid/i.test(msg))) throw new AiError(`${name} didn’t accept the API key.`, 401)
  if (res.status === 402) throw new AiError(`${name} says the account has no credits left.${msg ? ` (${msg})` : ''}`, 402)
  if (res.status === 403) throw new AiError(`That ${name} key can’t use this model.${msg ? ` (${msg})` : ''}`, 403)
  if (res.status === 404) throw new AiError(`${name} doesn’t have that model. Pick another in 👤 My profile.${msg ? ` (${msg})` : ''}`, 404)
  if (res.status === 429) throw new AiError(`${name}: too many requests or no credits left for this key.${msg ? ` (${msg})` : ''}`, 429)
  if (res.status === 400) throw new AiError(`${name} refused the request: ${msg || 'bad request'}`, 400)
  throw new AiError(`${name} error ${res.status}. Try again.`, 502)
}

/** The models this key can use that could read a sketch, newest first. Free: lists only, no AI call. */
export async function listModels(p: OtherProvider, key: string): Promise<string[]> {
  const quick = 20_000
  if (p === 'google') {
    const out = await call(p, key, `${GEMINI}/models?pageSize=1000`, {}, quick) as { models?: { name?: string; supportedGenerationMethods?: string[] }[] }
    return sortModels((out?.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => String(m.name ?? '').replace(/^models\//, ''))
      .filter((id) => /^gemini/.test(id) && !/embedding|tts|image-generation|native-audio|live/.test(id)))
  }
  if (p === 'openrouter') {
    await call(p, key, `${OPENAI_STYLE.openrouter}/key`, {}, quick)   // checks the key
    const out = await call(p, key, `${OPENAI_STYLE.openrouter}/models`, {}, quick) as { data?: { id?: string; architecture?: { input_modalities?: string[]; output_modalities?: string[] } }[] }
    return sortModels((out?.data ?? [])
      .filter((m) => m.architecture?.input_modalities?.includes('image') && (m.architecture.output_modalities ?? ['text']).includes('text'))
      .map((m) => String(m.id ?? '')).filter(Boolean))
  }
  const out = await call(p, key, `${OPENAI_STYLE[p]}/models`, {}, quick) as { data?: { id?: string }[] }
  const ids = (out?.data ?? []).map((m) => String(m.id ?? '')).filter(Boolean)
  if (p === 'openai') return sortModels(ids.filter((id) => /^(gpt-|o\d|chatgpt)/.test(id) && !/embedding|tts|whisper|dall-e|audio|realtime|transcribe|moderation|search|image|instruct|codex/.test(id)))
  return sortModels(ids.filter((id) => !/whisper|tts|guard|embed|playai|imagine|image-gen/.test(id)))
}

/** The JSON text the model answered with, from a ```json fence or the outermost braces. */
export function jsonIn(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)
  const body = fenced ? fenced[1] : text
  const a = body.indexOf('{'), b = body.lastIndexOf('}')
  if (a < 0 || b <= a) return null
  try { return JSON.parse(body.slice(a, b + 1)) } catch { return null }
}

/** Ask a non-Anthropic model; returns its answer text (expected to be JSON). */
export async function askOther(p: OtherProvider, key: string, model: string, system: string, turns: Turn[]): Promise<string> {
  const name = PROVIDERS[p].label
  if (p === 'google') {
    const out = await call(p, key, `${GEMINI}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: turns.map((t) => ({
          role: t.role === 'assistant' ? 'model' : 'user',
          parts: [...t.images.map((s) => ({ inline_data: { mime_type: s.media_type, data: s.data } })), ...t.texts.map((text) => ({ text }))],
        })),
        generationConfig: { responseMimeType: 'application/json' },
      }),
    }) as { candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[]; promptFeedback?: { blockReason?: string } }
    if (out?.promptFeedback?.blockReason) throw new AiError(`${name} declined this request. Try a different sketch or describe the costume in words.`, 422)
    const c = out?.candidates?.[0]
    if (c?.finishReason === 'SAFETY' || c?.finishReason === 'PROHIBITED_CONTENT') throw new AiError(`${name} declined this request. Try a different sketch or describe the costume in words.`, 422)
    if (c?.finishReason === 'MAX_TOKENS') throw new AiError('The answer was cut off. Ask for fewer segments at a time, or try again.', 502)
    return (c?.content?.parts ?? []).map((x) => x.text ?? '').join('')
  }

  const messages = [
    { role: 'system', content: system },
    ...turns.map((t) => t.role === 'assistant'
      ? { role: 'assistant', content: t.texts.join('\n\n') }
      : { role: 'user', content: [
        ...t.images.map((s) => ({ type: 'image_url', image_url: { url: `data:${s.media_type};base64,${s.data}` } })),
        ...t.texts.map((text) => ({ type: 'text', text })),
      ] }),
  ]
  const ask = (json: boolean) => call(p, key, `${OPENAI_STYLE[p]}/chat/completions`, {
    method: 'POST',
    body: JSON.stringify({ model, messages, ...(json ? { response_format: { type: 'json_object' } } : {}) }),
  })
  let out: unknown
  try {
    out = await ask(true)
  } catch (e) {
    // Some models don't take response_format: ask again without it (the prompt already asks for JSON).
    if (e instanceof AiError && e.status === 400 && /response_format|json/i.test(e.message)) out = await ask(false)
    else throw e
  }
  const choice = (out as { choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[] })?.choices?.[0]
  if (choice?.message?.refusal) throw new AiError(`${name} declined this request. Try a different sketch or describe the costume in words.`, 422)
  if (choice?.finish_reason === 'length') throw new AiError('The answer was cut off. Ask for fewer segments at a time, or try again.', 502)
  if (choice?.finish_reason === 'content_filter') throw new AiError(`${name} declined this request. Try a different sketch or describe the costume in words.`, 422)
  return choice?.message?.content ?? ''
}
