'use client'
import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useConfirmStore } from '@/store/useConfirmStore'

/** Renders the open confirm / notice dialog (see useConfirmStore). Mount once. */
export default function ConfirmHost() {
  const pending = useConfirmStore((s) => s.pending)
  const answer = useConfirmStore((s) => s.answer)
  const okRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!pending) return
    okRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); answer(!!pending.notice) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pending, answer])

  const danger = pending?.tone === 'danger'

  return (
    <AnimatePresence>
      {pending && (
        <motion.div key="lc-confirm" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) answer(!!pending.notice) }}>
          <motion.div role="alertdialog" aria-modal="true" aria-labelledby="lc-confirm-title"
            className={`w-full max-w-md rounded-2xl border ${danger ? 'border-red-500/30' : 'border-purple-500/30'} bg-[#111] shadow-2xl shadow-black/60 overflow-hidden`}
            initial={{ scale: 0.95, y: 8 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 8 }} transition={{ duration: 0.15 }}>
            <div className={`h-1 bg-gradient-to-r ${danger ? 'from-red-500 via-orange-500 to-red-500' : 'from-cyan-500 via-purple-500 to-pink-500'}`} />
            <div className="p-6 space-y-3">
              <h2 id="lc-confirm-title" className="text-white font-semibold text-base">{pending.title}</h2>
              {pending.body?.map((line, i) => (
                <p key={i} className="text-white/60 text-sm leading-relaxed">{line}</p>
              ))}
            </div>
            <div className="flex justify-end gap-2 px-6 pb-5">
              {!pending.notice && (
                <button type="button" onClick={() => answer(false)}
                  className="px-4 py-2 rounded-lg border border-white/10 bg-white/5 text-white/70 text-sm hover:bg-white/10 transition-all">
                  {pending.cancelLabel ?? 'Cancel'}
                </button>
              )}
              <button ref={okRef} type="button" onClick={() => answer(true)}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all active:scale-95 ${danger
                  ? 'bg-red-500/80 hover:bg-red-500 text-white'
                  : 'bg-gradient-to-r from-cyan-500 via-purple-500 to-pink-500 text-white hover:opacity-90'}`}>
                {pending.confirmLabel ?? 'OK'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
