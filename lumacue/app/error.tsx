'use client'
import { useEffect } from 'react'

/**
 * If a part of the page crashes, show this instead of a blank screen. The show,
 * costume setup and profiles are already saved in this browser, so trying
 * again (or reloading) loses nothing. Costumes keep playing their stored show.
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error('LumaCue crashed:', error) }, [error])
  return (
    <main className="min-h-screen flex items-center justify-center bg-[#0a0a0a] p-6">
      <div className="max-w-md rounded-xl border border-white/10 bg-white/5 p-6 text-center">
        <p className="text-white text-lg font-semibold mb-2">Something went wrong on this screen</p>
        <p className="text-white/50 text-sm mb-5">
          Your show and settings are saved. Costumes on stage keep playing their stored show. Try again, or reload LumaCue.
        </p>
        <div className="flex justify-center gap-2">
          <button onClick={reset} className="px-4 py-2 rounded-md bg-purple-500/30 border border-purple-500/60 text-purple-100 text-sm">Try again</button>
          <button onClick={() => window.location.reload()} className="px-4 py-2 rounded-md bg-white/5 border border-white/15 text-white/70 text-sm">Reload</button>
        </div>
      </div>
    </main>
  )
}
