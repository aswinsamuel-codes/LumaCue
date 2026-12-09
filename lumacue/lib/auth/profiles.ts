/**
 * People (profiles) on one show laptop, each with their own access code and
 * their own workspace: show (cues, sections, animations), costume setup,
 * costume design pictures and firmware records.
 *
 * The app's stores read and write fixed localStorage keys (WORKSPACE_KEYS).
 * Those keys always hold the workspace of the person who signed in last
 * (`active`). When someone else signs in, the live keys are put away under
 * that person's prefix and the new person's are put back. Signing out only
 * locks the screen; nothing has to move until the next person signs in.
 *
 * The first person is the admin: they add, rename, reset and remove the
 * others. There is always exactly one admin or more; never none.
 *
 * Like the access code itself this keeps people's work apart; it is not
 * encryption. Anyone with full access to the computer can read the storage.
 */
import { PASSCODE_KEY, loadPasscode, type StoredPasscode } from '@/lib/auth/passcode'

export const PROFILES_KEY = 'lumacue.profiles.v1'
export const MAX_PROFILES = 20
export const MAX_NAME = 32

/** Saved per person. USB base station settings, hand-band zones and view options are shared. */
export const WORKSPACE_KEYS = [
  'lumacue.show.v1',
  'lumacue.costume.v1',
  'lumacue.costume-design.v1',
  'lumacue.firmware.v1',
  'lumacue.ai-key.v1',   // the person's own AI key, set in 👤 My profile
  'lumacue.hotspot.v1',  // the show hotspot the costumes join (Costume setup → 📶 Show hotspot)
] as const

/** The admin (the person who set LumaCue up) adds, renames, resets and removes the other people. */
export type Role = 'admin' | 'member'

export interface Profile {
  id: string
  name: string
  role: Role
  passcode: StoredPasscode
  createdAt: number
}

export interface ProfileBook {
  v: 1
  profiles: Profile[]
  /** Whose workspace is in the live keys now (null: nobody's yet). */
  active: string | null
}

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export const stashKey = (id: string, key: string) => `lumacue.ws.${id}.${key}`

const ID_RE = /^[a-z0-9]{6,24}$/

export function makeProfileId(): string {
  const b = crypto.getRandomValues(new Uint8Array(8))
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

/** Why a name can't be used, or null if it is fine. */
export function validateProfileName(name: string, book: ProfileBook, exceptId?: string): string | null {
  const n = name.trim()
  if (!n) return 'Type a name'
  if (n.length > MAX_NAME) return `Use at most ${MAX_NAME} characters`
  if (book.profiles.some((p) => p.id !== exceptId && p.name.toLowerCase() === n.toLowerCase())) return 'Someone already has that name'
  if (!exceptId && book.profiles.length >= MAX_PROFILES) return `At most ${MAX_PROFILES} people on one computer`
  return null
}

function isProfile(x: unknown): x is Omit<Profile, 'role'> & { role?: unknown } {
  if (!x || typeof x !== 'object') return false
  const o = x as Record<string, unknown>
  if (typeof o.id !== 'string' || !ID_RE.test(o.id)) return false
  if (typeof o.name !== 'string' || !o.name.trim() || o.name.length > MAX_NAME) return false
  // Reuse the access-code checks on the stored hash.
  const probe: KeyValueStore = { getItem: () => JSON.stringify(o.passcode), setItem: () => {}, removeItem: () => {} }
  return loadPasscode(probe) !== null
}

/**
 * Makes sure someone is admin: books saved before roles existed (or after the
 * admin was removed) make the first person admin, and the old default name
 * "Main" becomes "Admin".
 */
function withAdmin(profiles: Profile[]): Profile[] {
  if (!profiles.length || profiles.some((p) => p.role === 'admin')) return profiles
  return profiles.map((p, i) => (i === 0 ? { ...p, role: 'admin', name: p.name === 'Main' ? 'Admin' : p.name } : p))
}

/**
 * The saved people. A laptop that still has the single access code from
 * before profiles becomes one person, the admin, who keeps the existing work.
 */
export function loadProfiles(store: KeyValueStore): ProfileBook {
  try {
    const raw = store.getItem(PROFILES_KEY)
    if (raw) {
      const v = JSON.parse(raw) as Partial<ProfileBook> | null
      const profiles = withAdmin((Array.isArray(v?.profiles) ? v.profiles.filter(isProfile).slice(0, MAX_PROFILES) : [])
        .map((p) => ({ ...p, role: p.role === 'admin' ? 'admin' as const : 'member' as const })))
      const active = typeof v?.active === 'string' && profiles.some((p) => p.id === v.active) ? v.active : null
      const book: ProfileBook = { v: 1, profiles, active }
      if (JSON.stringify(book) !== raw) saveProfiles(store, book)
      return book
    }
  } catch {
    // damaged: fall through to the legacy code / a fresh start
  }
  const legacy = loadPasscode(store)
  if (legacy) {
    const id = makeProfileId()
    const book: ProfileBook = { v: 1, profiles: [{ id, name: 'Admin', role: 'admin', passcode: legacy, createdAt: Date.now() }], active: id }
    saveProfiles(store, book)
    store.removeItem(PASSCODE_KEY)
    return book
  }
  return { v: 1, profiles: [], active: null }
}

export function saveProfiles(store: KeyValueStore, book: ProfileBook): void {
  store.setItem(PROFILES_KEY, JSON.stringify(book))
}

function move(store: KeyValueStore, from: string, to: string) {
  const v = store.getItem(from)
  if (v === null) store.removeItem(to)
  else store.setItem(to, v)
  store.removeItem(from)
}

/**
 * Make `id`'s workspace the live one. Puts the current owner's work away
 * first. If nobody owned the live keys yet (the very first person), that
 * person keeps whatever is there. Returns the updated book (also saved).
 */
export function switchWorkspace(store: KeyValueStore, book: ProfileBook, id: string): ProfileBook {
  if (book.active === id) return book
  if (book.active !== null) {
    for (const k of WORKSPACE_KEYS) move(store, k, stashKey(book.active, k))
    for (const k of WORKSPACE_KEYS) move(store, stashKey(id, k), k)
  } else {
    for (const k of WORKSPACE_KEYS) {
      if (store.getItem(stashKey(id, k)) !== null) move(store, stashKey(id, k), k)
    }
  }
  const next = { ...book, active: id }
  saveProfiles(store, next)
  return next
}

/** Delete a person and all their saved work. */
export function deleteProfile(store: KeyValueStore, book: ProfileBook, id: string): ProfileBook {
  if (!canRemove(book, id)) throw new Error('Make someone else admin before removing the only admin')
  for (const k of WORKSPACE_KEYS) {
    store.removeItem(stashKey(id, k))
    if (book.active === id) store.removeItem(k)
  }
  const next: ProfileBook = { v: 1, profiles: book.profiles.filter((p) => p.id !== id), active: book.active === id ? null : book.active }
  saveProfiles(store, next)
  return next
}

export const isAdmin = (book: ProfileBook, id: string | null | undefined) =>
  !!id && book.profiles.some((p) => p.id === id && p.role === 'admin')

/** Add a person (the first one ever becomes admin). Returns the new book and person (also saved). */
export function addProfile(store: KeyValueStore, book: ProfileBook, name: string, passcode: StoredPasscode): { book: ProfileBook; profile: Profile } {
  const profile: Profile = { id: makeProfileId(), name: name.trim(), role: book.profiles.length ? 'member' : 'admin', passcode, createdAt: Date.now() }
  const next: ProfileBook = { ...book, profiles: [...book.profiles, profile] }
  saveProfiles(store, next)
  return { book: next, profile }
}

/** Change one person's name, code or role. Refuses to leave nobody as admin. */
export function updateProfile(store: KeyValueStore, book: ProfileBook, id: string, patch: Partial<Pick<Profile, 'name' | 'passcode' | 'role'>>): ProfileBook {
  const profiles = book.profiles.map((p) => (p.id === id ? { ...p, ...patch, ...(patch.name !== undefined ? { name: patch.name.trim() } : {}) } : p))
  if (!profiles.some((p) => p.role === 'admin')) throw new Error('Someone has to stay admin')
  const next: ProfileBook = { ...book, profiles }
  saveProfiles(store, next)
  return next
}

/** Whether `id` can be removed without leaving nobody as admin. */
export const canRemove = (book: ProfileBook, id: string) =>
  book.profiles.some((p) => p.id !== id && p.role === 'admin') || !isAdmin(book, id)
