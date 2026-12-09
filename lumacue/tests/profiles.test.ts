import { describe, expect, it } from 'vitest'
import { PASSCODE_KEY, createPasscode, savePasscode, verifyPasscode } from '@/lib/auth/passcode'
import {
  PROFILES_KEY, WORKSPACE_KEYS, addProfile, canRemove, deleteProfile, loadProfiles, makeProfileId, saveProfiles, stashKey,
  switchWorkspace, updateProfile, validateProfileName, type Profile, type ProfileBook, type Role,
} from '@/lib/auth/profiles'
import { confirmDialog, noticeDialog, useConfirmStore } from '@/store/useConfirmStore'
import { RESET_MAX_TRIES, RESET_TTL_MS, ResetCodes } from '@/lib/auth/recovery'

const FAST = 100_000

function memoryStore() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    raw: m,
  }
}

const SHOW = WORKSPACE_KEYS[0]
const COSTUME = WORKSPACE_KEYS[1]

async function person(name: string, role: Role = 'member'): Promise<Profile> {
  return { id: makeProfileId(), name, role, passcode: await createPasscode(`${name}-code-1`, FAST), createdAt: 1 }
}

describe('people on one laptop', () => {
  it('turns the old single access code into the admin, who keeps the existing work', async () => {
    const s = memoryStore()
    savePasscode(s, await createPasscode('old-code-99', FAST))
    s.setItem(SHOW, '{"show":"existing"}')
    const book = loadProfiles(s)
    expect(book.profiles.map((p) => [p.name, p.role])).toEqual([['Admin', 'admin']])
    expect(book.active).toBe(book.profiles[0].id)
    expect(await verifyPasscode('old-code-99', book.profiles[0].passcode)).toBe(true)
    expect(s.getItem(PASSCODE_KEY)).toBeNull()
    expect(s.getItem(SHOW)).toBe('{"show":"existing"}')
    expect(loadProfiles(s)).toEqual(book)   // migrates once
  })

  it('starts empty on a fresh laptop, and ignores damaged entries', async () => {
    expect(loadProfiles(memoryStore())).toEqual({ v: 1, profiles: [], active: null })
    const s = memoryStore()
    const good = await person('Asha', 'admin')
    s.setItem(PROFILES_KEY, JSON.stringify({ v: 1, profiles: [good, { id: 'x', name: 'bad' }, { ...good, id: 'abcdefgh', passcode: { v: 1 } }], active: 'nope' }))
    expect(loadProfiles(s)).toEqual({ v: 1, profiles: [good], active: null })
  })

  it('keeps each person’s show and costume apart when they take turns', async () => {
    const s = memoryStore()
    const a = await person('Asha'), b = await person('Ben')
    let book: ProfileBook = { v: 1, profiles: [a, b], active: null }
    s.setItem(SHOW, 'show-from-before')
    book = switchWorkspace(s, book, a.id)           // first person keeps what was there
    expect(s.getItem(SHOW)).toBe('show-from-before')
    s.setItem(SHOW, 'asha-show'); s.setItem(COSTUME, 'asha-costume')

    book = switchWorkspace(s, book, b.id)           // Ben starts empty
    expect(s.getItem(SHOW)).toBeNull()
    expect(s.getItem(COSTUME)).toBeNull()
    s.setItem(SHOW, 'ben-show')

    book = switchWorkspace(s, book, a.id)           // Asha gets hers back
    expect(s.getItem(SHOW)).toBe('asha-show')
    expect(s.getItem(COSTUME)).toBe('asha-costume')
    expect(s.getItem(stashKey(b.id, SHOW))).toBe('ben-show')
    expect(s.getItem(stashKey(a.id, SHOW))).toBeNull()

    expect(switchWorkspace(s, book, a.id)).toBe(book)  // same person again: nothing moves
    expect(JSON.parse(s.getItem(PROFILES_KEY)!).active).toBe(a.id)
  })

  it('removing a person deletes their work and leaves the others’', async () => {
    const s = memoryStore()
    const a = await person('Asha'), b = await person('Ben', 'admin')
    let book: ProfileBook = { v: 1, profiles: [a, b], active: a.id }
    saveProfiles(s, book)
    s.setItem(SHOW, 'asha-show')
    s.setItem(stashKey(b.id, SHOW), 'ben-show')
    book = deleteProfile(s, book, a.id)
    expect(book).toEqual({ v: 1, profiles: [b], active: null })
    expect(s.getItem(SHOW)).toBeNull()
    book = switchWorkspace(s, book, b.id)
    expect(s.getItem(SHOW)).toBe('ben-show')
  })

  it('gives books from before roles an admin, renaming "Main" to "Admin"', async () => {
    const s = memoryStore()
    const { role: _r1, ...main } = await person('Main')
    const { role: _r2, ...ben } = await person('Ben')
    void _r1; void _r2
    s.setItem(PROFILES_KEY, JSON.stringify({ v: 1, profiles: [main, ben], active: main.id }))
    const book = loadProfiles(s)
    expect(book.profiles.map((p) => [p.name, p.role])).toEqual([['Admin', 'admin'], ['Ben', 'member']])
    expect(JSON.parse(s.getItem(PROFILES_KEY)!).profiles[0].role).toBe('admin')   // saved back
    expect(book.active).toBe(main.id)                                             // same workspace
  })

  it('the first person added is admin; nobody can leave the laptop without an admin', async () => {
    const s = memoryStore()
    const first = addProfile(s, { v: 1, profiles: [], active: null }, '  Aswin ', await createPasscode('aswin-code-1', FAST))
    const admin = first.profile
    let book = first.book
    expect([admin.name, admin.role]).toEqual(['Aswin', 'admin'])
    const added = addProfile(s, book, 'Ben', await createPasscode('ben-code-1', FAST))
    book = added.book
    expect(added.profile.role).toBe('member')
    expect(() => updateProfile(s, book, admin.id, { role: 'member' })).toThrow(/admin/)
    expect(() => deleteProfile(s, book, admin.id)).toThrow(/admin/)
    expect(canRemove(book, admin.id)).toBe(false)
    expect(canRemove(book, added.profile.id)).toBe(true)
    book = updateProfile(s, book, added.profile.id, { role: 'admin', name: 'Benny' })
    expect(canRemove(book, admin.id)).toBe(true)
    const newCode = await createPasscode('fresh-code-2', FAST)
    book = updateProfile(s, book, admin.id, { passcode: newCode })
    expect(await verifyPasscode('fresh-code-2', book.profiles[0].passcode)).toBe(true)
    expect(loadProfiles(s).profiles.map((p) => [p.name, p.role])).toEqual([['Aswin', 'admin'], ['Benny', 'admin']])
  })

  it('checks names', async () => {
    const book: ProfileBook = { v: 1, profiles: [await person('Asha')], active: null }
    expect(validateProfileName('  ', book)).toMatch(/name/)
    expect(validateProfileName('asha', book)).toMatch(/already/)
    expect(validateProfileName('x'.repeat(33), book)).toMatch(/at most/)
    expect(validateProfileName('Ben', book)).toBeNull()
  })
})

describe('LumaCue confirm dialog', () => {
  it('resolves with the answer, and a newer question cancels an open one', async () => {
    const first = confirmDialog({ title: 'One?' })
    const second = confirmDialog({ title: 'Two?', tone: 'danger' })
    expect(await first).toBe(false)
    expect(useConfirmStore.getState().pending?.title).toBe('Two?')
    useConfirmStore.getState().answer(true)
    expect(await second).toBe(true)
    expect(useConfirmStore.getState().pending).toBeNull()

    const n = noticeDialog('Heads up')
    expect(useConfirmStore.getState().pending?.notice).toBe(true)
    useConfirmStore.getState().answer(true)
    await expect(n).resolves.toBeUndefined()
  })
})

describe('forgot access code: reset code from the terminal', () => {
  it('accepts the printed code once, in any case and with or without the dash', () => {
    const r = new ResetCodes()
    const code = r.start('Admin')
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
    expect(r.check(code, 'Someone else').ok).toBe(false)
    expect(r.check(code.replace('-', '').toLowerCase(), 'Admin')).toEqual({ ok: true })
    expect(r.check(code, 'Admin')).toEqual({ ok: false, reason: 'none' })   // used up
  })

  it('gives up after too many wrong tries, and expires', () => {
    let now = 0
    const r = new ResetCodes(() => now)
    const code = r.start('Admin')
    for (let i = 1; i < RESET_MAX_TRIES; i++) expect(r.check('AAAA-AAAA', 'Admin').reason).toBe('wrong')
    expect(r.check('AAAA-AAAA', 'Admin').reason).toBe('locked')
    expect(r.check(code, 'Admin').ok).toBe(false)
    const again = r.start('Admin')
    now = RESET_TTL_MS + 1
    expect(r.check(again, 'Admin').reason).toBe('expired')
  })
})
