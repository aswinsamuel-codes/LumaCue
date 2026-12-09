'use client'
import { useEffect } from 'react'
import CostumeSetup from '@/components/timeline/CostumeSetup'
import HotspotSettings from '@/components/costume/HotspotSettings'

/**
 * Costume setup as a side dialog. dancer null = the shared setup; a number =
 * that dancer's own LED counts and pins. Edits update the stage behind it live.
 */
export default function CostumeSetupDialog({ dancer, onDancer, onClose }: { dancer: number | null; onDancer: (d: number | null) => void; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-end bg-black/40 p-4 pt-24" onClick={onClose}>
      <div className="w-full max-w-xl max-h-full overflow-y-auto" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Costume setup">
        <div className="flex items-center justify-between mb-2 px-1">
          <p className="text-white/60 text-[10px] font-mono tracking-widest">
            COSTUME SETUP · {dancer === null ? 'shared by every dancer' : `Dancer ${dancer + 1}'s costume`}
          </p>
          <button
            className="text-[11px] px-2.5 py-1.5 rounded-md border font-mono bg-white/5 border-white/10 text-white/60 hover:bg-white/10 hover:text-white"
            onClick={onClose}
          >
            Done
          </button>
        </div>
        <div className="bg-[#0f0f0f] rounded-xl mb-3">
          <HotspotSettings advanced dancers />
        </div>
        <div className="bg-[#0f0f0f] rounded-xl">
          <CostumeSetup dancer={dancer} onDancer={onDancer} />
        </div>
      </div>
    </div>
  )
}
