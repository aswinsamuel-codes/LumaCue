import { create } from 'zustand'

/** Per-viewer display preferences (this browser only). */
const KEY = 'lumacue.view.v1'

interface ViewPrefs {
  view3d: boolean
  /** Show Mode: the simulated stage and the SIMULATE base station (off once the real costumes are in use). */
  simulation: boolean
}

function load(): ViewPrefs {
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(KEY) : null
    const v = raw ? JSON.parse(raw) : null
    return { view3d: v?.view3d === true, simulation: v?.simulation === true }
  } catch {
    return { view3d: false, simulation: false }
  }
}

interface ViewState extends ViewPrefs {
  setView3d: (v: boolean) => void
  setSimulation: (v: boolean) => void
}

export const useViewStore = create<ViewState>((set, get) => {
  const save = () => {
    const { view3d, simulation } = get()
    try { window.localStorage.setItem(KEY, JSON.stringify({ view3d, simulation })) } catch { /* storage blocked */ }
  }
  return {
    ...load(),
    setView3d: (view3d) => { set({ view3d }); save() },
    setSimulation: (simulation) => { set({ simulation }); save() },
  }
})
