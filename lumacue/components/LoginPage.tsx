'use client'
import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import LogoMark from '@/components/LogoMark'
import { AttemptLimiter, createPasscode, validateNewPasscode, verifyPasscode } from '@/lib/auth/passcode'
import {
  MAX_NAME, addProfile, canRemove, deleteProfile, loadProfiles, updateProfile, validateProfileName,
  type Profile, type ProfileBook,
} from '@/lib/auth/profiles'
import { signIn } from '@/store/useSessionStore'
import { confirmDialog } from '@/store/useConfirmStore'

/**
 * pick: choose who you are · unlock: that person's code · new: add a person (the admin's code approves it)
 * change: change that person's code · remove: their code, then delete them and their work
 * recover: forgot the code: a reset code printed in LumaCue's terminal, then a new code (work kept)
 */
type Mode = 'loading' | 'pick' | 'unlock' | 'new' | 'change' | 'remove' | 'recover'

const INPUT = 'w-full bg-black/40 border border-white/10 rounded-lg px-4 py-3 text-white font-mono text-sm focus:outline-none focus:border-purple-500/50 transition-all disabled:opacity-50'

function Initials({ name }: { name: string }) {
  const letters = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')
  return (
    <span className="w-9 h-9 shrink-0 rounded-full bg-gradient-to-br from-cyan-500/40 via-purple-500/40 to-pink-500/40 border border-white/10 flex items-center justify-center text-white text-xs font-bold">
      {letters || '?'}
    </span>
  )
}

export default function LoginPage() {
  const [mode, setMode] = useState<Mode>('loading')
  const [book, setBook] = useState<ProfileBook>({ v: 1, profiles: [], active: null })
  const [who, setWho] = useState<Profile | null>(null)
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [confirm, setConfirm] = useState('')
  const [current, setCurrent] = useState('')   // 'change': the code in use now · 'new': the admin's code · 'recover': the reset code
  const [resetSent, setResetSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [lockMs, setLockMs] = useState(0)
  const limiter = useMemo(() => new AttemptLimiter(), [])
  const [shakeKey, setShakeKey] = useState(0)

  // localStorage exists only in the browser, so read it after mount (the server render shows 'loading').
  useEffect(() => {
    const b = loadProfiles(window.localStorage)
    const last = b.profiles.find((p) => p.id === b.active) ?? (b.profiles.length === 1 ? b.profiles[0] : null)
    /* eslint-disable react-hooks/set-state-in-effect -- one-time read of browser-only storage */
    setBook(b)
    setWho(last)
    setMode(b.profiles.length === 0 ? 'new' : last ? 'unlock' : 'pick')
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [])

  // Count down a lockout.
  useEffect(() => {
    if (lockMs <= 0) return
    const id = setInterval(() => setLockMs(limiter.remainingMs()), 250)
    return () => clearInterval(id)
  }, [lockMs, limiter])

  const go = (m: Mode, p: Profile | null = who) => {
    setMode(m); setWho(p); setName(''); setCode(''); setConfirm(''); setCurrent(''); setError(null); setResetSent(false)
  }

  const fail = (msg: string) => {
    setShakeKey((k) => k + 1)
    setError(msg)
  }

  /** Check `typed` against `p`'s code, counting wrong tries. */
  const check = async (p: Profile, typed: string): Promise<boolean> => {
    if (await verifyPasscode(typed, p.passcode)) { limiter.succeed(); return true }
    limiter.fail()
    const wait = limiter.remainingMs()
    setLockMs(wait)
    fail(wait > 0 ? 'Too many wrong codes' : 'Wrong access code')
    return false
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy || mode === 'pick' || mode === 'loading') return
    setError(null)
    if (mode === 'new') {
      const problem = validateProfileName(name, book) ?? validateNewPasscode(code, confirm)
      if (problem) return fail(problem)
      if (book.profiles.length && limiter.remainingMs() > 0) return
      setBusy(true)
      if (book.profiles.length) {
        // Only the admin adds people: their code approves it.
        const admins = book.profiles.filter((p) => p.role === 'admin')
        let approved = false
        for (const a of admins) if (await verifyPasscode(current, a.passcode)) { approved = true; break }
        if (!approved) {
          setBusy(false); setCurrent('')
          limiter.fail()
          const wait = limiter.remainingMs()
          setLockMs(wait)
          return fail(wait > 0 ? 'Too many wrong codes' : 'That isn’t the admin’s access code')
        }
        limiter.succeed()
      }
      const added = addProfile(window.localStorage, book, name, await createPasscode(code))
      signIn(added.book, added.profile, book.profiles.length ? 'New person added by the admin, signed in' : 'Admin created, signed in')
      return
    }
    if (mode === 'recover') {
      if (!who) return
      if (!resetSent) {
        setBusy(true)
        const res = await fetch('/api/recover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'start', name: who.name }) }).catch(() => null)
        setBusy(false)
        if (!res?.ok) return fail('Couldn’t reach the LumaCue server. Is it still running?')
        setResetSent(true)
        return
      }
      const problem = validateNewPasscode(code, confirm)
      if (problem) return fail(problem)
      setBusy(true)
      const res = await fetch('/api/recover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'check', name: who.name, code: current }) })
        .then((r) => r.json() as Promise<{ ok: boolean; reason?: string }>).catch(() => null)
      if (!res?.ok) {
        setBusy(false); setCurrent('')
        if (res?.reason === 'wrong') return fail('That reset code is wrong. Check the terminal and try again')
        setResetSent(false)
        return fail(res?.reason === 'expired' ? 'The reset code expired. Get a new one'
          : res?.reason === 'locked' ? 'Too many wrong reset codes. Get a new one'
          : 'No reset code is waiting (the server may have restarted). Get a new one')
      }
      const p = { ...who, passcode: await createPasscode(code) }
      const next = updateProfile(window.localStorage, book, p.id, { passcode: p.passcode })
      signIn(next, p, 'Access code reset from the terminal, signed in')
      return
    }
    if (!who || limiter.remainingMs() > 0) return
    if (mode === 'change') {
      const problem = validateNewPasscode(code, confirm)
      if (problem) return fail(problem)
      setBusy(true)
      if (!(await check(who, current))) { setBusy(false); setCurrent(''); return }
      const p = { ...who, passcode: await createPasscode(code) }
      const next = updateProfile(window.localStorage, book, p.id, { passcode: p.passcode })
      signIn(next, p, 'Access code changed, signed in')
      return
    }
    setBusy(true)
    const ok = await check(who, code)
    setBusy(false)
    if (!ok) { setCode(''); return }
    if (mode === 'unlock') { signIn(book, who, 'Signed in'); return }
    // remove
    if (!canRemove(book, who.id)) { go('unlock'); fail('The admin can’t be removed. Sign in as admin and make someone else admin first'); return }
    const sure = await confirmDialog({
      title: `Remove ${who.name} from this computer?`,
      body: [`${who.name}’s show, cues, costume setup and design pictures on this computer are deleted. Export anything worth keeping first.`, 'This can’t be undone.'],
      confirmLabel: `Remove ${who.name}`, tone: 'danger',
    })
    if (!sure) { go('unlock'); return }
    const next = deleteProfile(window.localStorage, book, who.id)
    setBook(next)
    go(next.profiles.length ? 'pick' : 'new', null)
  }

  const locked = lockMs > 0

  return (
    <div className="flex items-center justify-center min-h-screen bg-[#0A0A0A] relative overflow-hidden">
      {/* Background: slow LED-coloured light sweeps */}
      <div className="fixed inset-0 pointer-events-none">
        <motion.div className="absolute -top-1/4 -left-1/4 w-[70vw] h-[70vw] rounded-full blur-3xl bg-cyan-500/10"
          animate={{ x: ['0%', '25%', '0%'], y: ['0%', '15%', '0%'] }} transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }} />
        <motion.div className="absolute -bottom-1/4 -right-1/4 w-[70vw] h-[70vw] rounded-full blur-3xl bg-fuchsia-500/10"
          animate={{ x: ['0%', '-20%', '0%'], y: ['0%', '-10%', '0%'] }} transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }} />
        <motion.div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[40vw] h-[40vw] rounded-full blur-3xl bg-violet-500/10"
          animate={{ scale: [1, 1.15, 1] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }} />
      </div>

      <motion.div className="relative z-10 w-full max-w-md p-8"
        initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: 'easeOut' }}>
        <div className="flex flex-col items-center mb-8">
          <div className="relative mb-5">
            <LogoMark size={104} />
            <div className="absolute inset-0 rounded-[28px] bg-gradient-to-br from-cyan-400 via-purple-500 to-pink-500 blur-2xl opacity-30 -z-10" />
          </div>
          <motion.h1 className="text-white text-3xl font-bold tracking-widest mb-1"
            initial={{ opacity: 0, letterSpacing: '0.5em' }} animate={{ opacity: 1, letterSpacing: '0.1em' }}
            transition={{ delay: 0.9, duration: 0.8 }}>
            Luma<span className="text-white/40">Cue</span>
          </motion.h1>
          <motion.p className="text-white/30 text-sm font-mono tracking-wider"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.4, duration: 0.6 }}>
            LED DANCE SHOW CONTROL
          </motion.p>
        </div>

        {mode === 'pick' && (
          <motion.div className="space-y-3" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4, duration: 0.4 }}>
            <p className="text-white/50 text-xs font-mono tracking-wider text-center">WHO’S SIGNING IN?</p>
            <div className="rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm p-2 space-y-1 max-h-[46vh] overflow-y-auto">
              {book.profiles.map((p) => (
                <button key={p.id} type="button" onClick={() => go('unlock', p)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-white/10 transition-all text-left">
                  <Initials name={p.name} />
                  <span className="text-white text-sm truncate flex-1">{p.name}</span>
                  {p.role === 'admin' && <span className="text-amber-300/80 text-[10px] font-mono border border-amber-300/30 rounded px-1">ADMIN</span>}
                  {p.id === book.active && <span className="text-white/30 text-[10px] font-mono">LAST SIGNED IN</span>}
                </button>
              ))}
              <button type="button" onClick={() => go('new', null)}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border border-dashed border-white/15 hover:bg-white/10 transition-all text-left">
                <span className="w-9 h-9 shrink-0 rounded-full border border-dashed border-white/20 flex items-center justify-center text-white/60">＋</span>
                <span className="text-white/70 text-sm">New person</span>
              </button>
            </div>
            <p className="text-white/25 text-[11px] text-center">
              Each person has their own access code, show, cues and costume setup on this computer.
            </p>
          </motion.div>
        )}

        {mode !== 'loading' && mode !== 'pick' && (
          <motion.form onSubmit={handleSubmit} className="space-y-4"
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4, duration: 0.4 }}>
            <motion.div key={shakeKey}
              animate={error ? { x: [0, -10, 10, -6, 6, 0] } : {}} transition={{ duration: 0.4 }}
              className="rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm p-6 space-y-3">
              {who && mode !== 'new' && (
                <div className="flex items-center gap-3 pb-1">
                  <Initials name={who.name} />
                  <span className="text-white text-sm truncate">{who.name}</span>
                  {who.role === 'admin' && <span className="text-amber-300/80 text-[10px] font-mono border border-amber-300/30 rounded px-1">ADMIN</span>}
                </div>
              )}
              {mode === 'new' && (<>
                <p className="text-white/60 text-sm">
                  {book.profiles.length
                    ? 'Add a person. They get their own access code and their own empty show and costume setup. The admin approves it with their code.'
                    : 'First start: you become the admin of this show laptop. Type your name and choose an access code. Only a salted hash is saved on this computer.'}
                </p>
                <label className="block text-white/50 text-xs font-mono tracking-wider" htmlFor="lc-name">NAME</label>
                <input id="lc-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_NAME}
                  autoComplete="username" placeholder="e.g. Aswin" disabled={busy} autoFocus className={INPUT} />
                {book.profiles.length > 0 && (<>
                  <label className="block text-white/50 text-xs font-mono tracking-wider" htmlFor="lc-admin">ADMIN ACCESS CODE</label>
                  <input id="lc-admin" type="password" value={current} onChange={(e) => setCurrent(e.target.value)}
                    autoComplete="off" maxLength={128} placeholder="The admin types theirs to approve" disabled={locked || busy} className={INPUT} />
                </>)}
              </>)}
              {mode === 'recover' && (<>
                <p className="text-white/60 text-sm">
                  {resetSent
                    ? 'A reset code is now in the terminal where LumaCue runs (the “npm run dev” window). Type it here, then choose a new access code. Shows, cues and dancers stay as they are.'
                    : `Forgot ${who?.name ?? 'your'}’s code? LumaCue prints a one-time reset code in the terminal it runs in, so only someone at this computer can read it. Shows, cues and dancers stay as they are.`}
                </p>
                {resetSent && (<>
                  <label className="block text-white/50 text-xs font-mono tracking-wider" htmlFor="lc-reset">RESET CODE FROM THE TERMINAL</label>
                  <input id="lc-reset" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="one-time-code" maxLength={12}
                    placeholder="XXXX-XXXX" disabled={busy} autoFocus className={`${INPUT} uppercase tracking-widest`} />
                </>)}
              </>)}
              {mode === 'change' && (<>
                <p className="text-white/60 text-sm">Type the code that works now, then the new one twice.</p>
                <label className="block text-white/50 text-xs font-mono tracking-wider" htmlFor="lc-current">CURRENT ACCESS CODE</label>
                <input id="lc-current" type="password" value={current} onChange={(e) => setCurrent(e.target.value)}
                  autoComplete="current-password" maxLength={128} placeholder="The code that works now" disabled={locked || busy} autoFocus className={INPUT} />
              </>)}
              {mode === 'remove' && (
                <p className="text-white/60 text-sm">To remove {who?.name} and their saved work from this computer, type their access code.</p>
              )}
              {(mode !== 'recover' || resetSent) && (<>
              <label className="block text-white/50 text-xs font-mono tracking-wider" htmlFor="lc-code">
                {mode === 'unlock' || mode === 'remove' ? 'ACCESS CODE' : 'NEW ACCESS CODE'}
              </label>
              <input id="lc-code" type="password" value={code} onChange={(e) => setCode(e.target.value)}
                autoComplete={mode === 'unlock' || mode === 'remove' ? 'current-password' : 'new-password'} maxLength={128}
                placeholder={mode === 'unlock' || mode === 'remove' ? 'Enter access code' : 'At least 6 characters'}
                disabled={locked || busy} autoFocus={mode === 'unlock' || mode === 'remove'}
                className={`${INPUT} ${error ? 'border-red-500/50' : ''}`} />
              </>)}
              {(mode === 'new' || mode === 'change' || (mode === 'recover' && resetSent)) && (
                <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password" maxLength={128} placeholder="Type it again" aria-label="Confirm access code"
                  disabled={busy} className={INPUT} />
              )}
              {error && (
                <p className="text-red-400 text-xs font-mono" role="alert">
                  ⚠ {error}{locked ? ` — try again in ${Math.ceil(lockMs / 1000)} s` : ''}
                </p>
              )}
            </motion.div>

            <button type="submit" disabled={locked || busy}
              className={`w-full py-3 rounded-lg text-white font-semibold text-sm tracking-wider hover:opacity-90 transition-all active:scale-95 disabled:opacity-40 disabled:active:scale-100 ${mode === 'remove' ? 'bg-red-500/80' : 'bg-gradient-to-r from-cyan-500 via-purple-500 to-pink-500'}`}>
              {busy ? 'CHECKING…'
                : mode === 'new' ? (book.profiles.length ? 'ADD AND SIGN IN' : 'CREATE ACCESS CODE')
                : mode === 'change' ? 'CHANGE CODE AND SIGN IN'
                : mode === 'remove' ? 'REMOVE…'
                : mode === 'recover' ? (resetSent ? 'RESET CODE AND SIGN IN' : 'SHOW A RESET CODE IN THE TERMINAL')
                : 'SIGN IN'}
            </button>
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
              {mode === 'unlock' && (<>
                <button type="button" onClick={() => go('recover')} className="text-white/40 hover:text-white text-xs font-mono underline">Forgot access code?</button>
                <button type="button" onClick={() => go('change')} className="text-white/40 hover:text-white text-xs font-mono underline">Change access code</button>
                <button type="button" onClick={() => go('remove')} className="text-white/30 hover:text-red-300 text-xs font-mono underline">Remove person</button>
              </>)}
              {(mode === 'change' || mode === 'remove' || mode === 'recover') && (
                <button type="button" onClick={() => go('unlock')} className="text-white/40 hover:text-white text-xs font-mono underline">← Back to sign in</button>
              )}
              {book.profiles.length > 0 && (
                <button type="button" onClick={() => go('pick', null)} className="text-white/40 hover:text-white text-xs font-mono underline">
                  {mode === 'new' ? '← Back' : 'Not you? Switch person'}
                </button>
              )}
            </div>
            <p className="text-white/25 text-[11px] text-center">
              Codes are saved in this browser only. Chrome, Safari and the desktop app each keep their own people.
            </p>
          </motion.form>
        )}

        <div className="mt-8 text-center">
          <p className="text-white/30 text-xs font-mono tracking-wider">Powered by Aswin Samuel</p>
          <p className="text-white/10 text-xs font-mono mt-1">Open source · local only</p>
        </div>
      </motion.div>
    </div>
  )
}
