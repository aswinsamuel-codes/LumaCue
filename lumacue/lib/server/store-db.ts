/**
 * LumaCue's local database: one SQLite file on this computer, shared by every
 * browser and the desktop app (it used to live in each browser's localStorage).
 *
 *   ~/.lumacue/lumacue.db         the real data (people, shows, costumes, hotspot)
 *   ~/.lumacue/lumacue-test.db    the test copy (`npm run dev:test`)
 *   LUMACUE_DB=/path/file.db      or LUMACUE_DATA_DIR=/folder to put it elsewhere
 *
 * The app's data is a set of `lumacue.*` keys (lib/auth/profiles.ts and the stores);
 * they are kept as rows here. Access codes stay hashed. The folder is private to this
 * user (700) and the file readable only by them (600): it holds the hotspot password.
 * Only LumaCue on this computer reaches it, through /api/store.
 *
 * Uses Node's built-in node:sqlite (no native module to build for each platform).
 */
import { chmodSync, existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { DatabaseSync as Db } from 'node:sqlite'

/** A key the app stores. `lumacue.local.*` keys stay in the browser (they describe the browser itself). */
export const KEY_RE = /^lumacue\.[A-Za-z0-9._-]{1,120}$/
export const isSyncedKey = (k: string) => KEY_RE.test(k) && !k.startsWith('lumacue.local.')
export const MAX_VALUE = 8_000_000     // characters per key (a traced costume picture can be big)
export const MAX_KEYS = 2000
export const MAX_BACKUPS = 20

export function dbPath(env: Record<string, string | undefined> = process.env): string {
  if (env.LUMACUE_DB) return path.resolve(env.LUMACUE_DB)
  const dir = env.LUMACUE_DATA_DIR ? path.resolve(env.LUMACUE_DATA_DIR) : path.join(homedir(), '.lumacue')
  return path.join(dir, env.NEXT_PUBLIC_LUMACUE_TEST === '1' ? 'lumacue-test.db' : 'lumacue.db')
}

export interface StoreDb {
  path: string
  /** Random id of this database, so a browser knows its saved copy came from here. */
  id: string
  load(): Record<string, string>
  save(set: Record<string, string>, remove: string[]): void
  /** Put the current contents (or a browser's own data) aside before replacing anything. */
  backup(source: string, items: Record<string, string>): void
  /** Replace everything with these items (the current contents are backed up first). */
  replace(items: Record<string, string>, source: string): void
  backups(): { id: number; created: number; source: string; keys: number }[]
  close(): void
}

export function openStoreDb(file = dbPath()): StoreDb {
  const dir = path.dirname(file)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 })
  // Node's built-in SQLite, loaded at run time (bundlers can't follow node:sqlite).
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite')
  const db: Db = new DatabaseSync(file)
  try { chmodSync(file, 0o600) } catch { /* not on this file system */ }
  db.exec(`
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS meta (name TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS backups (id INTEGER PRIMARY KEY AUTOINCREMENT, created INTEGER NOT NULL, source TEXT NOT NULL, data TEXT NOT NULL);
  `)
  let id = (db.prepare('SELECT value FROM meta WHERE name = ?').get('id') as { value: string } | undefined)?.value
  if (!id) { id = randomUUID(); db.prepare('INSERT INTO meta (name, value) VALUES (?, ?)').run('id', id) }

  const upsert = db.prepare('INSERT INTO kv (key, value, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated = excluded.updated')
  const del = db.prepare('DELETE FROM kv WHERE key = ?')
  const tx = (fn: () => void) => {
    db.exec('BEGIN IMMEDIATE')
    try { fn(); db.exec('COMMIT') } catch (e) { db.exec('ROLLBACK'); throw e }
  }
  const load = () => {
    const out: Record<string, string> = {}
    for (const r of db.prepare('SELECT key, value FROM kv').all() as { key: string; value: string }[]) out[r.key] = r.value
    return out
  }
  const backup = (source: string, items: Record<string, string>) => {
    if (!Object.keys(items).length) return
    db.prepare('INSERT INTO backups (created, source, data) VALUES (?, ?, ?)').run(Date.now(), source.slice(0, 200), JSON.stringify(items))
    db.prepare('DELETE FROM backups WHERE id NOT IN (SELECT id FROM backups ORDER BY id DESC LIMIT ?)').run(MAX_BACKUPS)
  }

  return {
    path: file,
    id,
    load,
    save(set, remove) {
      const now = Date.now()
      tx(() => {
        for (const [k, v] of Object.entries(set)) upsert.run(k, v, now)
        for (const k of remove) del.run(k)
      })
    },
    backup,
    replace(items, source) {
      tx(() => {
        backup(`before: ${source}`, load())
        db.exec('DELETE FROM kv')
        const now = Date.now()
        for (const [k, v] of Object.entries(items)) upsert.run(k, v, now)
      })
    },
    backups() {
      return (db.prepare('SELECT id, created, source, data FROM backups ORDER BY id DESC').all() as { id: number; created: number; source: string; data: string }[])
        .map((b) => ({ id: b.id, created: b.created, source: b.source, keys: Object.keys(JSON.parse(b.data) as object).length }))
    },
    close() { db.close() },
  }
}

/** Items a page sent: only app keys, strings, within the size limits. Returns an error message or null. */
export function checkItems(items: unknown): string | null {
  if (!items || typeof items !== 'object' || Array.isArray(items)) return 'items must be an object'
  const entries = Object.entries(items as Record<string, unknown>)
  if (entries.length > MAX_KEYS) return 'too many keys'
  for (const [k, v] of entries) {
    if (!isSyncedKey(k)) return `not a LumaCue key: ${k.slice(0, 60)}`
    if (typeof v !== 'string') return `${k} must be text`
    if (v.length > MAX_VALUE) return `${k} is too big`
  }
  return null
}

export function checkKeys(keys: unknown): string | null {
  if (!Array.isArray(keys) || keys.length > MAX_KEYS) return 'remove must be a list'
  for (const k of keys) if (typeof k !== 'string' || !isSyncedKey(k)) return 'not a LumaCue key'
  return null
}

// One open database per server process (kept across hot reloads in development).
const g = globalThis as unknown as { __lumacueStore?: StoreDb }
export function storeDb(): StoreDb {
  return (g.__lumacueStore ??= openStoreDb())
}
