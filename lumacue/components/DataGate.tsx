'use client'
import { useCallback, useEffect, useState } from 'react'
import LogoMark from '@/components/LogoMark'
import {
  DB_MARK, backupToDb, browserItems, loadDb, peopleIn, plan, putInBrowser, replaceDb, sendWritesToDb, showNameIn,
} from '@/lib/storage/db-sync'

type State =
  | { step: 'loading' }
  | { step: 'ask'; local: Record<string, string>; db: { id: string; items: Record<string, string> } }
  | { step: 'error'; message: string }
  | { step: 'ready' }

const who = (items: Record<string, string>) => {
  const people = peopleIn(items)
  return people.length ? people.map((p) => `${p.name}${p.role === 'admin' ? ' (admin)' : ''}`).join(', ') : 'nobody yet'
}

/**
 * Opens LumaCue's local database before the app starts (lib/storage/db-sync.ts), so Safari,
 * Chrome and the desktop app all show the same people, shows and costumes. If this browser
 * still has its own data from before, it asks whether to move it into the database.
 */
export default function DataGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ step: 'loading' })
  const [busy, setBusy] = useState(false)
  const [warning, setWarning] = useState<string | null>(null)

  const open = useCallback((db: { id: string; items: Record<string, string> }) => {
    putInBrowser(db.id, db.items)
    sendWritesToDb(setWarning)
    setState({ step: 'ready' })
  }, [])

  const start = useCallback(async () => {
    setState({ step: 'loading' })
    try {
      const db = await loadDb()
      const local = browserItems()
      if (plan(local, localStorage.getItem(DB_MARK), db) === 'ask') { setState({ step: 'ask', local, db }); return }
      open(db)
    } catch (e) {
      setState({ step: 'error', message: (e as Error).message })
    }
  }, [open])
  useEffect(() => { const t = setTimeout(() => void start(), 0); return () => clearTimeout(t) }, [start])

  const browserName = typeof navigator !== 'undefined'
    ? (/Edg\//.test(navigator.userAgent) ? 'Edge' : /Electron\//.test(navigator.userAgent) ? 'the desktop app' : /Chrome\//.test(navigator.userAgent) ? 'Chrome' : /Safari\//.test(navigator.userAgent) ? 'Safari' : /Firefox\//.test(navigator.userAgent) ? 'Firefox' : 'this browser')
    : 'this browser'

  // Move this browser's data into the database (the database's old contents are backed up first).
  const moveIn = async (local: Record<string, string>) => {
    setBusy(true)
    try {
      await replaceDb(local, `moved in from ${browserName}`)
      await start()
    } catch (e) { setState({ step: 'error', message: (e as Error).message }) } finally { setBusy(false) }
  }
  // Keep the database; this browser's own data is kept aside in the database's backups, then replaced.
  const keepDatabase = async (local: Record<string, string>) => {
    setBusy(true)
    try {
      await backupToDb(local, `${browserName}'s own data, not moved in`)
      open(await loadDb())
    } catch (e) { setState({ step: 'error', message: (e as Error).message }) } finally { setBusy(false) }
  }

  if (state.step === 'ready') {
    return (
      <>
        {children}
        {warning && (
          <div role="status" className="fixed bottom-10 left-1/2 -translate-x-1/2 z-[150] max-w-lg rounded-lg border border-yellow-400/40 bg-black/90 px-3 py-2 text-yellow-200 text-xs font-mono">
            ⚠ {warning} <button className="ml-2 underline" onClick={() => setWarning(null)}>OK</button>
          </div>
        )}
      </>
    )
  }

  return (
    <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center p-6">
      <div className="w-full max-w-lg flex flex-col items-center text-center gap-5">
        <LogoMark size={72} animate={state.step === 'loading'} />
        {state.step === 'loading' && <p className="text-white/40 text-xs font-mono tracking-widest">OPENING LUMACUE&apos;S DATABASE…</p>}

        {state.step === 'error' && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-left">
            <p className="text-red-200 text-sm font-semibold">LumaCue&apos;s database didn&apos;t open</p>
            <p className="text-red-200/70 text-xs font-mono mt-1 break-words">{state.message}</p>
            <p className="text-white/50 text-xs mt-2">Your data is safe: nothing was changed. Check that LumaCue is running on this computer, then try again.</p>
            <button className="mt-3 rounded-md border border-white/15 bg-white/10 px-3 py-1.5 text-white text-xs hover:bg-white/20" onClick={() => void start()}>Try again</button>
          </div>
        )}

        {state.step === 'ask' && (() => {
          const dbEmpty = !Object.keys(state.db.items).length
          const show = showNameIn(state.local)
          return (
            <div className="w-full rounded-xl border border-white/10 bg-white/5 p-5 text-left" role="dialog" aria-labelledby="move-title">
              <h1 id="move-title" className="text-white text-base font-semibold">LumaCue now keeps its data on this computer</h1>
              <p className="text-white/55 text-xs mt-1">
                People, shows and costumes are saved in one database on this Mac, so Safari, Chrome and the desktop app all open the same ones.
                {' '}{browserName === 'this browser' ? 'This browser' : browserName} still has its own data from before:
              </p>
              <div className="mt-3 rounded-lg border border-cyan-400/30 bg-cyan-500/10 p-3 text-xs">
                <p className="text-cyan-100 font-semibold">In {browserName}</p>
                <p className="text-white/70 mt-0.5">People: {who(state.local)}</p>
                {show && <p className="text-white/70">Show: {show}</p>}
              </div>
              <div className="mt-2 rounded-lg border border-white/10 bg-black/30 p-3 text-xs">
                <p className="text-white/80 font-semibold">In LumaCue&apos;s database</p>
                <p className="text-white/60 mt-0.5">{dbEmpty ? 'Empty: nothing saved yet.' : `People: ${who(state.db.items)}`}</p>
                {!dbEmpty && showNameIn(state.db.items) && <p className="text-white/60">Show: {showNameIn(state.db.items)}</p>}
              </div>
              <div className="mt-4 flex flex-col gap-2">
                <button disabled={busy} onClick={() => void moveIn(state.local)}
                  className="rounded-lg bg-gradient-to-r from-cyan-500 to-purple-500 px-4 py-2.5 text-white text-sm font-semibold disabled:opacity-50">
                  {dbEmpty ? `Move ${browserName}'s data into the database` : `Use ${browserName}'s data (replaces the database)`}
                </button>
                <button disabled={busy} onClick={() => void keepDatabase(state.local)}
                  className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-white/80 text-sm hover:bg-white/10 disabled:opacity-50">
                  {dbEmpty ? 'Start with an empty database' : 'Use the database'}
                </button>
              </div>
              <p className="text-white/35 text-[11px] mt-3">
                Nothing is lost either way: whatever is replaced is kept in the database&apos;s backups. Access codes stay hashed.
              </p>
            </div>
          )
        })()}
      </div>
    </div>
  )
}
