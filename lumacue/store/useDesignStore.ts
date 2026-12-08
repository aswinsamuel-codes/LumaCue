import { create } from 'zustand'

/**
 * Pictures of the costume design (a sketch or a photo), front and back. The
 * digital twin draws the front one in place of the plain figure, and the LED
 * line editor shows them behind the figure so the strips can be traced.
 * Saved in this browser (downscaled JPEG data URLs) and in costume design files.
 */
export interface CostumeDesign {
  front?: string
  back?: string
}

interface DesignState extends CostumeDesign {
  setDesign: (patch: { front?: string | null; back?: string | null }) => void
}

const DESIGN_KEY = 'lumacue.costume-design.v1'
/** Largest picture kept (characters of data URL): about 1 MB, so it fits in browser storage with room to spare. */
export const MAX_DESIGN_CHARS = 1_400_000

/** A design picture is a JPEG or PNG data URL of a sensible size; anything else is dropped. */
export function validDesignImage(x: unknown): string | undefined {
  return typeof x === 'string' && x.length <= MAX_DESIGN_CHARS && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(x) ? x : undefined
}

function load(): CostumeDesign {
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(DESIGN_KEY) : null
    const v = raw ? JSON.parse(raw) : null
    return { front: validDesignImage(v?.front), back: validDesignImage(v?.back) }
  } catch {
    return {}
  }
}

export const useDesignStore = create<DesignState>((set) => ({
  ...load(),
  setDesign: (patch) => set((s) => {
    const next: CostumeDesign = { front: s.front, back: s.back }
    for (const k of ['front', 'back'] as const) {
      if (patch[k] === null) next[k] = undefined
      else if (patch[k] !== undefined) next[k] = validDesignImage(patch[k])
    }
    return next
  }),
}))

useDesignStore.subscribe((s, prev) => {
  if (s.front === prev.front && s.back === prev.back) return
  try {
    if (!s.front && !s.back) window.localStorage.removeItem(DESIGN_KEY)
    else window.localStorage.setItem(DESIGN_KEY, JSON.stringify({ front: s.front, back: s.back }))
  } catch { /* storage full or blocked: the picture stays for this session */ }
})

/** Load the design pictures saved in this browser again (after a different person signs in). */
export function reloadDesignFromStorage() {
  useDesignStore.setState(load())
}
