import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AI_KEY_STORAGE, maskKey, readAiKey, reloadAiKeyFromStorage, setAiKey, useAiKeyStore } from '@/store/useAiKeyStore'
import { WORKSPACE_KEYS, stashKey, switchWorkspace, type ProfileBook } from '@/lib/auth/profiles'
import { AI_MODEL } from '@/lib/ai/twin'

const KEY = 'sk-ant-api03-' + 'a'.repeat(40) + 'WXYZ'
const OPENAI = 'sk-proj-' + 'b'.repeat(40)

function memoryStore() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), raw: m }
}

describe('AI key in My profile', () => {
  let store: ReturnType<typeof memoryStore>
  beforeEach(() => {
    store = memoryStore()
    vi.stubGlobal('window', { localStorage: store })
    useAiKeyStore.setState({ key: '', provider: null, model: '' })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('saves a recognised key with its service and refuses anything else', () => {
    expect(setAiKey('not a key')).toBe(false)
    expect(useAiKeyStore.getState().key).toBe('')
    expect(setAiKey(`  ${KEY}  `)).toBe(true)
    expect(useAiKeyStore.getState()).toEqual({ key: KEY, provider: 'anthropic', model: AI_MODEL })
    expect(JSON.parse(store.getItem(AI_KEY_STORAGE)!)).toEqual({ key: KEY, model: AI_MODEL })
    expect(setAiKey(OPENAI, 'gpt-x')).toBe(true)
    expect(useAiKeyStore.getState()).toEqual({ key: OPENAI, provider: 'openai', model: 'gpt-x' })
    expect(setAiKey('')).toBe(true)
    expect(store.getItem(AI_KEY_STORAGE)).toBeNull()
    expect(useAiKeyStore.getState().key).toBe('')
  })

  it('reads the older plain Anthropic key and ignores damaged values', () => {
    expect(readAiKey(KEY)).toEqual({ key: KEY, provider: 'anthropic', model: AI_MODEL })
    expect(readAiKey('garbage').key).toBe('')
    expect(readAiKey('{broken').key).toBe('')
    expect(readAiKey(JSON.stringify({ key: OPENAI, model: 'bad model name!' }))).toEqual({ key: OPENAI, provider: 'openai', model: '' })
  })

  it('shows only the start and end of the key', () => {
    expect(maskKey(KEY)).toBe('sk-ant-…WXYZ')
    expect(maskKey('')).toBe('')
  })

  it('is per person: signing in as someone else swaps the key out', () => {
    expect(WORKSPACE_KEYS).toContain(AI_KEY_STORAGE)
    const book: ProfileBook = { v: 1, profiles: [
      { id: 'a', name: 'A', role: 'admin', passcode: {} as never, createdAt: 1 },
      { id: 'b', name: 'B', role: 'member', passcode: {} as never, createdAt: 1 },
    ], active: 'a' }
    setAiKey(KEY)
    switchWorkspace(store, book, 'b')
    reloadAiKeyFromStorage()
    expect(useAiKeyStore.getState().key).toBe('')
    expect(store.getItem(stashKey('a', AI_KEY_STORAGE))).toContain(KEY)
  })
})
