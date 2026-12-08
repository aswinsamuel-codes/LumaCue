'use client'
import { create } from 'zustand'
import { AI_MODEL } from '@/lib/ai/twin'
import { detectProvider, validModel, type ProviderId } from '@/lib/ai/providers'

/**
 * The signed-in person's AI key and model, set in 👤 My profile. Stored per
 * person: this key is one of WORKSPACE_KEYS, so it is swapped out when someone
 * else signs in. Saved as JSON { key, model }; an older plain Anthropic key
 * string still reads.
 */
export const AI_KEY_STORAGE = 'lumacue.ai-key.v1'

export interface AiKeyState {
  key: string
  /** Which service the key belongs to; null with no key. */
  provider: ProviderId | null
  /** The model to ask. Anthropic always uses LumaCue's tested Claude model. */
  model: string
}

const EMPTY: AiKeyState = { key: '', provider: null, model: '' }

/** A saved value → the state, or EMPTY if it's missing or damaged. */
export function readAiKey(raw: string | null): AiKeyState {
  if (!raw) return EMPTY
  let key = raw, model = ''
  if (raw.startsWith('{')) {
    try {
      const j = JSON.parse(raw) as { key?: unknown; model?: unknown }
      key = typeof j.key === 'string' ? j.key : ''
      model = validModel(j.model) ?? ''
    } catch { return EMPTY }
  }
  const provider = detectProvider(key)
  if (!provider) return EMPTY
  return { key: key.trim(), provider, model: provider === 'anthropic' ? AI_MODEL : model }
}

function load(): AiKeyState {
  try { return readAiKey(window.localStorage.getItem(AI_KEY_STORAGE)) } catch { return EMPTY }
}

export const useAiKeyStore = create<AiKeyState>(() => (typeof window === 'undefined' ? EMPTY : load()))

/** Save (or with '' remove) the person's key and model. Returns false if LumaCue doesn't recognise the key. */
export function setAiKey(raw: string, model = ''): boolean {
  const k = raw.trim()
  if (!k) {
    try { window.localStorage.removeItem(AI_KEY_STORAGE) } catch { /* storage blocked */ }
    useAiKeyStore.setState(EMPTY)
    return true
  }
  const provider = detectProvider(k)
  if (!provider) return false
  const next: AiKeyState = { key: k, provider, model: provider === 'anthropic' ? AI_MODEL : (validModel(model) ?? '') }
  try { window.localStorage.setItem(AI_KEY_STORAGE, JSON.stringify({ key: next.key, model: next.model })) } catch { /* kept for this screen only */ }
  useAiKeyStore.setState(next)
  return true
}

/** After a sign-in swapped the workspace. */
export function reloadAiKeyFromStorage() {
  useAiKeyStore.setState(load())
}

/** "sk-ant-…a1b2" for showing which key is saved without showing it. */
export function maskKey(k: string): string {
  return k ? `${k.slice(0, k.startsWith('AIza') ? 4 : 7)}…${k.slice(-4)}` : ''
}
