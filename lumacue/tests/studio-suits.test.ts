import { afterEach, describe, expect, it } from 'vitest'
import { parseSuitState, StudioSuits } from '@/lib/wifi/studio-suits'
import type { FetchJson } from '@/lib/wifi/studio-suits'
import { WifiBase } from '@/lib/wifi/wifi-base'

/** A pretend LED Dance Studio suit (its /state, /set and /sync), on a fake clock. */
function fakeNet(suits: Record<string, { dancer: number }>) {
  const clock = { t: 1000 }
  const calls: string[] = []
  const state: Record<string, { dancer: number; playing: boolean; pos: number }> = {}
  for (const [ip, s] of Object.entries(suits)) state[ip] = { dancer: s.dancer, playing: false, pos: 0 }
  const fetchJson: FetchJson = async (url) => {
    const u = new URL(url)
    const s = state[u.hostname]
    if (!s) throw new Error('no answer')
    calls.push(`${u.hostname}${u.pathname}${u.search}`)
    clock.t += 20                                   // a 20 ms round trip
    if (u.pathname === '/state') return { mode: 'show', dancer: s.dancer, dancers: 4, playing: s.playing, pos: s.pos, len: 209560, clips: 100, src: 'built-in', sig: '4a793b4f' }
    if (u.pathname === '/set') {
      if (u.searchParams.has('play')) { s.playing = true; s.pos = Number(u.searchParams.get('play')) }
      if (u.searchParams.has('stop')) { s.playing = false; s.pos = 0 }
      return { dancer: s.dancer, playing: s.playing, pos: s.pos, sig: '4a793b4f' }
    }
    if (u.pathname === '/sync') { s.pos = Number(u.searchParams.get('ms')); return { pos: s.pos, playing: true } }
    throw new Error('404')
  }
  return { clock, calls, state, fetchJson, now: () => clock.t }
}

describe('LED Dance Studio suits: /state', () => {
  it('takes only a Studio suit\'s answer', () => {
    expect(parseSuitState({ dancer: 3, playing: false, pos: 0, sig: '4a793b4f', clips: 100 })).toMatchObject({ dancer: 3, playing: false, sig: '4a793b4f', clips: 100 })
    expect(parseSuitState({ dancer: 3, playing: false })).toBeNull()          // no signature: not a Studio suit
    expect(parseSuitState({ sig: 'x', dancer: -1 })).toBeNull()
    expect(parseSuitState({ sig: 'x', dancer: 1.5 })).toBeNull()
    expect(parseSuitState('hello')).toBeNull()
    expect(parseSuitState(null)).toBeNull()
  })
})

describe('LED Dance Studio suits from Show Mode', () => {
  it('finds suits on the network and lists them with 1-based dancer numbers', async () => {
    const net = fakeNet({ '10.0.0.31': { dancer: 3 } })
    const lines: string[] = []
    const suits = new StudioSuits({ hosts: () => ['10.0.0.30', '10.0.0.31', '10.0.0.32'], fetchJson: net.fetchJson, now: net.now, say: (l) => lines.push(l) })
    await suits.scan()
    expect(suits.list()).toEqual([expect.objectContaining({ dancer: 4, ip: '10.0.0.31', state: 'idle', online: true, kind: 'studio' })])
    expect(lines.join('\n')).toMatch(/LED Dance Studio suit 4 online ip=10\.0\.0\.31 show=100 clips sig=4a793b4f/)
  })

  it('START plays every suit from the show time plus 70 % of its round trip, then re-syncs every 500 ms', async () => {
    const net = fakeNet({ '10.0.0.31': { dancer: 3 }, '10.0.0.69': { dancer: 1 } })
    const suits = new StudioSuits({ hosts: () => ['10.0.0.31', '10.0.0.69'], fetchJson: net.fetchJson, now: net.now })
    await suits.scan()
    net.calls.length = 0
    await suits.play(() => 0)
    // No round trip measured yet: 60 ms assumed → +42 ms.
    expect(net.calls.sort()).toEqual(['10.0.0.31/set?play=42', '10.0.0.69/set?play=42'])
    expect(suits.list().every((c) => c.state === 'running')).toBe(true)

    net.calls.length = 0
    net.clock.t += 500
    suits.tick(true, () => 5000)
    await new Promise((r) => setTimeout(r, 0))
    // Each suit's measured round trip is used now (the fake answers in 20-40 ms).
    expect(net.calls).toHaveLength(2)
    for (const c of net.calls) {
      const ms = Number(/\/sync\?ms=(\d+)$/.exec(c)![1])
      expect(ms).toBeGreaterThan(5000)
      expect(ms).toBeLessThan(5042)
    }
    // Not again before 500 ms have passed.
    net.calls.length = 0
    suits.tick(true, () => 5100)
    await new Promise((r) => setTimeout(r, 0))
    expect(net.calls).toEqual([])
  })

  it('ARM blinks every stopped suit amber 3 times, then leaves it dark in show mode', async () => {
    const net = fakeNet({ '10.0.0.31': { dancer: 3 } })
    const suits = new StudioSuits({ hosts: () => ['10.0.0.31'], fetchJson: net.fetchJson, now: net.now, wait: async () => {} })
    await suits.scan()
    net.calls.length = 0
    await suits.armBlink()
    const on = '10.0.0.31/set?c=a06400&all=1&mode=solid', off = '10.0.0.31/set?mode=off'
    expect(net.calls).toEqual([on, off, on, off, on, off, '10.0.0.31/set?stop=1'])
  })

  it('START during the ARM blink ends the blink, so it can\'t stop the show', async () => {
    const net = fakeNet({ '10.0.0.31': { dancer: 3 } })
    let release = () => {}
    const suits = new StudioSuits({ hosts: () => ['10.0.0.31'], fetchJson: net.fetchJson, now: net.now, wait: () => new Promise<void>((r) => { release = r }) })
    await suits.scan()
    net.calls.length = 0
    const blink = suits.armBlink()
    await new Promise((r) => setTimeout(r, 0))          // first amber on, now waiting
    await suits.play(() => 0)
    release(); await new Promise((r) => setTimeout(r, 0))
    for (let i = 0; i < 6; i++) { release(); await new Promise((r) => setTimeout(r, 0)) }
    await blink
    expect(net.calls[0]).toBe('10.0.0.31/set?c=a06400&all=1&mode=solid')
    expect(net.calls.slice(1)).toEqual(['10.0.0.31/set?play=42'])
    expect(net.state['10.0.0.31'].playing).toBe(true)
  })

  it('ARM leaves a playing suit alone', async () => {
    const net = fakeNet({ '10.0.0.31': { dancer: 3 } })
    const suits = new StudioSuits({ hosts: () => ['10.0.0.31'], fetchJson: net.fetchJson, now: net.now, wait: async () => {} })
    await suits.scan()
    await suits.play(() => 1000)
    net.calls.length = 0
    await suits.armBlink()
    expect(net.calls).toEqual([])
  })

  it('BLACKOUT stops every suit', async () => {
    const net = fakeNet({ '10.0.0.31': { dancer: 3 } })
    const suits = new StudioSuits({ hosts: () => ['10.0.0.31'], fetchJson: net.fetchJson, now: net.now })
    await suits.scan()
    await suits.play(() => 1000)
    await suits.stop()
    expect(net.calls).toContain('10.0.0.31/set?stop=1')
    expect(net.state['10.0.0.31'].playing).toBe(false)
  })

  it('a suit that stops answering goes offline', async () => {
    const net = fakeNet({ '10.0.0.31': { dancer: 3 } })
    const lines: string[] = []
    const suits = new StudioSuits({ hosts: () => ['10.0.0.31'], fetchJson: net.fetchJson, now: net.now, offlineMs: 6000, say: (l) => lines.push(l) })
    await suits.scan()
    delete net.state['10.0.0.31']
    net.clock.t += 7000
    suits.tick(false, () => 0)
    expect(suits.list()[0].online).toBe(false)
    expect(lines.join('\n')).toMatch(/LED Dance Studio suit 4 offline/)
  })

  it('only talks to IPv4 addresses', async () => {
    const net = fakeNet({})
    const suits = new StudioSuits({ hosts: () => ['example.com', '10.0.0.1/evil'], fetchJson: net.fetchJson, now: net.now })
    await suits.scan()
    expect(net.calls).toEqual([])
    expect(suits.list()).toEqual([])
  })
})

describe('the Wi-Fi base drives Studio suits too', () => {
  const open: WifiBase[] = []
  afterEach(async () => { for (const b of open.splice(0)) await b.close() })

  it('START, the re-sync and BLACKOUT reach a Studio suit; it shows in the costume list', async () => {
    const net = fakeNet({ '10.0.0.31': { dancer: 3 } })
    const base = new WifiBase({ appPort: 0, broadcast: [], discover: [], studio: { hosts: () => ['10.0.0.31'], fetchJson: net.fetchJson, scanMs: 60000 } })
    open.push(base)
    const lines: string[] = []
    base.subscribe((l) => lines.push(l))
    await base.open(209560)
    await new Promise((r) => setTimeout(r, 60))    // the first scan
    expect(base.list()).toEqual([expect.objectContaining({ dancer: 4, kind: 'studio', online: true })])

    // The suit has no armed state of its own: after ARM it is listed as armed.
    await base.command('ARM')
    expect(base.list()[0].state).toBe('armed')

    await base.command('START')
    expect(net.calls.some((c) => /^10\.0\.0\.31\/set\?play=\d+$/.test(c))).toBe(true)
    expect(base.list()[0].state).toBe('running')
    expect(lines.join('\n')).toMatch(/START sent to 1 LED Dance Studio suit\b/)
    await new Promise((r) => setTimeout(r, 650))
    expect(net.calls.some((c) => /^10\.0\.0\.31\/sync\?ms=\d+$/.test(c))).toBe(true)

    await base.command('BLACKOUT')
    expect(net.calls).toContain('10.0.0.31/set?stop=1')
    expect(base.list()[0].state).toBe('idle')
    await base.command('STATUS')
    expect(lines.join('\n')).toMatch(/studio_suits=1/)
  })
})
