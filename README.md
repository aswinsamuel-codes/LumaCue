<p align="center">
  <img src="lumacue/public/lumacue-logo.svg" width="120" alt="LumaCue logo: a 4 × 4 grid of LED squares, six lit as an L, with a pink cue square">
</p>

<h1 align="center">LumaCue</h1>

<p align="center">
  <strong>Open-source light shows for LED dance costumes.</strong><br>
  Design the show on a music timeline, preview it on a digital twin of every dancer,<br>
  flash the costumes straight from the app, and run the show live in sync with the music.
</p>

<p align="center">
  <a href="https://github.com/aswinsamuel-codes/LumaCue/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/aswinsamuel-codes/LumaCue?include_prereleases&label=release"></a>
  <a href="https://github.com/aswinsamuel-codes/LumaCue/actions/workflows/firmware.yml"><img alt="Firmware build" src="https://github.com/aswinsamuel-codes/LumaCue/actions/workflows/firmware.yml/badge.svg"></a>
  <a href="https://github.com/aswinsamuel-codes/LumaCue/actions/workflows/docker.yml"><img alt="Docker image" src="https://github.com/aswinsamuel-codes/LumaCue/actions/workflows/docker.yml/badge.svg"></a>
  <img alt="Status" src="https://img.shields.io/badge/status-beta-blue">
  <img alt="Hardware" src="https://img.shields.io/badge/hardware-tested%20on%20ESP32-brightgreen">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-green">
  <img alt="Made with" src="https://img.shields.io/badge/Next.js-Arduino%20%7C%20ESP32-6E40C9">
</p>

---

## What it is

LumaCue is a complete toolchain for **synchronised LED costume shows**: a crew of dancers whose suits, hand bands and jackets light up exactly on the beat. It scales from a single costume to a full ensemble: every dancer gets their own costume setup, firmware and track on the timeline.

- **Show Studio:** load a song and see its waveform, beat grid and energy sections, then draw light clips on a timeline for all dancers or one dancer at a time. **✨ Auto cues** writes a first draft from the music. **71 ready-made animations** (⚡ cyberpunk and split across the dancers, 🔥 energetic, 🌙 calm, whole-line and single-costume looks) are one click away, each previewed on every dancer at once. Or write your own effects in a small C-like language.
- **Digital twin:** every costume previewed exactly as the firmware will light it, on your own LED layout. Upload a sketch or photo of the costume and trace the strips over it.
- **Costumes:** set each strip's LED count and GPIO pin, add dancers with **＋ Dancer** (or duplicate one that is wired the same way), and share a costume as a design file.
- **One-click flashing:** plug a costume's ESP32 into the laptop and click **⚡ Flash**. LumaCue builds the firmware for that dancer, uploads it and checks the costume joined the show Wi-Fi. No Arduino IDE needed.
- **📶 Show hotspot:** enter the phone hotspot or router once per show; it goes into every costume's firmware, and Costume setup shows which dancers are ready and online.
- **Show Mode:** arms and starts every costume over Wi-Fi, keeps them locked to the music, and has instant BLACKOUT and rehearse-from-any-section. **Live preview** lets the costumes follow the editor while you design.

**Costumes play the show from their own memory.** The laptop only starts them and keeps their clocks in step, so a dropped packet or a laptop crash doesn't stop the show.

## How it works

```
 Song ──► Show Studio ─────────────────► ⚡ Flash over USB (or download the sketches)
          timeline · auto cues · twin            │  show, LED layout and pins built into the firmware
          costume setup · preflight              ▼
                                         Dancer costumes: ESP32 + WS2812B strips
 Show Mode ──UDP──► show Wi-Fi (router or phone hotspot) ──►  ARM · START · time beacons · BLACKOUT
   music sync                                                   each costume renders its own show at 100 fps
```

The laptop running LumaCue is the base station: no extra hardware is needed between the laptop and the costumes. A radio base station (ESP-NOW or NRF24) is available for venues without Wi-Fi.

## Hardware

### Costume controllers

| Controller | Link | LEDs | Status |
|---|---|---|---|
| **ESP32** (ESP32-WROOM / DevKit, 4 MB flash) | Wi-Fi router or phone hotspot, or ESP-NOW | Up to 16 WS2812B strips, each on its own GPIO pin; all strips driven in parallel (I2S) | **Recommended.** Tested on a full LED suit |
| ESP32 + ESP-NOW base station | ESP-NOW radio from a second ESP32 on the laptop's USB | As above | Supported (firmware included) |
| Arduino Nano (ATmega328P) + NRF24L01+ | 2.4 GHz radio from a Nano base station | 3 zones: 5 mm bi-colour LEDs or a WS2812B strip | Bench kit for learning and testing |
| Raspberry Pi | Wired GPIO from a WebSocket server | IR hand bands (Hand Band tab) | Supported, see [`lumacue/hardware`](lumacue/hardware/README.md) |

Other ESP32 variants (S3, C3) are expected to work with the RMT output build (`LED_OUTPUT_I2S 0`) but haven't been tested yet.

### LEDs, power and network

| Part | Use | Notes |
|---|---|---|
| **WS2812B** (5 V, GRB) strips | Costume segments | 30–144 LEDs/m. Other FastLED strips (SK6812, WS2811, WS2813/15) need a one-line firmware change |
| 5 V power bank or mains adapter | Costume power | Size it for the strips; the firmware caps the current (1 A by default, set per show) |
| 330 Ω resistor per data line | Between the GPIO and the strip's DIN | Ground every strip directly to the controller's ground |
| Any 2.4 GHz Wi-Fi router or phone hotspot | Show network | A dedicated router is recommended for large ensembles |
| Laptop: Windows, macOS or Linux | Show Studio and Show Mode | Chrome or Edge for USB (Web Serial); [`arduino-cli`](#firmware-toolchain) for one-click flashing |

Wiring, safe GPIO pins and the costume firmware: [`firmware/esp32/README.md`](firmware/esp32/README.md).

## The logo

<img src="lumacue/public/lumacue-logo.svg" width="64" align="left" alt="">

**Precision grid.** Sixteen LED squares, like the pixels of a costume. Six are lit as an **L** (a strip of LEDs, and LumaCue's initial), and one pink square is the **cue**. On the sign-in screen the L squares slide in one at a time and the cue snaps on; the desktop splash screen loops the same build while LumaCue starts. Source: [`lumacue/public/lumacue-logo.svg`](lumacue/public/lumacue-logo.svg); app icons are generated by [`lumacue/desktop/make_icons.py`](lumacue/desktop/make_icons.py).

<br clear="left">

## Project status

LumaCue is in beta. The full pipeline works on real hardware: a prototype LED suit (8 strips, 696 LEDs on an ESP32) is flashed from the app and runs complete song shows over Wi-Fi, with ARM / START / BLACKOUT, clock sync within ±5 ms and live preview from the editor. Several costumes run together on one network, each with its own dancer number.

Measurements, test setup and what is still to be tested: **[Hardware validation and benchmarks](docs/hardware-validation.md)**.

## Repository layout

| Folder | What's inside |
|---|---|
| [`lumacue/`](lumacue/README.md) | **Show Studio** (Next.js + TypeScript): timeline, twin, costume setup, flashing, Show Mode, desktop app, tests |
| [`firmware/esp32/`](firmware/esp32/README.md) | ESP32 costume and ESP-NOW base firmware, wiring, pins, flashing |
| [`firmware/bench_sync_test/`](firmware/bench_sync_test/README.md) | Nano + NRF24 bench kit: base station, test costume, test plan T1–T12 |
| [`firmware/shows/`](firmware/shows/README.md) | Drop a show here and GitHub Actions compiles every costume's firmware |
| [`shows/`](shows/suit1-song/README.md) | Example shows with their costume setup, and the scripts that built them |
| [`docs/`](docs/hardware-validation.md) | Hardware validation, benchmarks and release notes |
| [`led-dance-research/`](led-dance-research/README.md) | Research, hardware review, decision log and session reports |

## Download

Get the desktop app from **[Releases](https://github.com/aswinsamuel-codes/LumaCue/releases)**: Windows `.exe`, Linux `.deb` / AppImage, or macOS `.dmg` (Intel and Apple Silicon). The installers are not code-signed yet. On Windows choose *More info → Run anyway*; on macOS right-click the app and choose *Open*.

Prefer Docker? `docker build -f lumacue/Dockerfile -t lumacue .` then `docker run -p 127.0.0.1:3000:3000 lumacue`, and open http://localhost:3000 in Chrome or Edge. (The Docker image has no USB or Wi-Fi link: use it for designing shows.)

## Quick start (from source)

Requirements: Node.js 20+, Chrome or Edge. For one-click flashing, the [firmware toolchain](#firmware-toolchain).

```bash
git clone https://github.com/aswinsamuel-codes/LumaCue.git
cd LumaCue/lumacue
npm install
npm run dev            # open http://localhost:3000
```

0. **Sign in:** on first start, type your name and choose an access code. Each person on the laptop gets their own code, shows, cues and costume setup; **Sign out** (top right) locks the screen for the next person. The first person is the admin and manages everyone in **👥 People**.
1. **Costume setup:** pick a template (LED suit, hand bands, full suit…) or upload your own design, then set each strip's LED count and GPIO pin. To draw a new costume, use **✏️ Sketch → Twin** on the digital twin: draw or drag LED strip pieces onto the dummy, or upload sketches and let Claude build it (paste an API key from Anthropic, OpenAI, Google Gemini, OpenRouter, Groq or xAI in **👤 My profile** by clicking your name at the top right; LumaCue detects which one it is. Or run `ant auth login` once for Claude).
2. **Dancers:** click **＋ Dancer** for each costume. Use **⧉ Duplicate** when a costume is wired the same way as another.
3. **Music and cues:** load the song, press **✨ Auto cues**, then edit the clips on the timeline. Preview everything on the digital twin.
4. **Flash:** open **Costume firmware**, enter the show Wi-Fi, plug a costume in by USB and click **⚡ Flash**. Repeat for each dancer.
5. **Show Mode:** **CONNECT WI-FI**, check every dancer is online, then **ARM** and **START**.

Full workflow: [`lumacue/README.md`](lumacue/README.md). No hardware yet? **SIMULATE** in Show Mode runs virtual costumes with realistic clock drift and packet loss.

## Firmware toolchain

One-click flashing and local firmware builds use `arduino-cli` with the ESP32 core and FastLED. Keep a separate Arduino setup in a folder **without spaces**, so it doesn't change the Arduino IDE's own boards (macOS / Linux):

```bash
D=$HOME/.lumacue-arduino && mkdir -p $D
printf 'board_manager:\n  additional_urls:\n    - https://espressif.github.io/arduino-esp32/package_esp32_index.json\ndirectories:\n  data: %s/data\n  downloads: %s/downloads\n  user: %s/user\nnetwork:\n  connection_timeout: 1800s\n' $D $D $D > $D/arduino-cli.yaml
arduino-cli --config-file $D/arduino-cli.yaml core update-index
arduino-cli --config-file $D/arduino-cli.yaml core install esp32:esp32@3.3.12
arduino-cli --config-file $D/arduino-cli.yaml lib install FastLED@3.10.10
```

LumaCue finds this setup automatically. Without it, download the sketches from **Costume firmware** and upload them with the Arduino IDE, or let GitHub Actions build them ([`firmware/shows/`](firmware/shows/README.md)).

## Testing

```bash
cd lumacue
npm test               # unit + integration tests (Vitest)
npm run check          # types + lint + tests
npm run dev:test       # a TEST COPY at http://localhost:3100, next to npm run dev
```

The test copy has its own address, so the people, shows and costumes you make there are saved separately and never touch your real ones at http://localhost:3000.

The tests keep the TypeScript twin and the C++ firmware in step: the costume renderer, custom animations, sync state machine, serial commands and packet layout are checked against the `.ino` sketches, and a virtual bench simulates drift, packet loss and late joins.

End-to-end firmware build (auto-cue a show, export a dancer's ESP32 firmware, compile it):

```bash
cd lumacue
ARDUINO_CLI=$(which arduino-cli) ARDUINO_ESP32_DATA=$HOME/.lumacue-arduino/data \
ARDUINO_LIBRARIES=$HOME/.lumacue-arduino/user/libraries npx vitest run tests/firmware-compile.test.ts
```

## Roadmap

**Done**

- [x] Show Studio: music timeline, beat grid, auto cues, sections, cue sheet
- [x] Custom animations, run LED by LED on the costume, and stage animations across several dancers
- [x] Digital twin with drawn LED layouts, costume design pictures and design files
- [x] ESP32 costume firmware: up to 16 strips on their own GPIO pins, I2S output, 100 fps
- [x] Wi-Fi show network (router or phone hotspot) with the laptop as base station
- [x] Full LED suit validated on hardware: complete shows, sync, BLACKOUT ([results](docs/hardware-validation.md))
- [x] Live preview on the costumes while editing
- [x] One-click flashing over USB from the app
- [x] Add dancers with their own LED counts and pins, or duplicate a costume
- [x] Desktop app for Windows, Linux and macOS

**Next**

- [ ] Battery runtime test and per-costume power profiles
- [ ] Large-ensemble test: 10+ costumes on a dedicated show router
- [ ] Flash-once firmware: shows and LED layouts sent to the costumes over Wi-Fi
- [ ] Wi-Fi details set over USB or from a phone, so a new network never needs a new build
- [ ] Flashing from the browser without `arduino-cli` (Web Serial)
- [ ] Gloves and other accessories on their own pins
- [ ] Bench kit validation (Nano + NRF24, test plan T1–T12)

**Later**

- [ ] Offline all-in-one installers for macOS, Windows and Linux, flashing toolchain included
- [ ] [PoseCue](https://github.com/aswinsamuel-codes/PoseCue): film a dancer and generate cues from their moves
- [ ] Signed show packets, so other devices can't send commands
- [ ] DMX / Art-Net output for stage lights

## Contributing

Issues and pull requests are welcome. Run `npm run check` before opening a pull request. If you change the costume firmware, change its TypeScript port in `lumacue/lib/show/bench.ts` too: the tests will tell you if they drift apart.

Security problems: please report them privately, as described in [SECURITY.md](lumacue/SECURITY.md).

## License

[MIT](LICENSE) © 2026 Aswin Samuel

Built on ideas from WLED, xLights and NTUEE LightDance.
