import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { checkItems, checkKeys, dbPath, openStoreDb, type StoreDb } from '@/lib/server/store-db'
import { DB_MARK, browserItems, flushNow, peopleIn, plan, putInBrowser, sendWritesToDb, showNameIn } from '@/lib/storage/db-sync'

let dir: string
let db: StoreDb
beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'lumacue-db-')); db = openStoreDb(path.join(dir, 'data', 'lumacue.db')) })
afterEach(() => { db.close(); rmSync(dir, { recursive: true, force: true }) })

describe('LumaCue’s local database (SQLite)', () => {
  it('keeps the app’s keys, and they are there after reopening', () => {
    db.save({ 'lumacue.profiles.v1': '{"profiles":[]}', 'lumacue.show.v1': '{"name":"Song show"}' }, [])
    db.save({ 'lumacue.show.v1': '{"name":"Song show 2"}' }, ['lumacue.profiles.v1'])
    const id = db.id
    db.close()
    db = openStoreDb(path.join(dir, 'data', 'lumacue.db'))
    expect(db.load()).toEqual({ 'lumacue.show.v1': '{"name":"Song show 2"}' })
    expect(db.id).toBe(id)
  })

  it('is private to this user: folder 700, file 600 (it holds the hotspot password)', () => {
    if (process.platform === 'win32') return
    expect(statSync(path.join(dir, 'data')).mode & 0o777).toBe(0o700)
    expect(statSync(db.path).mode & 0o777).toBe(0o600)
  })

  it('replacing everything backs up what was there first', () => {
    db.save({ 'lumacue.show.v1': 'old' }, [])
    db.replace({ 'lumacue.show.v1': 'new', 'lumacue.costume.v1': 'c' }, 'moved in from Safari')
    expect(db.load()).toEqual({ 'lumacue.show.v1': 'new', 'lumacue.costume.v1': 'c' })
    expect(db.backups()[0]).toMatchObject({ source: 'before: moved in from Safari', keys: 1 })
  })

  it('keeps at most 20 backups', () => {
    for (let i = 0; i < 25; i++) db.backup(`b${i}`, { 'lumacue.show.v1': String(i) })
    expect(db.backups()).toHaveLength(20)
    expect(db.backups()[0].source).toBe('b24')
  })

  it('the real data and the test copy are separate files', () => {
    expect(dbPath({ LUMACUE_DATA_DIR: '/x' })).toBe(path.resolve('/x/lumacue.db'))
    expect(dbPath({ LUMACUE_DATA_DIR: '/x', NEXT_PUBLIC_LUMACUE_TEST: '1' })).toBe(path.resolve('/x/lumacue-test.db'))
    expect(dbPath({ LUMACUE_DB: '/y/z.db' })).toBe(path.resolve('/y/z.db'))
    expect(dbPath({})).toMatch(/\.lumacue[/\\]lumacue\.db$/)
  })

  it('only takes LumaCue keys and text, within size limits', () => {
    expect(checkItems({ 'lumacue.show.v1': 'x' })).toBeNull()
    expect(checkItems({ 'other.key': 'x' })).toMatch(/not a LumaCue key/)
    expect(checkItems({ 'lumacue.local.db-id': 'x' })).toMatch(/not a LumaCue key/) // browser-only keys stay in the browser
    expect(checkItems({ 'lumacue.show.v1': 5 })).toMatch(/text/)
    expect(checkItems({ 'lumacue.show.v1': 'x'.repeat(8_000_001) })).toMatch(/too big/)
    expect(checkItems(['x'])).toMatch(/object/)
    expect(checkKeys(['lumacue.show.v1'])).toBeNull()
    expect(checkKeys(['../etc'])).toMatch(/not a LumaCue key/)
  })
})

describe('/api/store: only LumaCue on this computer', () => {
  const req = (headers: Record<string, string>) => new Request('http://127.0.0.1:3000/api/store', {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ op: 'load' }),
  })
  const ok = { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000', 'x-lumacue': '1' }
  beforeEach(() => { process.env.LUMACUE_DB = path.join(dir, 'route.db'); delete (globalThis as { __lumacueStore?: unknown }).__lumacueStore })
  afterEach(() => { (globalThis as { __lumacueStore?: StoreDb }).__lumacueStore?.close(); delete (globalThis as { __lumacueStore?: unknown }).__lumacueStore; delete process.env.LUMACUE_DB })

  it('answers its own page', async () => {
    const { POST } = await import('@/app/api/store/route')
    const res = await POST(req(ok))
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, items: {} })
  })

  it.each([
    ['another site', { ...ok, origin: 'https://evil.example' }],
    ['no origin', { host: ok.host, 'x-lumacue': '1' }],
    ['DNS rebinding (other host name)', { ...ok, host: 'evil.example:3000', origin: 'http://evil.example:3000' }],
    ['no X-LumaCue header', { host: ok.host, origin: ok.origin }],
    ['a cross-site fetch', { ...ok, 'sec-fetch-site': 'cross-site' }],
  ])('refuses %s', async (_, headers) => {
    const { POST } = await import('@/app/api/store/route')
    expect((await POST(req(headers as Record<string, string>))).status).toBe(403)
  })
})

/** A browser's localStorage, for the tests. */
class MemStorage {
  private m = new Map<string, string>()
  get length() { return this.m.size }
  key(i: number) { return [...this.m.keys()][i] ?? null }
  getItem(k: string) { return this.m.get(k) ?? null }
  setItem(k: string, v: string) { this.m.set(k, String(v)) }
  removeItem(k: string) { this.m.delete(k) }
  clear() { this.m.clear() }
}

describe('the browser side', () => {
  const book = JSON.stringify({ profiles: [{ id: 'p1', name: 'Aswin Samuel - Admin', role: 'admin' }], active: 'p1' })

  it('loads the database when the browser’s copy came from it, has nothing, or matches it', () => {
    const db = { id: 'D1', items: { 'lumacue.profiles.v1': book } }
    expect(plan({}, null, db)).toBe('load')
    expect(plan({ 'lumacue.profiles.v1': 'old copy' }, 'D1', db)).toBe('load')
    expect(plan({ 'lumacue.profiles.v1': book }, null, db)).toBe('load')
  })

  it('asks when the browser has its own, different data (Safari before the database)', () => {
    expect(plan({ 'lumacue.profiles.v1': book }, null, { id: 'D1', items: {} })).toBe('ask')
    expect(plan({ 'lumacue.profiles.v1': book }, 'D-other', { id: 'D1', items: { 'lumacue.show.v1': 'x' } })).toBe('ask')
  })

  it('makes the browser’s copy exactly the database, keeping browser-only keys', () => {
    const s = new MemStorage() as unknown as Storage
    s.setItem('lumacue.show.v1', 'browser show'); s.setItem('lumacue.view.v1', 'v'); s.setItem('lumacue.local.x', 'keep'); s.setItem('other', 'keep')
    putInBrowser('D1', { 'lumacue.show.v1': 'db show' }, s)
    expect(browserItems(s)).toEqual({ 'lumacue.show.v1': 'db show' })
    expect(s.getItem(DB_MARK)).toBe('D1')
    expect(s.getItem('lumacue.local.x')).toBe('keep')
    expect(s.getItem('other')).toBe('keep')
  })

  it('names the people and the show for the move screen', () => {
    expect(peopleIn({ 'lumacue.profiles.v1': book })).toEqual([{ name: 'Aswin Samuel - Admin', role: 'admin' }])
    expect(peopleIn({ 'lumacue.profiles.v1': 'not json' })).toEqual([])
    expect(showNameIn({ 'lumacue.show.v1': '{"name":"Song show (hand-made)"}' })).toBe('Song show (hand-made)')
  })

  it('sends app writes to the database in one batch, never browser-only keys', async () => {
    const calls: { set: Record<string, string>; remove: string[] }[] = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      expect((init.headers as Record<string, string>)['X-LumaCue']).toBe('1')
      calls.push(JSON.parse(String(init.body)))
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }))
    const s = new MemStorage() as unknown as Storage
    sendWritesToDb(undefined, s)
    s.setItem('lumacue.show.v1', 'a')
    s.setItem('lumacue.show.v1', 'b')
    s.removeItem('lumacue.view.v1')
    s.setItem('lumacue.local.db-id', 'D1')
    s.setItem('unrelated', 'x')
    expect(s.getItem('lumacue.show.v1')).toBe('b') // still written in the browser too
    await flushNow()
    expect(calls).toEqual([{ op: 'save', set: { 'lumacue.show.v1': 'b' }, remove: ['lumacue.view.v1'] }])
    vi.unstubAllGlobals()
  })
})
