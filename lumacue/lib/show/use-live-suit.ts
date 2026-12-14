'use client'
/**
 * Show Studio's live preview on the real costumes: while the Wi-Fi link is on,
 * every preview frame (playing, paused or scrubbing) goes to the costumes, so
 * they show exactly what the stage preview shows, with no firmware upload.
 * Show Mode still plays the show stored in the costume firmware.
 */
import { useEffect, useMemo, useRef } from 'react'
import { buildLayout } from '@/lib/show/body'
import { zonesForDancer } from '@/lib/show/model'
import type { ShowProject } from '@/lib/show/model'
import { renderDancer } from '@/lib/show/render'
import { useCostumeStore } from '@/store/useCostumeStore'

/** ~30 frames per second is plenty for a preview and light on a phone hotspot. */
export const LIVE_FRAME_MS = 33
/** Resend the frame this often while nothing changes (the costume gives up after ~1.5 s). */
export const LIVE_KEEPALIVE_MS = 500

/** One dancer's frame as bytes, from the renderer's 0–255 floats. */
export function frameBytes(f: Float32Array, total: number): Uint8Array {
  const out = new Uint8Array(total * 3)
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(f[i])))
  return out
}

export function useLiveSuit(project: ShowProject, timeMs: number, playing: boolean, active: boolean) {
  const liveSuit = useCostumeStore((s) => s.liveSuit)
  const wifi = useCostumeStore((s) => s.baseConnected && s.baseKind === 'wifi')
  const online = useCostumeStore((s) => s.costumes.filter((c) => c.online && c.dancer >= 1 && c.dancer <= project.dancers).map((c) => c.dancer).join(','))
  const zones = useCostumeStore((s) => s.zones)
  const perDancer = useCostumeStore((s) => s.perDancer)
  const props = useCostumeStore((s) => s.props)
  const layouts = useMemo(() => Array.from({ length: project.dancers }, (_, d) => buildLayout(zonesForDancer(zones, perDancer, d, props))), [project.dancers, zones, perDancer, props])
  const on = active && liveSuit && wifi && online !== ''

  const frame = useRef(new Float32Array(0))
  const last = useRef({ at: -Infinity, sentT: NaN })
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef({ project, timeMs, layouts, online })
  useEffect(() => { latest.current = { project, timeMs, layouts, online } })

  const send = useRef(() => {
    const { project: p, timeMs: t, layouts: ls, online: who } = latest.current
    const frames = new Map<number, Uint8Array>()
    for (const n of who.split(',').map(Number)) {
      const L = ls[n - 1]
      if (!L) continue
      if (frame.current.length < L.total * 3) frame.current = new Float32Array(L.total * 3)
      renderDancer(p, L, n - 1, t, frame.current)
      frames.set(n, frameBytes(frame.current, L.total))
    }
    last.current = { at: performance.now(), sentT: t }
    useCostumeStore.getState().liveFrame(frames)
  })

  // A new preview frame: send it now, or at the end of this ~33 ms slot.
  useEffect(() => {
    if (!on) return
    const wait = LIVE_FRAME_MS - (performance.now() - last.current.at)
    if (wait <= 0) send.current()
    else if (!pending.current) pending.current = setTimeout(() => { pending.current = null; send.current() }, wait)
  }, [on, timeMs, project, layouts, online])

  // Keep the costume in live mode while the preview stands still.
  useEffect(() => {
    if (!on) return
    const id = setInterval(() => { if (performance.now() - last.current.at >= LIVE_KEEPALIVE_MS) send.current() }, LIVE_KEEPALIVE_MS / 2)
    return () => clearInterval(id)
  }, [on])

  // Live preview switched off, link gone or Studio left: the costumes go dark.
  useEffect(() => {
    if (!on) return
    return () => {
      if (pending.current) clearTimeout(pending.current)
      pending.current = null
      last.current = { at: -Infinity, sentT: NaN }
      useCostumeStore.getState().liveEnd()
    }
  }, [on])

  // Without the live preview: pausing Studio while the stored show runs stops the costumes too.
  const wasPlaying = useRef(playing)
  useEffect(() => {
    const st = useCostumeStore.getState()
    if (active && !on && wasPlaying.current && !playing && st.running && timeMs < project.lengthMs - 1) st.blackout()
    wasPlaying.current = playing
  }, [active, on, playing, timeMs, project.lengthMs])

  return { on, available: wifi && online !== '' }
}
