'use client'
import { create } from 'zustand'
import { switchWorkspace, type Profile, type ProfileBook, type Role } from '@/lib/auth/profiles'
import { useDashboardStore } from '@/store/useDashboardStore'
import { useCostumeStore, reloadCostumeFromStorage } from '@/store/useCostumeStore'
import { flushShowSave, reloadShowFromStorage } from '@/store/useShowStore'
import { reloadDesignFromStorage } from '@/store/useDesignStore'
import { reloadFirmwareFromStorage } from '@/store/useFirmwareStore'
import { confirmDialog, noticeDialog } from '@/store/useConfirmStore'
import { reloadAiKeyFromStorage } from '@/store/useAiKeyStore'

/** Who is signed in on this screen (see lib/auth/profiles). */
interface SessionState {
  user: { id: string; name: string; role: Role } | null
  /** The admin's People area is open in place of the tabs. */
  peopleOpen: boolean
  /** The person's own 👤 My profile panel (name, AI key) is open. */
  profileOpen: boolean
}

export const useSessionStore = create<SessionState>(() => ({ user: null, peopleOpen: false, profileOpen: false }))

/** Open `profile`'s workspace (their show, costume, design, firmware records) and unlock. */
export function signIn(book: ProfileBook, profile: Profile, how: string): ProfileBook {
  const next = switchWorkspace(window.localStorage, book, profile.id)
  if (next !== book) {
    reloadShowFromStorage()
    reloadCostumeFromStorage()
    reloadDesignFromStorage()
    reloadFirmwareFromStorage()
  }
  reloadAiKeyFromStorage()
  useSessionStore.setState({ user: { id: profile.id, name: profile.name, role: profile.role } })
  useDashboardStore.getState().addLog('INFO', `${how}: ${profile.name}`)
  useDashboardStore.getState().setAuthenticated(true)
  return next
}

/** Save and lock the screen so the next person can sign in. Refused while a show is running. */
export async function signOut(): Promise<boolean> {
  const user = useSessionStore.getState().user
  if (useCostumeStore.getState().running) {
    await noticeDialog('Stop the show first', ['Signing out locks the screen, and BLACKOUT with it. Stop the show in Show Mode, then sign out.'])
    return false
  }
  const ok = await confirmDialog({
    title: `Sign out${user ? ` ${user.name}` : ''}?`,
    body: ['Your show, costume setup and designs are saved on this computer and come back when you sign in again.', 'The screen locks until someone signs in.'],
    confirmLabel: 'Sign out',
  })
  if (!ok) return false
  flushShowSave()
  useDashboardStore.getState().addLog('INFO', `Signed out${user ? `: ${user.name}` : ''}`)
  useSessionStore.setState({ user: null, peopleOpen: false, profileOpen: false })
  useDashboardStore.getState().setAuthenticated(false)
  return true
}
