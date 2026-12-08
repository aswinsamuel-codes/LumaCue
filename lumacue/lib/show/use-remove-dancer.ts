'use client'
import { useShowStore } from '@/store/useShowStore'
import { useCostumeStore } from '@/store/useCostumeStore'
import { useFirmwareStore } from '@/store/useFirmwareStore'
import { useDashboardStore } from '@/store/useDashboardStore'
import { confirmDialog, noticeDialog } from '@/store/useConfirmStore'

/**
 * Remove a dancer, after asking in LumaCue's own dialog: their clips, own LED
 * counts and pins and firmware record go, and later dancers move up one.
 * Resolves true if removed.
 */
export function useRemoveDancer() {
  const dancers = useShowStore((s) => s.project.dancers)
  return async (dancer: number): Promise<boolean> => {
    if (dancers <= 1) {
      await noticeDialog('A show needs at least one dancer.')
      return false
    }
    const clips = useShowStore.getState().project.clips.filter((c) => c.track === dancer).length
    const body = [
      `${clips ? `Their ${clips} clip${clips === 1 ? '' : 's'} on the Dancer ${dancer + 1} track and their` : 'Their'} own LED counts and pins are deleted. Clips on “All costumes” stay.`,
      ...(dancer < dancers - 1
        ? [`Dancers ${dancer + 2}–${dancers} move up one (Dancer ${dancer + 2} becomes Dancer ${dancer + 1}): re-flash their suits so each knows its new number.`]
        : []),
      'This can’t be undone.',
    ]
    const ok = await confirmDialog({ title: `Remove Dancer ${dancer + 1} from the show?`, body, confirmLabel: `Remove Dancer ${dancer + 1}`, tone: 'danger' })
    if (!ok || useShowStore.getState().project.dancers !== dancers) return false
    useShowStore.getState().removeDancer(dancer)
    useCostumeStore.getState().removeDancerSetup(dancer)
    useFirmwareStore.getState().removeDancer(dancer)
    useDashboardStore.getState().addLog('ACTION', `Dancer ${dancer + 1} removed from the show (${dancers - 1} dancer${dancers - 1 === 1 ? '' : 's'} now)`)
    return true
  }
}
