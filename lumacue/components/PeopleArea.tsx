'use client'
import { useState } from 'react'
import { createPasscode, validateNewPasscode } from '@/lib/auth/passcode'
import {
  MAX_NAME, addProfile, canRemove, deleteProfile, loadProfiles, updateProfile, validateProfileName,
  type Profile, type ProfileBook,
} from '@/lib/auth/profiles'
import { useSessionStore } from '@/store/useSessionStore'
import { useDashboardStore } from '@/store/useDashboardStore'
import { confirmDialog } from '@/store/useConfirmStore'

const INPUT = 'w-full bg-black/40 border border-white/10 rounded-lg px-4 py-3 text-white text-sm focus:outline-none focus:border-purple-500/50 disabled:opacity-50'
const LABEL = 'block text-white/40 text-[10px] font-mono tracking-widest mb-1.5'
const PRIMARY = 'px-4 py-2 rounded-lg bg-gradient-to-r from-cyan-500 via-purple-500 to-pink-500 text-white text-sm font-semibold hover:opacity-90 active:scale-95 transition-all disabled:opacity-40'
const SECONDARY = 'px-4 py-2 rounded-lg border border-white/10 bg-white/5 text-white/70 text-sm hover:bg-white/10 transition-all disabled:opacity-30 disabled:hover:bg-white/5'

function Initials({ name, big }: { name: string; big?: boolean }) {
  const letters = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')
  return (
    <span className={`${big ? 'w-14 h-14 text-lg' : 'w-9 h-9 text-xs'} shrink-0 rounded-full bg-gradient-to-br from-cyan-500/40 via-purple-500/40 to-pink-500/40 border border-white/10 flex items-center justify-center text-white font-bold`}>
      {letters || '?'}
    </span>
  )
}

const AdminBadge = () => <span className="text-amber-300/80 text-[10px] font-mono border border-amber-300/30 rounded px-1">ADMIN</span>

/** Selected: a person's id, or 'add' for the new-person form. */
type Selected = string | 'add'

/**
 * The admin's People area, shown in place of the tabs: everyone on this
 * computer on the left, the chosen person's settings on the right.
 */
export default function PeopleArea() {
  const me = useSessionStore((s) => s.user)
  const log = useDashboardStore((s) => s.addLog)
  const close = () => useSessionStore.setState({ peopleOpen: false })
  const [book, setBook] = useState<ProfileBook>(() => loadProfiles(window.localStorage))
  const [selected, setSelected] = useState<Selected>(() => me?.id ?? 'add')
  const [name, setName] = useState(() => book.profiles.find((p) => p.id === me?.id)?.name ?? '')
  const [code, setCode] = useState('')
  const [confirm, setConfirm] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const person = book.profiles.find((p) => p.id === selected) ?? null

  const pick = (s: Selected) => {
    setSelected(s)
    setName(s === 'add' ? '' : book.profiles.find((p) => p.id === s)?.name ?? '')
    setCode(''); setConfirm(''); setMsg(null)
  }

  const save = (next: ProfileBook) => {
    setBook(next)
    const mine = next.profiles.find((p) => p.id === me?.id)
    if (mine) useSessionStore.setState({ user: { id: mine.id, name: mine.name, role: mine.role } })
  }

  const run = async (work: () => Promise<string> | string) => {
    if (busy) return
    setMsg(null)
    setBusy(true)
    try { setMsg({ ok: true, text: await work() }) } catch (err) { setMsg({ ok: false, text: (err as Error).message }) } finally { setBusy(false) }
  }

  const fail = (text: string): never => { throw new Error(text) }

  const rename = (p: Profile) => run(() => {
    const problem = validateProfileName(name, book, p.id)
    if (problem) fail(problem)
    save(updateProfile(window.localStorage, book, p.id, { name }))
    log('ACTION', `People: ${p.name} renamed to ${name.trim()}`)
    return `Renamed to ${name.trim()}.`
  })

  const resetCode = (p: Profile) => run(async () => {
    const problem = validateNewPasscode(code, confirm)
    if (problem) fail(problem)
    save(updateProfile(window.localStorage, book, p.id, { passcode: await createPasscode(code) }))
    setCode(''); setConfirm('')
    log('ACTION', `People: access code reset for ${p.name}`)
    return p.id === me?.id ? 'Your access code is changed.' : `${p.name}’s access code is changed. Tell them the new one; they can change it at sign-in.`
  })

  const toggleAdmin = (p: Profile) => run(() => {
    save(updateProfile(window.localStorage, book, p.id, { role: p.role === 'admin' ? 'member' : 'admin' }))
    log('ACTION', `People: ${p.name} is ${p.role === 'admin' ? 'no longer admin' : 'now admin'}`)
    return p.role === 'admin' ? `${p.name} is no longer admin.` : `${p.name} is now admin and can manage people too.`
  })

  const remove = async (p: Profile) => {
    const ok = await confirmDialog({
      title: `Remove ${p.name}?`,
      body: [`${p.name}’s access code and their show, cues, costume setup and design pictures on this computer are deleted. Ask them to export anything worth keeping first.`, 'This can’t be undone.'],
      confirmLabel: `Remove ${p.name}`, tone: 'danger',
    })
    if (!ok) return
    await run(() => {
      const next = deleteProfile(window.localStorage, loadProfiles(window.localStorage), p.id)
      save(next)
      setSelected(me?.id ?? 'add')
      setName(next.profiles.find((x) => x.id === me?.id)?.name ?? '')
      log('ACTION', `People: ${p.name} removed`)
      return `${p.name} removed.`
    })
  }

  const add = () => run(async () => {
    const problem = validateProfileName(name, book) ?? validateNewPasscode(code, confirm)
    if (problem) fail(problem)
    const { book: next, profile } = addProfile(window.localStorage, book, name, await createPasscode(code))
    save(next)
    setSelected(profile.id); setCode(''); setConfirm('')
    log('ACTION', `People: ${profile.name} added`)
    return `${profile.name} added. They sign in with the code you chose and get their own empty show.`
  })

  const admins = book.profiles.filter((p) => p.role === 'admin').length

  return (
    <div className="flex flex-col flex-1 min-h-0 p-3 gap-3">
      {/* Header */}
      <div className="flex items-center gap-4 px-1">
        <button type="button" onClick={close} className={SECONDARY}>← Back to the show</button>
        <div className="min-w-0">
          <h2 className="text-white font-semibold tracking-wide">👥 People on this computer</h2>
          <p className="text-white/40 text-xs">
            {book.profiles.length} {book.profiles.length === 1 ? 'person' : 'people'} · {admins} admin{admins === 1 ? '' : 's'} · each has their own access code, shows, cues and costume setup
          </p>
        </div>
      </div>

      <div className="flex flex-1 min-h-0 gap-3">
        {/* People list */}
        <div className="w-80 shrink-0 flex flex-col rounded-xl border border-white/10 bg-white/[0.03] overflow-hidden">
          <p className="text-white/20 text-[10px] font-mono tracking-widest px-4 pt-4 pb-2">PEOPLE</p>
          <ul className="flex-1 overflow-y-auto px-2 pb-2 space-y-1">
            {book.profiles.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => pick(p.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all ${selected === p.id ? 'bg-purple-500/15 border border-purple-500/30' : 'border border-transparent hover:bg-white/5'}`}>
                  <Initials name={p.name} />
                  <span className="text-white text-sm truncate flex-1">{p.name}</span>
                  {p.role === 'admin' && <AdminBadge />}
                  {p.id === me?.id && <span className="text-white/30 text-[10px] font-mono">YOU</span>}
                </button>
              </li>
            ))}
          </ul>
          <div className="p-2 border-t border-white/5">
            <button type="button" onClick={() => pick('add')}
              className={`w-full py-2.5 rounded-lg border border-dashed text-sm transition-all ${selected === 'add' ? 'border-purple-500/40 bg-purple-500/10 text-white' : 'border-white/15 text-white/60 hover:bg-white/5'}`}>
              ＋ Add person
            </button>
          </div>
        </div>

        {/* Details */}
        <div className="flex-1 min-w-0 overflow-y-auto rounded-xl border border-white/10 bg-white/[0.03] p-6">
          {msg && (
            <p role={msg.ok ? 'status' : 'alert'} className={`mb-5 text-sm rounded-lg px-4 py-2.5 border ${msg.ok ? 'text-emerald-300 border-emerald-500/20 bg-emerald-500/5' : 'text-red-300 border-red-500/20 bg-red-500/5'}`}>
              {msg.ok ? '✓' : '⚠'} {msg.text}
            </p>
          )}

          {selected === 'add' && (
            <form onSubmit={(e) => { e.preventDefault(); void add() }} className="max-w-md space-y-4">
              <div>
                <h3 className="text-white font-semibold">Add a person</h3>
                <p className="text-white/40 text-xs mt-1">They get their own access code and start with an empty show and costume setup.</p>
              </div>
              <div>
                <label className={LABEL} htmlFor="pp-name">NAME</label>
                <input id="pp-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_NAME} placeholder="e.g. Priya" autoFocus className={INPUT} />
              </div>
              <div>
                <label className={LABEL} htmlFor="pp-code">THEIR ACCESS CODE</label>
                <input id="pp-code" type="password" value={code} onChange={(e) => setCode(e.target.value)} maxLength={128} autoComplete="new-password" placeholder="At least 6 characters" className={INPUT} />
              </div>
              <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} maxLength={128} autoComplete="new-password" placeholder="Type it again" aria-label="Confirm access code" className={INPUT} />
              <button type="submit" disabled={busy} className={PRIMARY}>{busy ? 'Adding…' : 'Add person'}</button>
            </form>
          )}

          {person && (
            <div className="max-w-xl space-y-8">
              <div className="flex items-center gap-4">
                <Initials name={person.name} big />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-white text-lg font-semibold truncate">{person.name}</h3>
                    {person.role === 'admin' && <AdminBadge />}
                    {person.id === me?.id && <span className="text-white/30 text-[10px] font-mono">YOU</span>}
                  </div>
                  <p className="text-white/40 text-xs">Added {new Date(person.createdAt).toLocaleDateString()}</p>
                </div>
              </div>

              <section className="space-y-2">
                <p className={LABEL}>NAME</p>
                <form onSubmit={(e) => { e.preventDefault(); void rename(person) }} className="flex gap-2">
                  <input value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_NAME} aria-label="Name" className={INPUT} />
                  <button type="submit" disabled={busy || name.trim() === person.name} className={SECONDARY}>Rename</button>
                </form>
              </section>

              <section className="space-y-2">
                <p className={LABEL}>ACCESS CODE</p>
                <p className="text-white/40 text-xs">{person.id === me?.id ? 'Choose a new code for yourself.' : `Forgot their code? Set a new one and tell ${person.name}.`}</p>
                <form onSubmit={(e) => { e.preventDefault(); void resetCode(person) }} className="space-y-2">
                  <input type="password" value={code} onChange={(e) => setCode(e.target.value)} maxLength={128} autoComplete="new-password" placeholder="New access code (at least 6 characters)" aria-label="New access code" className={INPUT} />
                  <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} maxLength={128} autoComplete="new-password" placeholder="Type it again" aria-label="Confirm access code" className={INPUT} />
                  <button type="submit" disabled={busy || !code} className={SECONDARY}>Set new code</button>
                </form>
              </section>

              <section className="space-y-2">
                <p className={LABEL}>ROLE</p>
                <p className="text-white/40 text-xs">
                  {person.role === 'admin' ? 'Admin: can add, rename, reset and remove people.' : 'Member: uses their own shows; can’t manage people.'}
                </p>
                <button type="button" onClick={() => { void toggleAdmin(person) }} disabled={busy || (person.role === 'admin' && !canRemove(book, person.id))}
                  title={person.role === 'admin' && !canRemove(book, person.id) ? 'Someone has to stay admin' : undefined} className={SECONDARY}>
                  {person.role === 'admin' ? 'Remove admin' : 'Make admin'}
                </button>
                {person.role === 'admin' && !canRemove(book, person.id) && <p className="text-white/30 text-[11px]">The only admin. Make someone else admin first to change this.</p>}
              </section>

              <section className="space-y-2 pt-4 border-t border-white/5">
                <p className={`${LABEL} text-red-300/50`}>REMOVE</p>
                <p className="text-white/40 text-xs">Deletes {person.id === me?.id ? 'your' : `${person.name}’s`} access code and saved shows on this computer.</p>
                <button type="button" onClick={() => { void remove(person) }} disabled={busy || person.id === me?.id || !canRemove(book, person.id)}
                  className="px-4 py-2 rounded-lg border border-red-500/30 bg-red-500/10 text-red-300 text-sm hover:bg-red-500/20 transition-all disabled:opacity-30 disabled:hover:bg-red-500/10">
                  Remove {person.name}
                </button>
                {person.id === me?.id && <p className="text-white/30 text-[11px]">You can’t remove yourself while signed in.</p>}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
