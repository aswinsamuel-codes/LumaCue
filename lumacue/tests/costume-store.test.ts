import { beforeEach, describe, expect, it } from 'vitest'
import { useCostumeStore } from '@/store/useCostumeStore'
import { useDashboardStore } from '@/store/useDashboardStore'

const flush = () => new Promise((r) => setTimeout(r, 0))
const logs = () => useDashboardStore.getState().logs.map((l) => l.message)

describe('costume store with the simulated base station', () => {
  beforeEach(async () => {
    await useCostumeStore.getState().disconnectBase()
    useCostumeStore.setState({ musicSync: true, baseDriftMs: null, running: false, armed: false })
  })

  it('connects, arms, starts and syncs to the music', async () => {
    const s = useCostumeStore.getState()
    await s.connectSimulator()
    expect(useCostumeStore.getState().baseKind).toBe('simulator')
    s.arm()
    s.start()
    await flush()
    useCostumeStore.getState().syncToMusic(0)
    await flush()
    await flush()
    expect(useCostumeStore.getState().baseDriftMs).not.toBeNull()
    expect(logs().some((m) => m.includes('Base: START run'))).toBe(true)
    // routine sync lines are not logged
    expect(logs().some((m) => m.includes('sync err_ms'))).toBe(false)
  })

  it('does not send music sync when it is turned off or the show is not running', async () => {
    const s = useCostumeStore.getState()
    await s.connectSimulator()
    s.syncToMusic(1000) // not running
    await flush()
    expect(useCostumeStore.getState().baseDriftMs).toBeNull()
    s.setMusicSync(false)
    s.start()
    useCostumeStore.getState().syncToMusic(1000)
    await flush()
    await flush()
    expect(useCostumeStore.getState().baseDriftMs).toBeNull()
  })

  it('blackout clears running and armed', async () => {
    const s = useCostumeStore.getState()
    await s.connectSimulator()
    s.arm()
    s.start()
    s.blackout()
    expect(useCostumeStore.getState()).toMatchObject({ running: false, armed: false })
  })

  it('learns the show length compiled into the base station from STATUS', async () => {
    const { useShowStore } = await import('@/store/useShowStore')
    useShowStore.getState().setProject({ lengthMs: 42000 })
    await useCostumeStore.getState().connectSimulator()
    await flush()
    await flush()
    expect(useCostumeStore.getState().baseShowLengthMs).toBe(42000)
    await useCostumeStore.getState().disconnectBase()
    expect(useCostumeStore.getState().baseShowLengthMs).toBeNull()
  })
})

describe('speaker delay', () => {
  it('holds music sync back by the delay and clamps the setting', async () => {
    const s = useCostumeStore.getState()
    await s.disconnectBase()
    s.setSpeakerDelay(5000)
    expect(useCostumeStore.getState().speakerDelayMs).toBe(1000)
    s.setSpeakerDelay(-3)
    expect(useCostumeStore.getState().speakerDelayMs).toBe(0)
    s.setSpeakerDelay(150)
    await s.connectSimulator()
    useCostumeStore.setState({ musicSync: true })
    s.start()
    useCostumeStore.getState().syncToMusic(100) // audience hasn't heard the start yet: nothing sent
    await flush()
    await flush()
    expect(useCostumeStore.getState().baseDriftMs).toBeNull()
    useCostumeStore.getState().syncToMusic(10150)
    await flush()
    await flush()
    // the simulated base had been running ~0 ms; told "10000", it reports how far off it was
    expect(useCostumeStore.getState().baseDriftMs).toBeLessThan(-9000)
    s.setSpeakerDelay(0)
  })
})

describe('base refuses the start point', () => {
  it('marks the show as not running and says why', async () => {
    const { useShowStore } = await import('@/store/useShowStore')
    useShowStore.getState().setProject({ lengthMs: 30000 })
    const s = useCostumeStore.getState()
    await s.disconnectBase()
    await s.connectSimulator()
    s.start(45000) // past the end of the simulated base's show
    await flush()
    await flush()
    expect(useCostumeStore.getState().running).toBe(false)
    expect(logs().some((m) => m.includes('did NOT start'))).toBe(true)
  })
})

describe('drift measurement with music sync off (bench test T12)', () => {
  it('asks the base for its show time and reports the difference, quietly', async () => {
    const s = useCostumeStore.getState()
    await s.disconnectBase()
    await s.connectSimulator()
    s.setMusicSync(false)
    s.start()
    await new Promise((r) => setTimeout(r, 120))
    const before = useDashboardStore.getState().logs.length
    useCostumeStore.getState().measureDrift(() => 100) // pretend the music says 100 ms
    await flush()
    await flush()
    const d = useCostumeStore.getState().baseDriftMs
    expect(d).not.toBeNull()
    expect(Math.abs(d! - 20)).toBeLessThan(80) // simulator ran ~120 ms
    expect(useDashboardStore.getState().logs.slice(before).some((l) => l.message.includes('show=1'))).toBe(false)
    useCostumeStore.getState().setMusicSync(true)
  })

  it('ignores a STATUS answer that belongs to an earlier run', async () => {
    const s = useCostumeStore.getState()
    s.setMusicSync(false)
    s.start()
    useCostumeStore.getState().measureDrift(() => 60000)
    useCostumeStore.getState().blackout() // before the answer arrives
    await flush()
    await flush()
    expect(useCostumeStore.getState().baseDriftMs).toBeNull()
    s.setMusicSync(true)
  })
})

describe('gloves', () => {
  it('adds both gloves at the end, each on its own pin, and they reach the firmware pin list', async () => {
    const { COSTUME_TEMPLATES } = await import('@/lib/show/templates')
    const { segmentPins } = await import('@/lib/show/esp32-pins')
    const suit = COSTUME_TEMPLATES.find((t) => t.id === 'led-suit-belt')!
    useCostumeStore.getState().setZones(suit.zones.map((z) => ({ ...z })))
    useCostumeStore.getState().addGloves({ leds: 14, pin: 4 }, { leds: 13, pin: 5 })
    const zones = useCostumeStore.getState().zones
    expect(zones).toHaveLength(10)
    expect(zones.slice(-2).map((z) => [z.name, z.leds, z.pin, z.placement])).toEqual([
      ['Glove left', 14, 4, 'glove-l'],
      ['Glove right', 13, 5, 'glove-r'],
    ])
    expect(segmentPins(zones.map((z) => z.pin), zones.length).slice(-2)).toEqual([4, 5])
  })
})
