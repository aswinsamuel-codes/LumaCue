import { isEdited } from '@/lib/show/music-edit'
import type { MusicEdit } from '@/lib/show/music-edit'
import { create } from 'zustand'
import { ALL_DANCERS, makeId, parseShowProject, starterProject } from '@/lib/show/model'
import type { Clip, EffectId, ShowProject, ShowSection } from '@/lib/show/model'
import { spreadAcrossDancers } from '@/lib/show/spread'
import type { SpreadOrder } from '@/lib/show/spread'
import type { CustomAnimation } from '@/lib/show/animation'
import { MAX_ANIMATIONS, MAX_NAME_LENGTH } from '@/lib/show/animation'
import { clipsWithoutDancer } from '@/lib/show/dancers'
import { splitClip, trimClip } from '@/lib/show/trim'
import type { TrimEdge } from '@/lib/show/trim'

/** What undo/redo restores: the clips and the sections. */
interface Snapshot {
  clips: Clip[]
  sections?: ShowSection[]
  music?: MusicEdit
  lengthMs?: number
}

const STORAGE_KEY = 'lumacue.show.v1'
const HISTORY_LIMIT = 100

function loadSaved(): ShowProject {
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null
    // Repaired the same way as an opened file, so one bad save can't crash every reload.
    const parsed = raw ? parseShowProject(JSON.parse(raw)) : null
    if (parsed?.ok) return parsed.project
  } catch {
    // Private window or blocked storage: start fresh.
  }
  return starterProject()
}

let saveTimer: ReturnType<typeof setTimeout> | null = null
function saveSoon(project: ShowProject) {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(project))
    } catch {
      // Storage full or blocked — the Export button still works.
    }
  }, 400)
}

interface ShowState {
  project: ShowProject
  selectedClipId: string | null
  selectedTrack: number
  lastEffect: EffectId
  lastColor: string
  past: Snapshot[]
  future: Snapshot[]

  /** Call once before a change that should be one undo step (a drag calls it on pointer-down). */
  checkpoint: () => void
  /** Replace the sections. undoable = false for typing in a field (one step per field, not per key). */
  setSections: (sections: ShowSection[], undoable?: boolean) => void
  undo: () => void
  redo: () => void

  selectClip: (id: string | null) => void
  selectTrack: (track: number) => void
  /** The music is selected on the timeline: the side panel shows its cut options. */
  musicSelected: boolean
  selectMusic: (on: boolean) => void
  /** anim: the custom animation to play (effect 'custom'). */
  addClip: (track: number, startMs: number, effect?: EffectId, anim?: string) => void
  /** New custom animation; returns its id, or null if the show already has the most allowed. */
  addAnimation: (name: string, code: string) => string | null
  updateAnimation: (id: string, patch: Partial<Omit<CustomAnimation, 'id'>>) => void
  /** Removes the animation and the clips that play it (one undo step for the clips). */
  deleteAnimation: (id: string) => void
  updateClip: (id: string, patch: Partial<Omit<Clip, 'id'>>) => void
  deleteClip: (id: string) => void
  duplicateClip: (id: string) => void
  /** Move the clip's start or end to the playhead (one undo step); false if the playhead isn't inside the clip. */
  trimClip: (id: string, edge: TrimEdge, atMs: number) => boolean
  /** Cut the clip in two at the playhead (one undo step); the second half is selected. False if the playhead isn't inside it. */
  splitClip: (id: string, atMs: number) => boolean
  setProject: (patch: Partial<Omit<ShowProject, 'version' | 'clips'>>) => void
  /** Move or cut the music on the timeline (one undo step); null puts the whole song back at 0:00. */
  setMusic: (music: MusicEdit | null, lengthMs?: number) => void
  replaceProject: (project: ShowProject) => void
  /** Take a dancer out of the show: their clips go, later dancers move up one. Clears undo (it can't be undone). */
  removeDancer: (dancer: number) => void
  /** Swap the project without clearing undo (used when only show-level settings change). */
  replaceProjectKeepHistory: (project: ShowProject) => void
  /** Adds generated clips as one undo step, optionally replacing everything. */
  applyClips: (clips: Clip[], replace: boolean) => void
  /** Replace a clip with a staggered copy on every dancer's track (one undo step). */
  spreadClip: (id: string, stepMs: number, order: SpreadOrder) => void
}

export const useShowStore = create<ShowState>((set, get) => {
  const commit = (clips: Clip[], extra: Partial<ShowState> = {}) => {
    const project = { ...get().project, clips }
    set({ project, ...extra })
    saveSoon(project)
  }
  const snapshot = (): Snapshot => ({ clips: get().project.clips, sections: get().project.sections, music: get().project.music, lengthMs: get().project.lengthMs })
  const restore = (snap: Snapshot, extra: Partial<ShowState>) => {
    const { sections: _old, music: _oldMusic, ...rest } = get().project
    void _old
    // Undoing a music move or cut also puts back the show length it changed (other steps leave the length alone).
    const musicChanged = JSON.stringify(snap.music ?? null) !== JSON.stringify(_oldMusic ?? null)
    const project: ShowProject = {
      ...rest, clips: snap.clips,
      ...(musicChanged && snap.lengthMs ? { lengthMs: snap.lengthMs } : {}),
      ...(snap.sections ? { sections: snap.sections } : {}),
      ...(snap.music ? { music: snap.music } : {}),
    }
    set({ project, ...extra })
    saveSoon(project)
  }

  return {
    project: loadSaved(),
    selectedClipId: null,
    musicSelected: false,
    selectMusic: (on) => set(on ? { musicSelected: true, selectedClipId: null } : { musicSelected: false }),
    selectedTrack: ALL_DANCERS,
    lastEffect: 'solid',
    lastColor: '#00E5FF',
    past: [],
    future: [],

    checkpoint: () => set((s) => ({ past: [...s.past.slice(-HISTORY_LIMIT + 1), snapshot()], future: [] })),

    undo: () => {
      const { past } = get()
      if (!past.length) return
      restore(past[past.length - 1], { past: past.slice(0, -1), future: [snapshot(), ...get().future] })
    },

    redo: () => {
      const { future } = get()
      if (!future.length) return
      restore(future[0], { future: future.slice(1), past: [...get().past, snapshot()] })
    },

    setSections: (sections, undoable = true) => {
      if (undoable) get().checkpoint()
      const { sections: _old, ...rest } = get().project
      void _old
      const project: ShowProject = sections.length ? { ...rest, sections: [...sections].sort((a, b) => a.startMs - b.startMs) } : rest
      set({ project })
      saveSoon(project)
    },

    selectClip: (id) => {
      const clip = get().project.clips.find((c) => c.id === id)
      set(clip ? { selectedClipId: id, selectedTrack: clip.track, musicSelected: false } : { selectedClipId: null, musicSelected: false })
    },

    selectTrack: (track) => set({ selectedTrack: track }),

    addClip: (track, startMs, effect, anim) => {
      const { lastEffect, lastColor, project } = get()
      const fx = effect ?? lastEffect
      if (fx === 'custom' && !project.animations?.some((a) => a.id === anim)) return
      get().checkpoint()
      const durationMs = 2000
      const clip: Clip = {
        id: makeId(),
        track,
        startMs: Math.max(0, Math.min(startMs, project.lengthMs - 100)),
        durationMs: Math.min(durationMs, project.lengthMs - Math.max(0, startMs)) || durationMs,
        effect: fx,
        color: lastColor,
        color2: fx === 'custom' ? '#00E5FF' : '#000000',
        zones: [],
        speed: 50,
        ...(fx === 'custom' ? { anim } : {}),
      }
      // A custom clip needs its animation, so "last effect" stays a built-in one.
      commit([...project.clips, clip], { selectedClipId: clip.id, selectedTrack: track, ...(fx === 'custom' ? {} : { lastEffect: fx }) })
    },

    addAnimation: (name, code) => {
      const { project } = get()
      const anims = project.animations ?? []
      if (anims.length >= MAX_ANIMATIONS) return null
      const id = makeId()
      get().setProject({ animations: [...anims, { id, name: name.trim().slice(0, MAX_NAME_LENGTH) || 'Animation', code }] })
      return id
    },

    updateAnimation: (id, patch) => {
      const anims = (get().project.animations ?? []).map((a) => (a.id === id
        ? { ...a, ...patch, ...(patch.name !== undefined ? { name: patch.name.slice(0, MAX_NAME_LENGTH) } : {}) }
        : a))
      get().setProject({ animations: anims })
    },

    deleteAnimation: (id) => {
      const { project } = get()
      if (project.clips.some((c) => c.anim === id)) {
        get().checkpoint()
        commit(project.clips.filter((c) => c.anim !== id), { selectedClipId: null })
      }
      const anims = (get().project.animations ?? []).filter((a) => a.id !== id)
      const { animations: _old, ...rest } = get().project
      void _old
      get().replaceProjectKeepHistory(anims.length ? { ...rest, animations: anims } : rest)
    },

    updateClip: (id, patch) => {
      const clips = get().project.clips.map((c) => (c.id === id ? { ...c, ...patch } : c))
      const extra: Partial<ShowState> = {}
      if (patch.color) extra.lastColor = patch.color
      if (patch.effect && patch.effect !== 'custom') extra.lastEffect = patch.effect
      if (patch.track !== undefined && id === get().selectedClipId) extra.selectedTrack = patch.track
      commit(clips, extra)
    },

    deleteClip: (id) => {
      get().checkpoint()
      commit(get().project.clips.filter((c) => c.id !== id), { selectedClipId: null })
    },

    duplicateClip: (id) => {
      const c = get().project.clips.find((x) => x.id === id)
      if (!c) return
      get().checkpoint()
      const copy = { ...c, id: makeId(), startMs: Math.min(c.startMs + c.durationMs, get().project.lengthMs - 100) }
      commit([...get().project.clips, copy], { selectedClipId: copy.id })
    },

    trimClip: (id, edge, atMs) => {
      const c = get().project.clips.find((x) => x.id === id)
      const patch = c && trimClip(c, edge, atMs)
      if (!patch) return false
      get().checkpoint()
      commit(get().project.clips.map((x) => (x.id === id ? { ...x, ...patch } : x)))
      return true
    },

    splitClip: (id, atMs) => {
      const c = get().project.clips.find((x) => x.id === id)
      const halves = c && splitClip(c, atMs, makeId())
      if (!halves) return false
      get().checkpoint()
      commit([...get().project.clips.filter((x) => x.id !== id), ...halves], { selectedClipId: halves[1].id })
      return true
    },

    setMusic: (music, lengthMs) => {
      get().checkpoint()
      const { music: _old, ...rest } = get().project
      void _old
      const project: ShowProject = {
        ...rest,
        ...(isEdited(music ?? undefined) ? { music: music! } : {}),
        ...(lengthMs !== undefined ? { lengthMs: Math.max(1000, Math.round(lengthMs)) } : {}),
      }
      set({ project })
      saveSoon(project)
    },

    setProject: (patch) => {
      const project = { ...get().project, ...patch }
      set({ project })
      saveSoon(project)
    },

    spreadClip: (id, stepMs, order) => {
      const { project } = get()
      const c = project.clips.find((x) => x.id === id)
      if (!c) return
      get().checkpoint()
      const copies = spreadAcrossDancers(c, project.dancers, stepMs, order, project.lengthMs)
      commit([...project.clips.filter((x) => x.id !== id), ...copies], { selectedClipId: copies[0]?.id ?? null, selectedTrack: copies[0]?.track ?? ALL_DANCERS })
    },

    applyClips: (clips, replace) => {
      get().checkpoint()
      commit(replace ? clips : [...get().project.clips, ...clips], { selectedClipId: null })
    },

    removeDancer: (dancer) => {
      const { project, selectedTrack } = get()
      if (project.dancers <= 1 || dancer < 0 || dancer >= project.dancers) return
      const next = { ...project, dancers: project.dancers - 1, clips: clipsWithoutDancer(project.clips, dancer) }
      const track = selectedTrack === ALL_DANCERS || selectedTrack < dancer ? selectedTrack : selectedTrack === dancer ? ALL_DANCERS : selectedTrack - 1
      set({ project: next, past: [], future: [], selectedClipId: null, selectedTrack: track })
      saveSoon(next)
    },

    replaceProjectKeepHistory: (project) => {
      set({ project })
      saveSoon(project)
    },

    replaceProject: (project) => {
      set({ project, past: [], future: [], selectedClipId: null, selectedTrack: ALL_DANCERS })
      saveSoon(project)
    },
  }
})

/** Write a pending save now (before someone signs out, so it lands in their workspace). */
export function flushShowSave() {
  if (!saveTimer) return
  clearTimeout(saveTimer)
  saveTimer = null
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(useShowStore.getState().project)) } catch { /* storage full or blocked */ }
}

/** Load the show saved in this browser again (after a different person signs in). */
export function reloadShowFromStorage() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
  useShowStore.setState({ project: loadSaved(), past: [], future: [], selectedClipId: null, selectedTrack: ALL_DANCERS })
}
