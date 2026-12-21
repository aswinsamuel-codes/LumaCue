/**
 * Flash a costume straight from Show Studio: the server (this computer) builds
 * the firmware LumaCue generated and uploads it to an ESP32 on USB with
 * arduino-cli, so nobody has to unzip a download or open the Arduino IDE.
 *
 * Needs arduino-cli with the esp32:esp32 core and the FastLED library. It uses
 * LUMACUE_ARDUINO_CLI / LUMACUE_ARDUINO_CONFIG if set, else `arduino-cli` on the
 * PATH and ~/.lumacue-arduino/arduino-cli.yaml when that file exists.
 *
 * Server only (spawns processes). One flash at a time.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

export const FQBN = 'esp32:esp32:esp32'
export const NEED_CORE = 'esp32:esp32'
export const NEED_LIB = 'FastLED'
/** Upload speeds to try in order: fast first, then the slow one that always works on long or noisy USB cables.
 *  Only values the esp32:esp32:esp32 board's UploadSpeed option offers work (921600, 512000, 256000, 230400, 115200). */
export const UPLOAD_SPEEDS = [921600, 115200] as const
/** Sketch files the app may send: only the costume sketch, nothing outside its folder. */
export const ALLOWED_FILES = /^costume\/(costume\.ino|lumacue_protocol\.h)$/
export const MAX_FILE_BYTES = 4_000_000

export interface UsbPort { address: string; label: string; vid?: string; pid?: string; chip?: string }
export interface FlasherStatus {
  ready: boolean
  cli?: string
  core?: string
  fastled?: string
  ports: UsbPort[]
  problems: string[]
  busy: boolean
  /** Costumes Show Mode's Wi-Fi link hears now (for "Flash over Wi-Fi"); absent when the link is off. */
  wifi?: { open: boolean; costumes: { dancer: number; ip: string; state: string; online: boolean; kind?: 'studio' }[] }
}
export type FlashEvent =
  | { stage: 'build' | 'upload' | 'check'; text: string }
  | { stage: 'upload'; pct: number }
  | { stage: 'done'; text: string; ip?: string }
  | { stage: 'error'; text: string }

/** USB-serial chips found on ESP32 boards, by USB vendor:product id. */
const CHIPS: Record<string, string> = {
  '10C4:EA60': 'CP2102', '1A86:7523': 'CH340', '1A86:55D4': 'CH9102', '0403:6001': 'FTDI', '0403:6015': 'FTDI', '303A:1001': 'ESP32 USB',
}

function cliCommand(env = process.env) {
  const bin = env.LUMACUE_ARDUINO_CLI || 'arduino-cli'
  const cfg = env.LUMACUE_ARDUINO_CONFIG || path.join(os.homedir(), '.lumacue-arduino', 'arduino-cli.yaml')
  return { bin, pre: env.LUMACUE_ARDUINO_CONFIG || existsSync(cfg) ? ['--config-file', cfg] : [] }
}

/** Runs arduino-cli; resolves with its output (rejects on a non-zero exit). Lines go to onLine as they come. */
function run(args: string[], onLine?: (line: string) => void, timeoutMs = 600_000): Promise<string> {
  const { bin, pre } = cliCommand()
  return new Promise((resolve, reject) => {
    const child = spawn(bin, [...pre, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', partial = ''
    const feed = (chunk: Buffer) => {
      const text = chunk.toString('utf8')
      out += text
      if (!onLine) return
      partial += text
      // esptool redraws its progress bar with \r: treat that as a line end too.
      const parts = partial.split(/\r\n|\r|\n/)
      partial = parts.pop() ?? ''
      for (const p of parts) if (plain(p)) onLine(plain(p))
    }
    child.stdout.on('data', feed)
    child.stderr.on('data', feed)
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs)
    child.on('error', (e) => { clearTimeout(timer); reject(e) })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (plain(partial) && onLine) onLine(plain(partial))
      if (code === 0) resolve(out)
      else reject(new Error(lastError(out) || `arduino-cli exited with code ${code}`))
    })
  })
}

/** The most useful line of a failed arduino-cli run. */
export function lastError(out: string) {
  const lines = out.split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean)
  const err = [...lines].reverse().find((l) => /error|failed|fatal|no such|could not|not found|timed out/i.test(l))
  return (err ?? lines[lines.length - 1] ?? '').slice(0, 300)
}

/** USB serial ports (Bluetooth and other non-USB ports are left out). */
export function parsePorts(json: string): UsbPort[] {
  const d = JSON.parse(json) as { detected_ports?: { port?: { address?: string; label?: string; protocol?: string; properties?: Record<string, string> } }[] }
  const out: UsbPort[] = []
  for (const { port } of d.detected_ports ?? []) {
    if (!port?.address || port.protocol !== 'serial') continue
    const vid = port.properties?.vid?.replace(/^0x/i, '').toUpperCase()
    const pid = port.properties?.pid?.replace(/^0x/i, '').toUpperCase()
    if (!vid || !pid) continue
    out.push({ address: port.address, label: port.label ?? port.address, vid, pid, chip: CHIPS[`${vid}:${pid}`] })
  }
  return out
}

/** esptool's progress: "Writing at 0x00010000 [====>    ]  23.4% 196608/839552 bytes..." or "(23 %)". */
export function parsePercent(line: string): number | null {
  const at = /writing at 0x([0-9a-f]+)/i.exec(line)
  // Only the app itself (0x10000 on): the bootloader and partition table before it are tiny and would restart the bar.
  if (!at || parseInt(at[1], 16) < 0x10000) return null
  const m = /(\d{1,3}(?:\.\d+)?)\s*%/.exec(line)
  return m ? Math.min(100, Number(m[1])) : null
}

/** Terminal colour and cursor codes esptool adds around its progress bar. */
export const plain = (line: string) => line.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').trim()

let busy = false

export async function flasherStatus(): Promise<FlasherStatus> {
  const problems: string[] = []
  const status: FlasherStatus = { ready: false, ports: [], problems, busy }
  try {
    const v = await run(['version'], undefined, 15_000)
    status.cli = /Version:\s*([\w.-]+)/.exec(v)?.[1] ?? 'unknown'
  } catch {
    problems.push('arduino-cli isn\'t installed on this computer, so LumaCue can\'t flash boards here. Use the download instead, or install arduino-cli (see firmware/esp32/README.md).')
    return status
  }
  try {
    const cores = JSON.parse(await run(['core', 'list', '--format', 'json'], undefined, 30_000)) as { platforms?: { id: string; installed_version?: string }[] }
    status.core = cores.platforms?.find((p) => p.id === NEED_CORE)?.installed_version
    if (!status.core) problems.push('The ESP32 boards package (esp32:esp32) isn\'t installed in arduino-cli.')
  } catch { problems.push('Couldn\'t ask arduino-cli which board packages are installed.') }
  try {
    const libs = JSON.parse(await run(['lib', 'list', '--format', 'json'], undefined, 30_000)) as { installed_libraries?: { library: { name: string; version: string } }[] }
    status.fastled = libs.installed_libraries?.find((l) => l.library.name === NEED_LIB)?.library.version
    if (!status.fastled) problems.push('The FastLED library isn\'t installed in arduino-cli.')
  } catch { problems.push('Couldn\'t ask arduino-cli which libraries are installed.') }
  try {
    status.ports = parsePorts(await run(['board', 'list', '--format', 'json'], undefined, 30_000))
  } catch { problems.push('Couldn\'t list the USB ports.') }
  status.ready = problems.length === 0
  return status
}

/**
 * Builds the sketch files and uploads them to `port`, then watches the board's
 * USB log for a while to say whether it joined the Wi-Fi.
 */
export async function flashCostume(files: { path: string; text: string }[], port: string, emit: (e: FlashEvent) => void): Promise<void> {
  if (busy) { emit({ stage: 'error', text: 'Another board is being flashed. Wait for it to finish.' }); return }
  busy = true
  // The sketch holds the Wi-Fi password: a private folder, removed afterwards.
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lumacue-flash-'))
  try {
    const sketch = path.join(dir, 'costume')
    await mkdir(sketch, { recursive: true, mode: 0o700 })
    for (const f of files) await writeFile(path.join(dir, f.path), f.text, { mode: 0o600 })
    const build = path.join(dir, 'build')

    emit({ stage: 'build', text: 'Building the firmware (the first build takes a minute or two)…' })
    const compiled = await run(['compile', '--fqbn', FQBN, '--build-path', build, sketch])
    const size = /Sketch uses (\d+) bytes \((\d+)%\)/.exec(compiled)
    emit({ stage: 'build', text: size ? `Built: ${Math.round(Number(size[1]) / 1024)} KB (${size[2]} % of the board's space)` : 'Built' })

    let uploaded = false, lastErr = ''
    for (const speed of UPLOAD_SPEEDS) {
      emit({ stage: 'upload', text: `Uploading to ${port} at ${speed} baud…` })
      let lastPct = -1
      try {
        const out = await run(['upload', '--fqbn', `${FQBN}:UploadSpeed=${speed}`, '-p', port, '--build-path', build, sketch], (line) => {
          const pct = parsePercent(line)
          if (pct !== null && Math.floor(pct) !== lastPct) { lastPct = Math.floor(pct); emit({ stage: 'upload', pct }) }
          if (/Connecting|Chip type|MAC:|Hash of data verified|Hard resetting/i.test(line)) emit({ stage: 'upload', text: line.trim() })
        }, 240_000)
        if (!/Hash of data verified/i.test(out)) throw new Error('the board didn\'t confirm the upload')
        uploaded = true
        break
      } catch (e) {
        lastErr = (e as Error).message
        emit({ stage: 'upload', text: `Upload at ${speed} baud failed: ${lastErr}` })
      }
    }
    if (!uploaded) {
      emit({ stage: 'error', text: `Couldn't upload. ${hint(lastErr)}` })
      return
    }

    emit({ stage: 'check', text: 'Uploaded ✓ Watching the board start up…' })
    const result = await watchBoot(port, emit)
    if (result.ip) emit({ stage: 'done', text: `Flashed. The costume joined the Wi-Fi at ${result.ip}.`, ip: result.ip })
    else if (result.crashed) emit({ stage: 'error', text: 'Flashed, but the board keeps restarting. Check the LED wiring and grounds (a loose ground on a strip does this), then try again.' })
    else emit({ stage: 'done', text: `Flashed. ${result.note ?? 'It hasn\'t joined the Wi-Fi yet: check the hotspot is on, 2.4 GHz, and the name and password are right.'}` })
  } catch (e) {
    emit({ stage: 'error', text: `Couldn't build the firmware: ${(e as Error).message}` })
  } finally {
    busy = false
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

// ---- Flash over Wi-Fi (OTA) ----
// The costume firmware listens for updates on OTA_PORT once it has joined the hotspot,
// protected by the hotspot password it was flashed with. LumaCue builds the new firmware
// and sends it with the ESP32 core's own espota tool (the costume connects back to this
// computer for the transfer, so Windows asks once to allow espota through its firewall).

export const OTA_PORT = 3232

/** The hotspot password written into a costume sketch's LINK block (its Wi-Fi update password). */
export function sketchWifiPassword(ino: string): string | null {
  const m = /WIFI_PASSWORD\s*=\s*"((?:[^"\\]|\\.)*)"/.exec(ino)
  return m ? m[1].replace(/\\(.)/g, '$1') : null
}

/** The dancer number (1-based) a costume sketch is for. */
export function sketchDancerId(ino: string): number | null {
  const m = /DANCER_ID\s*=\s*(\d+)/.exec(ino)
  return m ? Number(m[1]) : null
}

/** espota's progress: "Uploading: [=====     ] 45% ". */
export function parseOtaPercent(line: string): number | null {
  const m = /Uploading:.*?(\d{1,3})%/.exec(line)
  return m ? Math.min(100, Number(m[1])) : null
}

/** What to try when a Wi-Fi update fails. */
export function otaHint(err: string) {
  if (/auth|password/i.test(err)) return 'The costume refused the password. It checks the hotspot password it was last flashed with: if the hotspot password changed since, flash it once by USB.'
  if (/no response from device|waiting for device/i.test(err)) return 'The costume never connected back to this computer. Allow "espota" in the Windows firewall prompt (tick Public too), set the hotspot network to Private in Windows, then try again.'
  if (/no answer|invitation|failed$/i.test(err)) return 'The costume didn\'t answer. Is it on and online in Show Mode, with firmware that has Wi-Fi updates (flashed by USB once)? Not while a show runs.'
  return err
}

/** The ESP32 core's folder, for its tools/espota. */
async function platformPath(sketch: string): Promise<string> {
  const out = await run(['compile', '--fqbn', FQBN, '--show-properties', sketch], undefined, 60_000)
  const m = /^runtime\.platform\.path=(.+)$/m.exec(out)
  if (!m) throw new Error('couldn\'t find the ESP32 boards package folder')
  return m[1].trim()
}

/** Runs espota (the password goes as an argument, never into a log); lines go to onLine. */
function runEspota(platform: string, args: string[], onLine: (line: string) => void, timeoutMs = 180_000): Promise<string> {
  const win = process.platform === 'win32'
  const bin = win ? path.join(platform, 'tools', 'espota.exe') : 'python3'
  const pre = win ? [] : [path.join(platform, 'tools', 'espota.py')]
  return new Promise((resolve, reject) => {
    const child = spawn(bin, [...pre, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', partial = ''
    const feed = (chunk: Buffer) => {
      const text = chunk.toString('utf8')
      out += text
      partial += text
      const parts = partial.split(/\r\n|\r|\n/)
      partial = parts.pop() ?? ''
      for (const p of parts) if (plain(p)) onLine(plain(p))
    }
    child.stdout.on('data', feed)
    child.stderr.on('data', feed)
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs)
    child.on('error', (e) => { clearTimeout(timer); reject(e) })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (plain(partial)) onLine(plain(partial))
      if (code === 0) resolve(out)
      else reject(new Error(lastError(out) || `espota exited with code ${code}`))
    })
  })
}

/**
 * Builds the sketch and sends it to the costume at `ip` over Wi-Fi. `waitBack` resolves
 * true once the costume says hello again after restarting with the new firmware.
 */
export async function flashCostumeOverWifi(
  files: { path: string; text: string }[], ip: string, password: string, dancer: number,
  emit: (e: FlashEvent) => void, waitBack: () => Promise<boolean>,
): Promise<void> {
  if (busy) { emit({ stage: 'error', text: 'Another board is being flashed. Wait for it to finish.' }); return }
  busy = true
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lumacue-flash-'))
  try {
    const sketch = path.join(dir, 'costume')
    await mkdir(sketch, { recursive: true, mode: 0o700 })
    for (const f of files) await writeFile(path.join(dir, f.path), f.text, { mode: 0o600 })
    const build = path.join(dir, 'build')

    emit({ stage: 'build', text: 'Building the firmware (the first build takes a minute or two)…' })
    const compiled = await run(['compile', '--fqbn', FQBN, '--build-path', build, sketch])
    const size = /Sketch uses (\d+) bytes \((\d+)%\)/.exec(compiled)
    emit({ stage: 'build', text: size ? `Built: ${Math.round(Number(size[1]) / 1024)} KB (${size[2]} % of the board's space)` : 'Built' })
    const platform = await platformPath(sketch)

    emit({ stage: 'upload', text: `Sending it over Wi-Fi to Dancer ${dancer} at ${ip}…` })
    let lastPct = -1
    try {
      await runEspota(platform, ['-i', ip, '-p', String(OTA_PORT), `--auth=${password}`, '-f', path.join(build, 'costume.ino.bin'), '-r'], (line) => {
        const pct = parseOtaPercent(line)
        if (pct !== null) { if (pct !== lastPct) { lastPct = pct; emit({ stage: 'upload', pct }) } return }
        if (/Authenticating|Waiting for device|Uploading|OK|Error|Failed/i.test(line) && !/auth=/i.test(line)) emit({ stage: 'upload', text: line.slice(0, 200) })
      })
    } catch (e) {
      emit({ stage: 'error', text: `Couldn't update over Wi-Fi. ${otaHint((e as Error).message)}` })
      return
    }

    emit({ stage: 'check', text: 'Sent ✓ The costume is restarting with the new firmware…' })
    if (await waitBack()) emit({ stage: 'done', text: `Updated over Wi-Fi. Dancer ${dancer} is back online.`, ip })
    else emit({ stage: 'done', text: `Sent. Dancer ${dancer} hasn't said hello again yet: check Show Mode in a few seconds (power-cycle it if it stays offline).` })
  } catch (e) {
    emit({ stage: 'error', text: `Couldn't build the firmware: ${(e as Error).message}` })
  } finally {
    busy = false
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

/** What to try when an upload fails. */
export function hint(err: string) {
  if (/busy|resource busy|access denied|permission/i.test(err)) return 'The USB port is in use: close the Arduino Serial Monitor or any other program using the board, then try again.'
  if (/failed to connect|wrong boot mode|no serial data|timed out waiting/i.test(err)) return 'The board didn\'t answer. Hold its BOOT button, click Flash again, and let go when "Uploading" appears. A charge-only USB cable also does this.'
  if (/no such file|not found|could not open port/i.test(err)) return 'The board was unplugged or is on another port. Plug it in and refresh the port list.'
  return err
}

/** Reads the board's USB log after the upload (up to ~25 s) for the Wi-Fi result. */
function watchBoot(port: string, emit: (e: FlashEvent) => void): Promise<{ ip?: string; crashed?: boolean; note?: string }> {
  const { bin, pre } = cliCommand()
  return new Promise((resolve) => {
    // stdin stays open: arduino-cli monitor quits as soon as its input ends.
    const child = spawn(bin, [...pre, 'monitor', '-p', port, '-c', 'baudrate=115200', '--quiet'], { stdio: ['pipe', 'pipe', 'pipe'] })
    let partial = '', resets = 0, note: string | undefined
    let ended = false
    const finish = (r: { ip?: string; crashed?: boolean; note?: string }) => { if (ended) return; ended = true; clearTimeout(timer); child.kill('SIGKILL'); resolve(r) }
    const timer = setTimeout(() => finish({ note }), 25_000)
    const feed = (chunk: Buffer) => {
      partial += chunk.toString('utf8')
      const parts = partial.split(/\r\n|\r|\n/)
      partial = parts.pop() ?? ''
      for (const raw of parts) {
        const line = plain(raw)
        if (/rst:0x(8|7|c|f|10)\b|Guru Meditation|panic/i.test(line) && ++resets >= 3) return finish({ crashed: true })
        if (/^LumaCue costume|^Dancer \d+, listening|segments, \d+ LEDs|^Wi-Fi/i.test(line)) emit({ stage: 'check', text: line.replace(/password\S*/gi, '…') })
        const ip = /Wi-Fi connected, IP (\d+\.\d+\.\d+\.\d+)/.exec(line)
        if (ip) return finish({ ip: ip[1] })
        if (/not joined, reason/.test(line)) note = line.replace(/^Wi-Fi:\s*/, 'Wi-Fi: ')
      }
    }
    child.stdout.on('data', feed)
    child.stderr.on('data', feed)
    child.on('error', () => finish({ note: 'Couldn\'t read the board\'s log after flashing.' }))
    child.on('close', () => finish({ note: note ?? 'Couldn\'t read the board\'s log after flashing: check Show Mode to see if it came online.' }))
  })
}
