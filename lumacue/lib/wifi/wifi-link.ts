/**
 * Show Mode's side of the Wi-Fi link (browser): a BaseLink like the USB base
 * station and the simulator, talking to this computer's LumaCue server
 * (app/api/wifi), which is the base station on the show router.
 */
import type { BaseCommand, BaseLink } from '@/lib/base-station-serial'
import type { CostumeInfo } from '@/lib/wifi/protocol'

export class WifiBaseLink implements BaseLink {
  private events: EventSource | null = null
  private onClosed: ((unexpected: boolean) => void) | null = null
  private closing = false

  constructor(
    private readonly showLengthMs: () => number,
    private readonly onCostumes: (costumes: CostumeInfo[]) => void,
  ) {}

  isConnected() { return this.events !== null }

  private async post(body: object) {
    const res = await fetch('/api/wifi', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, showLengthMs: this.showLengthMs() }) })
    if (!res.ok) {
      let msg = `HTTP ${res.status}`
      try { msg = (await res.json()).error ?? msg } catch { msg = (await res.text().catch(() => '')) || msg }
      throw new Error(msg)
    }
  }

  async connect(onLine: (line: string) => void, onClosed: (unexpected: boolean) => void) {
    if (this.events) return
    await this.post({ action: 'open' })
    this.closing = false
    this.onClosed = onClosed
    const es = new EventSource('/api/wifi')
    es.addEventListener('line', (e) => onLine(JSON.parse((e as MessageEvent).data)))
    es.addEventListener('costumes', (e) => {
      const { open, costumes } = JSON.parse((e as MessageEvent).data) as { open: boolean; costumes: CostumeInfo[] }
      this.onCostumes(costumes)
      // The server was restarted or the link closed elsewhere.
      if (!open && !this.closing) this.drop(true)
    })
    es.onerror = () => { if (!this.closing && es.readyState === EventSource.CLOSED) this.drop(true) }
    this.events = es
  }

  private drop(unexpected: boolean) {
    this.events?.close()
    this.events = null
    const cb = this.onClosed
    this.onClosed = null
    this.onCostumes([])
    cb?.(unexpected)
  }

  async send(command: BaseCommand) {
    if (!this.events) throw new Error('Wi-Fi link not connected')
    await this.post({ command })
  }

  async disconnect() {
    this.closing = true
    await this.post({ action: 'close' }).catch(() => {})
    this.drop(false)
  }
}
