/**
 * The browser side of LumaCue's local database (app/api/store, lib/server/store-db.ts).
 *
 * The app's stores still read and write `lumacue.*` keys in localStorage, but that is now
 * only this browser's copy of the database:
 *   1. before any store loads, the page fetches the database and puts it in localStorage
 *      (keys the database doesn't have are removed), so every browser shows the same data;
 *   2. every write to a `lumacue.*` key is sent back to the database (batched).
 * `lumacue.local.*` keys belong to the browser and are never sent.
 */

/** Which database this browser's copy came from (missing: the browser has its own, older data). */
export const DB_MARK = 'lumacue.local.db-id'

export const isAppKey = (k: string) => k.startsWith('lumacue.') && !k.startsWith('lumacue.local.')

async function call<T>(body: object, keepalive = false): Promise<T> {
  const res = await fetch('/api/store', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-LumaCue': '1' },
    body: JSON.stringify(body),
    cache: 'no-store',
    keepalive,
  })
  const json = (await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))) as { ok: boolean; error?: string } & T
  if (!res.ok || !json.ok) throw new Error(json.error || `HTTP ${res.status}`)
  return json
}

export const loadDb = () => call<{ id: string; items: Record<string, string> }>({ op: 'load' })
export const replaceDb = (items: Record<string, string>, source: string) => call({ op: 'replace', items, source })
export const backupToDb = (items: Record<string, string>, source: string) => call({ op: 'backup', items, source })

/** This browser's own `lumacue.*` data. */
export function browserItems(storage: Storage = localStorage): Record<string, string> {
  const out: Record<string, string> = {}
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i)
    if (k && isAppKey(k)) out[k] = storage.getItem(k) ?? ''
  }
  return out
}

export const sameItems = (a: Record<string, string>, b: Record<string, string>) => {
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every((k) => b[k] === a[k])
}

/**
 * What to do when the page opens:
 *  - 'load':  the browser's copy came from this database, or has nothing, or matches it → just load it
 *  - 'ask':   the browser has its own data the database doesn't → ask whether to move it in
 */
export function plan(local: Record<string, string>, mark: string | null, db: { id: string; items: Record<string, string> }): 'load' | 'ask' {
  if (!Object.keys(local).length) return 'load'
  if (mark === db.id) return 'load'
  if (sameItems(local, db.items)) return 'load'
  return 'ask'
}

/** Make this browser's copy exactly the database. */
export function putInBrowser(dbId: string, items: Record<string, string>, storage: Storage = localStorage) {
  const raw = rawStorage(storage)
  for (const k of Object.keys(browserItems(storage))) if (!(k in items)) raw.removeItem(k)
  for (const [k, v] of Object.entries(items)) raw.setItem(k, v)
  raw.setItem(DB_MARK, dbId)
}

/** People in a set of items (names and roles), for the move screen. */
export function peopleIn(items: Record<string, string>): { name: string; role: string }[] {
  try {
    const book = JSON.parse(items['lumacue.profiles.v1'] ?? 'null') as { profiles?: { name?: unknown; role?: unknown }[] } | null
    return (book?.profiles ?? []).map((p) => ({ name: String(p.name ?? '?'), role: String(p.role ?? '') }))
  } catch { return [] }
}

export function showNameIn(items: Record<string, string>): string | null {
  try {
    const s = JSON.parse(items['lumacue.show.v1'] ?? 'null') as { name?: unknown; project?: { name?: unknown } } | null
    const n = s?.project?.name ?? s?.name
    return typeof n === 'string' ? n : null
  } catch { return null }
}

// ---- sending writes to the database ----

type Raw = { setItem: (k: string, v: string) => void; removeItem: (k: string) => void }
const originals = new WeakMap<Storage, Raw>()
/** setItem / removeItem without sending to the database (for putting the database itself in). */
function rawStorage(storage: Storage): Raw {
  return originals.get(storage) ?? { setItem: (k, v) => storage.setItem(k, v), removeItem: (k) => storage.removeItem(k) }
}

let pendingSet: Record<string, string> = {}
let pendingRemove = new Set<string>()
let timer: ReturnType<typeof setTimeout> | null = null
let onError: ((message: string) => void) | null = null

async function flush(keepalive = false) {
  timer = null
  const set = pendingSet, remove = [...pendingRemove]
  if (!Object.keys(set).length && !remove.length) return
  pendingSet = {}; pendingRemove = new Set()
  try {
    await call({ op: 'save', set, remove }, keepalive)
  } catch (e) {
    // Keep them (newer writes win) and try again shortly.
    for (const [k, v] of Object.entries(set)) if (!(k in pendingSet) && !pendingRemove.has(k)) pendingSet[k] = v
    for (const k of remove) if (!(k in pendingSet)) pendingRemove.add(k)
    onError?.(`Couldn't save to LumaCue's database (${(e as Error).message}); trying again.`)
    timer ??= setTimeout(() => void flush(), 3000)
  }
}

function queue(k: string, v: string | null) {
  if (v === null) { delete pendingSet[k]; pendingRemove.add(k) } else { pendingRemove.delete(k); pendingSet[k] = v }
  timer ??= setTimeout(() => void flush(), 150)
}

/** From now on, every write to a `lumacue.*` key in this browser is also saved in the database. */
export function sendWritesToDb(report?: (message: string) => void, storage: Storage = localStorage) {
  onError = report ?? null
  if (originals.has(storage)) return
  const setItem = storage.setItem.bind(storage)
  const removeItem = storage.removeItem.bind(storage)
  const clear = storage.clear.bind(storage)
  originals.set(storage, { setItem, removeItem })
  const proto = Object.getPrototypeOf(storage) as Storage
  const protoSet = proto.setItem, protoRemove = proto.removeItem, protoClear = proto.clear
  proto.setItem = function (this: Storage, k: string, v: string) {
    if (this !== storage) return protoSet.call(this, k, v)
    setItem(k, v)
    if (isAppKey(k)) queue(k, String(v))
  }
  proto.removeItem = function (this: Storage, k: string) {
    if (this !== storage) return protoRemove.call(this, k)
    removeItem(k)
    if (isAppKey(k)) queue(k, null)
  }
  proto.clear = function (this: Storage) {
    if (this !== storage) return protoClear.call(this)
    for (const k of Object.keys(browserItems(storage))) queue(k, null)
    clear()
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => { if (timer) { clearTimeout(timer); void flush(true) } })
  }
}

/** Waits until every queued write has reached the database (tests, and before a reload). */
export async function flushNow() {
  if (timer) clearTimeout(timer)
  await flush()
}
