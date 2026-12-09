import { afterEach, describe, expect, it, vi } from 'vitest'
import { detectProvider, parseKey, sortModels, suggestModel, validModel } from '@/lib/ai/providers'
import { AiError, askOther, jsonIn, listModels } from '@/lib/ai/other-providers'
import { POST as MODELS } from '@/app/api/ai/models/route'

const A = 'x'.repeat(40)

describe('which service a key belongs to', () => {
  it('recognises each service by its prefix, most specific first', () => {
    expect(detectProvider(`sk-ant-api03-${A}`)).toBe('anthropic')
    expect(detectProvider(`sk-or-v1-${A}`)).toBe('openrouter')
    expect(detectProvider(`sk-proj-${A}`)).toBe('openai')
    expect(detectProvider(`sk-${A}`)).toBe('openai')
    expect(detectProvider(`AIza${'S'.repeat(35)}`)).toBe('google')
    expect(detectProvider(`gsk_${'a'.repeat(52)}`)).toBe('groq')
    expect(detectProvider(`xai-${A}`)).toBe('xai')
    expect(detectProvider('hello')).toBeNull()
    expect(detectProvider(`sk-${A} extra`)).toBeNull()
    expect(parseKey(undefined)).toBe('')
    expect(parseKey(42)).toBeNull()
  })

  it('checks model names and suggests a capable one', () => {
    expect(validModel(' gpt-5 ')).toBe('gpt-5')
    expect(validModel('anthropic/claude-opus-5')).toBe('anthropic/claude-opus-5')
    expect(validModel('a b')).toBeNull()
    expect(validModel('https://evil?x=1')).toBeNull()
    expect(sortModels(['gpt-4o', 'gpt-5', 'gpt-4.1', 'gpt-5'])).toEqual(['gpt-5', 'gpt-4o', 'gpt-4.1'])
    expect(suggestModel('openai', ['gpt-4o-mini', 'gpt-5-mini', 'gpt-5', 'o3'])).toBe('gpt-5')
    expect(suggestModel('google', ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-3-pro-preview'])).toBe('gemini-2.5-pro')
    expect(suggestModel('xai', [])).toBeNull()
  })

  it('finds the JSON in an answer, with or without a code fence', () => {
    expect(jsonIn('{"reply":"hi","costume":null}')).toEqual({ reply: 'hi', costume: null })
    expect(jsonIn('Sure!\n```json\n{"reply":"x","costume":null}\n```')).toEqual({ reply: 'x', costume: null })
    expect(jsonIn('no json here')).toBeNull()
  })
})

describe('talking to other services (no network: fetch is faked)', () => {
  afterEach(() => vi.unstubAllGlobals())
  const sketch = { media_type: 'image/png' as const, data: 'QUJD' }
  const turns = [{ role: 'user' as const, images: [sketch], texts: ['make the twin'] }]

  it('OpenAI: sketches as data URLs, JSON answer, key only in the header', async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '{"reply":"ok","costume":null}' } }] })))
    vi.stubGlobal('fetch', fetchMock)
    const out = await askOther('openai', `sk-${A}`, 'gpt-5', 'SYS', turns)
    expect(out).toBe('{"reply":"ok","costume":null}')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/chat/completions')
    expect((init!.headers as Record<string, string>).Authorization).toBe(`Bearer sk-${A}`)
    const body = JSON.parse(String(init!.body))
    expect(body.model).toBe('gpt-5')
    expect(body.messages[0]).toEqual({ role: 'system', content: 'SYS' })
    expect(body.messages[1].content[0]).toEqual({ type: 'image_url', image_url: { url: 'data:image/png;base64,QUJD' } })
    expect(body.response_format).toEqual({ type: 'json_object' })
    expect(String(init!.body)).not.toContain(A)
  })

  it('Google: inline sketches, model in the path, key in x-goog-api-key', async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"reply":"g","costume":null}' }] } }] })))
    vi.stubGlobal('fetch', fetchMock)
    expect(await askOther('google', `AIza${'S'.repeat(35)}`, 'gemini-2.5-pro', 'SYS', turns)).toContain('"g"')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent')
    expect((init!.headers as Record<string, string>)['x-goog-api-key']).toMatch(/^AIza/)
    const body = JSON.parse(String(init!.body))
    expect(body.contents[0].parts[0]).toEqual({ inline_data: { mime_type: 'image/png', data: 'QUJD' } })
    expect(body.generationConfig.responseMimeType).toBe('application/json')
  })

  it('a rejected key becomes a plain message and the key is never echoed', async () => {
    const key = `sk-${A}`
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: `Incorrect API key provided: ${key}` } }), { status: 401 })))
    await expect(askOther('openai', key, 'gpt-5', 'SYS', turns)).rejects.toMatchObject({ status: 401, message: expect.stringMatching(/didn’t accept/) })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: `bad thing ${key}` } }), { status: 400 })))
    const e = await askOther('openai', key, 'gpt-5', 'SYS', turns).catch((x: AiError) => x)
    expect(e).toBeInstanceOf(AiError)
    expect((e as AiError).message).not.toContain(key)
  })

  it('retries once without response_format when a model refuses it', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'response_format json_object is not supported' } }), { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '{"reply":"r","costume":null}' } }] })))
    vi.stubGlobal('fetch', fetchMock)
    expect(await askOther('groq', `gsk_${'a'.repeat(52)}`, 'meta-llama/llama-4-scout', 'SYS', turns)).toContain('"r"')
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body)).response_format).toBeUndefined()
  })

  it('lists only models that can read a sketch', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [{ id: 'gpt-5' }, { id: 'text-embedding-3-large' }, { id: 'whisper-1' }, { id: 'gpt-4o' }, { id: 'dall-e-3' }] }))))
    expect(await listModels('openai', `sk-${A}`)).toEqual(['gpt-5', 'gpt-4o'])
  })

  it('the models route is local-only and names the services when a key isn’t recognised', async () => {
    const req = (headers: Record<string, string>, body: unknown) =>
      new Request('http://localhost:3000/api/ai/models', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
    expect((await MODELS(req({ host: 'evil.example', origin: 'http://evil.example' }, {}))).status).toBe(403)
    const bad = await MODELS(req({ host: 'localhost:3000', origin: 'http://localhost:3000' }, { key: 'nope' }))
    expect(bad.status).toBe(400)
    expect((await bad.json()).error).toMatch(/OpenAI.*Google/)
  })
})
