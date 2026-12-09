/**
 * Which AI service a pasted API key belongs to (browser and server).
 * LumaCue recognises the key by its prefix and sends the request to that
 * service's own fixed address; it never calls an address taken from the user.
 */
export type ProviderId = 'anthropic' | 'openai' | 'google' | 'openrouter' | 'groq' | 'xai'

export interface ProviderInfo {
  id: ProviderId
  label: string
  /** Where people create a key. */
  keysUrl: string
  /** What the key looks like, for messages. */
  looks: string
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  anthropic: { id: 'anthropic', label: 'Anthropic (Claude)', keysUrl: 'https://platform.claude.com/settings/keys', looks: 'sk-ant-…' },
  openai: { id: 'openai', label: 'OpenAI (GPT)', keysUrl: 'https://platform.openai.com/api-keys', looks: 'sk-… or sk-proj-…' },
  google: { id: 'google', label: 'Google (Gemini)', keysUrl: 'https://aistudio.google.com/apikey', looks: 'AIza…' },
  openrouter: { id: 'openrouter', label: 'OpenRouter (many models)', keysUrl: 'https://openrouter.ai/keys', looks: 'sk-or-…' },
  groq: { id: 'groq', label: 'Groq', keysUrl: 'https://console.groq.com/keys', looks: 'gsk_…' },
  xai: { id: 'xai', label: 'xAI (Grok)', keysUrl: 'https://console.x.ai', looks: 'xai-…' },
}

// Most specific first: sk-ant- and sk-or- are also sk-.
const PATTERNS: [ProviderId, RegExp][] = [
  ['anthropic', /^sk-ant-[A-Za-z0-9_-]{20,200}$/],
  ['openrouter', /^sk-or-[A-Za-z0-9_-]{20,200}$/],
  ['openai', /^sk-[A-Za-z0-9_-]{20,250}$/],
  ['google', /^AIza[A-Za-z0-9_-]{30,60}$/],
  ['groq', /^gsk_[A-Za-z0-9]{20,100}$/],
  ['xai', /^xai-[A-Za-z0-9_-]{20,200}$/],
]

/** The service a key belongs to, or null if LumaCue doesn't recognise it. */
export function detectProvider(raw: string): ProviderId | null {
  const k = raw.trim()
  for (const [id, re] of PATTERNS) if (re.test(k)) return id
  return null
}

export interface AiKey { provider: ProviderId; key: string }

/**
 * A pasted key as the server receives it: '' means no key (use this
 * computer's own Claude sign-in, `ant auth login`), null means not a key.
 */
export function parseKey(x: unknown): AiKey | '' | null {
  if (x === undefined || x === '') return ''
  if (typeof x !== 'string') return null
  const provider = detectProvider(x)
  return provider ? { provider, key: x.trim() } : null
}

/** A model id as the services name them (letters, digits, . _ : / -). */
export function validModel(x: unknown): string | null {
  return typeof x === 'string' && /^[A-Za-z0-9._:/-]{1,120}$/.test(x.trim()) ? x.trim() : null
}

/** Newest-looking model ids first ("gpt-5" before "gpt-4o", "gemini-3" before "gemini-2.5"). */
export function sortModels(ids: string[]): string[] {
  return [...new Set(ids)].sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
}

// The model LumaCue suggests from a service's list: a capable model that reads images.
const PREFER: Record<ProviderId, RegExp[]> = {
  anthropic: [/^claude-opus/, /^claude-sonnet/, /^claude/],
  openai: [/^gpt-\d+(\.\d+)?$/, /^gpt-\d/, /^o\d/],
  google: [/^gemini-[\d.]+-pro$/, /^gemini-[\d.]+-pro/, /^gemini-[\d.]+-flash$/, /^gemini/],
  openrouter: [/^anthropic\/claude-opus/, /^anthropic\/claude/, /^openai\/gpt-\d/, /^google\/gemini/],
  groq: [/llama-4/, /vision/],
  xai: [/^grok-\d+$/, /^grok/],
}

export function suggestModel(provider: ProviderId, ids: string[]): string | null {
  const sorted = sortModels(ids)
  for (const re of PREFER[provider]) {
    const hit = sorted.find((id) => re.test(id))
    if (hit) return hit
  }
  return sorted[0] ?? null
}
