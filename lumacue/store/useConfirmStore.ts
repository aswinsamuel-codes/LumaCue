import { create } from 'zustand'

/**
 * LumaCue's own confirm / notice dialog, in place of the browser's
 * window.confirm and window.alert (which look like a web page, block the
 * whole app and can't be styled). Rendered once by <ConfirmHost />.
 */
export interface ConfirmRequest {
  title: string
  /** Lines of explanation, shown as separate paragraphs. */
  body?: string[]
  confirmLabel?: string
  cancelLabel?: string
  /** 'danger' paints the confirm button red (deleting, removing). */
  tone?: 'danger' | 'normal'
  /** A notice with only an OK button. */
  notice?: boolean
}

interface Pending extends ConfirmRequest {
  resolve: (ok: boolean) => void
}

interface ConfirmState {
  pending: Pending | null
  ask: (req: ConfirmRequest) => Promise<boolean>
  answer: (ok: boolean) => void
}

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  pending: null,
  ask: (req) => new Promise<boolean>((resolve) => {
    get().pending?.resolve(false)   // a newer question replaces an open one
    set({ pending: { ...req, resolve } })
  }),
  answer: (ok) => {
    const p = get().pending
    if (!p) return
    set({ pending: null })
    p.resolve(ok)
  },
}))

/** Ask a yes/no question in LumaCue's own dialog. Resolves true on confirm. */
export const confirmDialog = (req: ConfirmRequest) => useConfirmStore.getState().ask(req)

/** Show a notice with an OK button. */
export const noticeDialog = (title: string, body?: string[]) =>
  useConfirmStore.getState().ask({ title, body, notice: true, confirmLabel: 'OK' }).then(() => undefined)
