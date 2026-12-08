<p align="center">
  <img src="lumacue/public/lumacue-logo.svg" width="120" alt="LumaCue logo">
</p>

<h1 align="center">LumaCue</h1>

<p align="center">
  <strong>Open-source light shows for LED dance costumes.</strong><br>
  Design the show on a music timeline, preview it on a digital twin of every dancer,<br>
  generate the costume firmware, and run it live in sync with the music.
</p>

<p align="center">
  <a href="https://github.com/aswinsamuel-codes/LumaCue/actions/workflows/firmware.yml"><img alt="Firmware build" src="https://github.com/aswinsamuel-codes/LumaCue/actions/workflows/firmware.yml/badge.svg"></a>
  <img alt="Status" src="https://img.shields.io/badge/status-alpha-orange">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-green">
  <img alt="Made with" src="https://img.shields.io/badge/Next.js-Arduino%20%7C%20ESP32-6E40C9">
</p>

---

## What it is

LumaCue is a complete toolchain for **synchronised LED costume shows**: a crew of dancers whose suits, hand bands and jackets light up exactly on the beat.

- **Show Studio** (web app): load a song, see its waveform, beat grid and energy sections, and draw light clips on a timeline for all dancers or one dancer at a time. **✨ Auto cues** writes a first draft from the music.
- **Digital twin:** previews every costume as the firmware will actually light it, before anything is flashed.
- **Firmware generator:** turns the show into Arduino sketches for every dancer, with a preflight report (cue budget, power draw, battery runtime, clips that will look different on the hardware). **⚡ Flash** uploads it straight to a costume on USB, with no download or Arduino IDE.
- **Show Mode:** arms and starts the costumes over radio, keeps them locked to the music, and has instant BLACKOUT and rehearse-from-any-section.

**Costumes play the show from their own memory.** The laptop only starts them and nudges their clocks, so a radio drop or a laptop crash doesn't stop the show.

## How it works

```
 Song ──► Show Studio ──────────────► Costume firmware (.ino per dancer)
          timeline · auto cues            │  show compiled into flash
          digital twin · preflight        ▼
                                     Dancer costumes (ESP32 on a Wi-Fi router, or Nano + NRF24 / ESP32 + ESP-NOW)
 Show Mode ──UDP──► show Wi-Fi router ──────►  ARM · START · time beacons · BLACKOUT   (no base station)
 Show Mode ──USB──► Base station ──radio──►     (ESP-NOW / NRF24 alternative)
   music sync (every 2 s)                       each costume renders its own cues at 100 fps
```

| Piece | Hardware | Status |
|---|---|---|
| Bench prototype | Arduino Nano + NRF24L01+, 5 mm bi-colour LEDs or WS2812B | Compiles (5–13 KB flash). **Not yet run on real hardware** |
| Show costume | ESP32 on the show's **Wi-Fi router** (LumaCue desktop app is the base station; ESP-NOW + base board still possible), WS2812B strips, **up to 16 segments each on its own GPIO pin** (LED counts and pins set in Costume Setup, written into the firmware), dual-core (radio on core 0, rendering on core 1) | **Running on suit 1** (8 segments, 696 LEDs, song show on a phone hotspot). Suit 2's board flashed from LumaCue and online (8 Dec 2026) |
| Show Studio | Any laptop, Chrome or Edge (Web Serial for USB) | Working, 230+ automated tests |

## Repository layout

| Folder | What's inside |
|---|---|
| [`lumacue/`](lumacue/README.md) | **Show Studio** (Next.js + TypeScript): timeline, twin, firmware export, Show Mode, tests |
| [`firmware/bench_sync_test/`](firmware/bench_sync_test/README.md) | Nano + NRF24 base station and test costume, wiring and bench test plan T1–T12 |
| [`firmware/esp32/`](firmware/esp32/README.md) | ESP32 + ESP-NOW base and costume firmware, and flashing from the browser |
| [`firmware/shows/`](firmware/shows/README.md) | Drop a downloaded show here and GitHub Actions compiles every costume's firmware |
| [`shows/`](shows/suit1-song/README.md) | Finished shows with their costume setup: suit 1's song show, the two-suit version, and the scripts that built them |
| [`led-dance-research/`](led-dance-research/README.md) | Research, hardware review, decision log and session reports |

## Download

Get the desktop app from **[Releases](https://github.com/aswinsamuel-codes/LumaCue/releases)**: Windows `.exe`, Linux `.deb` / AppImage, or macOS `.dmg` (Intel and Apple Silicon). The installers are not code-signed yet. On Windows choose *More info → Run anyway*; on macOS right-click the app and choose *Open*.

Prefer Docker? `docker build -f lumacue/Dockerfile -t lumacue .` then `docker run -p 127.0.0.1:3000:3000 lumacue`, and open http://localhost:3000 in Chrome or Edge.

## Quick start (from source)

Requirements: Node.js 20+, Chrome or Edge (for USB to the base station).

```bash
git clone https://github.com/aswinsamuel-codes/LumaCue.git
cd LumaCue/lumacue
npm install
npm run dev            # open http://localhost:3000
```

1. **Costume setup:** pick a template (Bench test, Hand bands + jacket, Full suit, **LED suit (segments)**…), then type each segment's LED count and pick its ESP32 GPIO pin.
2. **Load music**, then press **✨ Auto cues**, and edit the clips on the timeline.
3. **Preview** on the digital twin, then open **Costume firmware**.
4. Plug the costume's ESP32 in by USB and click **⚡ Flash Dancer N to USB board** (needs `arduino-cli`, see below). Or download the sketches for one dancer or all dancers and flash them with the Arduino IDE, or with GitHub Actions plus browser flashing.
5. **Show Mode:** CONNECT WI-FI (costumes on the show router, see [`firmware/esp32/`](firmware/esp32/README.md)), or CONNECT USB for a base station board, or SIMULATE without hardware; then ARM, then START.

Full workflow: [`lumacue/README.md`](lumacue/README.md).

No hardware yet? **SIMULATE** in Show Mode runs a virtual base station and costumes, with realistic clock drift and packet loss.

## Testing

```bash
cd lumacue
npm test               # unit + integration tests (Vitest)
npm run check          # types + lint + tests
```

### Compiling the ESP32 firmware on macOS / Linux

The ESP32 build works on a Mac (unlike the Windows laptop, where Smart App Control blocks the compiler). Keep a separate Arduino setup in a folder **without spaces**, so it doesn't change the Arduino IDE's own boards:

```bash
D=$HOME/.lumacue-arduino && mkdir -p $D
printf 'board_manager:\n  additional_urls:\n    - https://espressif.github.io/arduino-esp32/package_esp32_index.json\ndirectories:\n  data: %s/data\n  downloads: %s/downloads\n  user: %s/user\nnetwork:\n  connection_timeout: 1800s\n' $D $D $D > $D/arduino-cli.yaml
arduino-cli --config-file $D/arduino-cli.yaml core update-index
arduino-cli --config-file $D/arduino-cli.yaml core install esp32:esp32@3.3.12
arduino-cli --config-file $D/arduino-cli.yaml lib install FastLED@3.10.10
arduino-cli --config-file $D/arduino-cli.yaml compile -b esp32:esp32:esp32 firmware/esp32/costume
```

End-to-end (auto-cue a show, export a dancer's ESP32 firmware, compile it):

```bash
cd lumacue
ARDUINO_CLI=$(which arduino-cli) ARDUINO_ESP32_DATA=$HOME/.lumacue-arduino/data \
ARDUINO_LIBRARIES=$HOME/.lumacue-arduino/user/libraries npx vitest run tests/firmware-compile.test.ts
```

The tests keep the TypeScript twin and the C++ firmware in step: the costume renderer, sync state machine, serial commands and packet layout are checked against the `.ino` sketches, and a virtual bench simulates drift, packet loss and late joins.

## Roadmap

- [ ] First run on real hardware: bench test T1–T12, then a full costume
- [x] First ESP32 compile (5 Dec 2026, on macOS; see [session report](led-dance-research/session_report_2026-12-05_mac_setup.md))
- [x] First ESP32 flash and bench run (6 Dec 2026: suit 1, 8 segments / 696 LEDs, LED check and test show over USB; see [session report](led-dance-research/session_report_2026-12-06_first_flash_wifi.md))
- [x] First wireless run: suit 1 on a phone hotspot, ARM / START / BLACKOUT from Show Mode, clock within ±5 ms (6 Dec 2026)
- [x] Custom animations: write your own effect code, run LED by LED on the ESP32
- [x] Flicker fixes: I2S LED output, dithering off, `fill` steady-colour test; ARM blinks the whole suit (7 Dec 2026)
- [x] Live preview on the suit: Show Studio drives the costumes over Wi-Fi while you play, pause or scrub (7 Dec 2026)
- [x] Hand-made show for the song: beat-tracked cues and 28 animations ([shows/suit1-song](shows/suit1-song/README.md))
- [x] Suit 1's real LED layout in the twin, traced from the costume sketches (cap, blazer, belt, joggers, shoes)
- [x] Full light test of suit 1 with the music (mains adapter, 7 Dec 2026)
- [x] Stage animations for several suits: light passing between dancers, two-suit demo show ([shows/two-suits-song](shows/two-suits-song/README.md))
- [x] Suit 1 on a new hotspot; restart loop traced to a bad ground on the Belt strip, Belt moved to GPIO 13 (8 Dec 2026, [session report](led-dance-research/session_report_2026-12-08_flash_from_app.md))
- [x] **Flash from LumaCue:** ⚡ Flash builds and uploads a costume's firmware over USB, then checks it joined the Wi-Fi (8 Dec 2026)
- [x] Suit 2's ESP32 flashed from LumaCue as Dancer 2 and online on the hotspot (8 Dec 2026, bare board)
- [x] **＋ Add dancer** in Show Studio and Show Mode: set the new suit's LED counts and GPIO pins (copied from Dancer 1), then flash its ESP32 (9 Dec 2026)
- [ ] Full light test of suit 1 on battery
- [ ] Power limit set to the suit's battery / adapter (now 1 A per costume)
- [ ] Gloves on suit 1 (Costume setup → Gloves)
- [ ] Suit 2's strips wired and set up, then both suits together ([checklist](shows/two-suits-song/README.md#adding-suit-2-checklist))
- [ ] **Flash-once firmware:** one firmware for every suit, flashed once; the show, LED layout and pins sent over Wi-Fi (**Send to suits**) and saved on the suit (needs an animation interpreter on the ESP32)
- [ ] Wi-Fi name and password set over USB or from a phone, so a new hotspot never needs a new build
- [ ] Flash in the browser itself (Web Serial + esptool-js) on laptops without arduino-cli
- [ ] Show router instead of the phone hotspot
- [ ] Live show with about 10 dancers (December 2026), then a demo video
- [x] Desktop app for Windows, Linux and macOS (v0.2.0)
- [ ] Offline all-in-one installers for macOS, Windows and Linux: everything works without internet, flashing toolchain included (future)
- [ ] [PoseCue](https://github.com/aswinsamuel-codes/PoseCue): film a dancer and generate cues from their moves
- [ ] Signed radio packets, so other transmitters can't inject commands
- [ ] DMX / Art-Net output for stage lights

## Contributing

Issues and pull requests are welcome. Run `npm run check` before opening a pull request. If you change the costume firmware, change its TypeScript port in `lumacue/lib/show/bench.ts` too: the tests will tell you if they drift apart.

Security problems: please report them privately, as described in [SECURITY.md](lumacue/SECURITY.md).

## License

[MIT](LICENSE) © 2026 Aswin Samuel

Built on ideas from WLED, xLights and NTUEE LightDance.
