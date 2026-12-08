# LumaCue on ESP32 (Wi-Fi router or ESP-NOW) — the planned costume controller

## Wi-Fi router link, no base station (5 Dec 2026) — now the default

The costumes join **one Wi-Fi router** and the **LumaCue desktop app is the base station**: no base station board.
Show Mode → **CONNECT WI-FI**. The app sends the same ARM / START / time BEACON / BLACKOUT packets as `base.ino`
(same 10-byte packet, same commands, same printed lines), over UDP on the router. Each costume still plays the show
from its own memory, so a late or lost packet never freezes the lights; beacons only correct the clock.

```
 LumaCue app (laptop) ──Wi-Fi/Ethernet──► show router ──2.4 GHz──► costume 1 … costume 5 (ESP32)
   UDP 4211 ◄── hello every 1 s (dancer, state, signal)         UDP 4210 ◄── ARM · START · BEACON · BLACKOUT
```

| | |
|---|---|
| Ports | costumes listen on **UDP 4210**, the app on **UDP 4211** (`lumacue_protocol.h`, `lumacue/lib/wifi/protocol.ts`) |
| Finding costumes | each costume sends a 12-byte **hello** every second (broadcast until it knows the app's address, then direct). Show Mode lists every dancer: IP, state, signal (⚠ below −75 dBm); the checklist names dancers not online |
| Low delay | START and beacons go **direct to each costume** (unicast: the router sends them at once and retries); broadcasts can wait for the router's DTIM beacon, so they are only an extra copy of ARM and BLACKOUT. `WiFi.setSleep(false)` on the costume; it keeps the **fastest** of the last 8 beacons (`smoothArrival`), so a beacon the router held back cannot pull the clock late |
| Firmware | the download writes the router name, password and dancer number into `costume.ino` (`// LINK` block); no base files in the zip. Choose **LINK: Wi-Fi router** in the firmware dialog. ESP-NOW + `base.ino` still available (**LINK: ESP-NOW**) |
| Security | the app's `/api/wifi` only takes commands from Show Studio open on the same computer (server on 127.0.0.1, same-origin check). The Wi-Fi password is not saved by LumaCue and not in the firmware record. The Docker image has the link off (`LUMACUE_WIFI=off`) |

**Router setup (show night):**
1. A **dedicated router** just for the show (no internet needed). Use **2.4 GHz** (the ESP32 has no 5 GHz), a **fixed channel 1, 6 or 11** (pick the emptiest at the venue), **WPA2**, a 20 MHz channel width.
2. Put the router **high and in view of the stage**, not behind the stage or a rack. Big stage: keep it within ~30 m; costumes show their signal in Show Mode, aim for better than −70 dBm.
3. Optional: give each costume a **fixed address** (DHCP reservation by MAC). Not required: the app learns each costume's address from its hello.
4. Connect the laptop to the same router (an Ethernet cable is best). Run the **desktop app** or `npm run dev` (not the Docker image). The first time, macOS asks to allow incoming connections for LumaCue/node: **Allow**, or no hellos arrive.
5. Download each dancer's firmware with the router's name and password, flash it, power the costumes, then **CONNECT WI-FI**: all 5 dancers should show *online* before ARM.

The ESP32 has no SSH: the app talks to each costume directly over UDP. Firmware is still flashed over USB (updating over Wi-Fi, OTA, is a possible next step).


**Update (5 Dec 2026): both sketches now compile** on macOS with arduino-esp32 core 3.3.12 + FastLED 3.10.8 (now 3.10.10: see Segments) (base 888 KB / 67 % flash, costume 941 KB / 71 % flash, no errors), and LumaCue's end-to-end ESP32 compile test passes. **6 Dec 2026: flashed and run on a real ESP32 (ESP32-D0WD-V3): boots, LED check, USB-started show incl. custom animations.** Mac setup: see "Compiling the ESP32 firmware on macOS / Linux" in the root README.

**Status (1 Nov 2026): written, NOT yet compiled, never run on an ESP32.** The ESP32 toolchain (arduino-esp32 core 3.3.12) is installed in `tools/arduino-esp32/`, but on the development laptop **Windows Smart App Control blocks the compiler's programs** (Code Integrity events 3033/3077 for the unsigned `xtensa-esp-elf` tools), so it can't run there. Compile on a machine without that block (or in the cloud) before flashing; the same block will likely stop uploads from that laptop too. The code is checked against the bench sketches by LumaCue's tests, and the shared render and canvas code compiles for the Nano, but the ESP32-only parts (ESP-NOW, FreeRTOS tasks) still need their first compile.

To compile-check it from LumaCue's tests once the esp32 core is installed: `ARDUINO_ESP32_DATA=<Arduino data folder> ARDUINO_LIBRARIES=<folder with FastLED> npm test` (see `lumacue/tests/firmware-compile.test.ts`).

The show format, effects, sync rules and serial commands are the **same as the bench sketches**. LumaCue's tests (`lumacue/tests/esp32.test.ts`) fail if the render code, sync state machine, serial commands or packet layout drift from the bench versions. So the Show Studio preview, *Costume view*, preflight and the sync simulator all apply to the ESP32 build as they are.

| | Bench (Nano) | ESP32 |
|---|---|---|
| Radio | NRF24L01+PA+LNA | ESP-NOW broadcast (built in, Wi-Fi channel 1, no router) |
| LEDs | 5 mm bi-colour or WS2812B | WS2812B only |
| Flash for the show | ~1,100 cues | far more (a few MB) |
| Current limit in firmware | 500 mA | 1,000 mA (FastLED scales brightness down) |
| Base station button | D2 to GND | BOOT button (GPIO 0) |
| Base reference LED | D3 + resistor | on-board LED (GPIO 2 on most dev boards) |

## Each dancer's costume: own LED counts and pins (5 Dec 2026)

Hand-made costumes differ (one pant leg 106 LEDs, the other 105). **Costume Setup → DANCER N** asks, for that dancer,
the LED count of each segment's strip and the GPIO pin its data wire goes to; empty values follow **ALL DANCERS**.
Open it by clicking a dancer on the stage in Show Studio, the ⚙ next to a dancer's timeline track, or a costume card
(or a dancer in the router table) in Show Mode. Each dancer's firmware, its "needs new firmware" check, the stage and
the Costume view use that dancer's own numbers; they are saved in the browser and in the show file.

Show Mode has a **Simulation** switch (off by default): off shows one card per real costume (segments, LEDs, pins,
firmware state, Wi-Fi status); on brings back the digital twin and the SIMULATE base station for rehearsing.

## Live preview from Show Studio (Wi-Fi)

With the Wi-Fi link on, Show Studio's **📡 Suit: LIVE** button sends every preview frame to the costumes
(`PKT_FRAME`, ~30 frames/s, up to 450 LEDs per packet). The suit shows exactly what the preview shows while you
play, pause or scrub, with no firmware upload, so you can check colours as you edit. Show Mode still plays the show
stored in the firmware: download and upload it again after editing. The costume leaves live mode on ARM, START,
when live is switched off, or 1.5 s after the last frame. ARM now blinks the whole costume amber 3 times.

## Several suits: Stage animations

Custom animations can read `dancer` (0 = Dancer 1) and `dancers` (dancers in the show). In the firmware they are
the constants `DANCER_ID - 1` and `NUM_DANCERS`, written by the firmware download, so each suit knows where it
stands. The Animations dialog offers 15 **Stage** starting points (pass the light, domino, call and response,
echo kick, stadium wave…); they place each LED on the line of dancers as `X = (dancer + x / 255) / dancers`, with
Dancer 1 on the audience's left. A show can have up to 64 animations. See `shows/two-suits-song`.

## LED output, dithering and the steady-colour test (7 Dec 2026, tested on suit 1)

- **I2S output is the default.** `LED_OUTPUT_I2S` at the top of costume.ino picks FastLED's driver: `1` (default)
  I2S1 with DMA, every strip in one parallel stream, so Wi-Fi interrupts can't disturb the LED timing; `0` RMT, one
  channel per strip. The frame takes ~12 ms either way (696 LEDs, 8 strips): encoding on the CPU dominates, not the
  wire time (~4.4 ms for the longest strip).
- **Dithering is off.** FastLED's temporal dithering showed as a flickering "beat" on dim colours and slow fades
  (the show's opening fade) at 70–100 frames/s.
- **`fill R G B` / `fill off`** over USB holds every LED on one steady colour. Flicker on a steady colour is the
  wiring (loose joints, data resistor, ground), not the software. Use 220–470 Ω in each data line (1 kΩ is too much
  for the ESP32's 3.3 V signal), close to the first LED, soldered.

## Phone hotspot as the show network (6 Dec 2026, tested on hardware)

A phone hotspot works as the "show router" for rehearsals. Three things made it work:

- **Names with a trailing space or other capitals.** Hotspot names often end in an invisible space
  ("My Phone " with a space at the end). If no network has the exact name, the costume scans in the background and joins the one
  that matches apart from spaces/capitals, and says so on USB serial.
- **Hotspots drop broadcasts between devices**, so the costume's first hellos never reach LumaCue. Until a
  costume is online (and never mid-show), LumaCue now sends a 10-byte `PKT_DISCOVER` straight to every address on
  its network every 3 s; the costume learns LumaCue's address from it and answers directly. It has no other effect.
- **USB diagnostics:** `status` prints the Wi-Fi state (or the last join error in words), `scan` lists the
  2.4 GHz networks the costume can see with channel and signal.

Tested with suit 1 on a 2.4 GHz WPA2 hotspot: joined, showed online in Show Mode, ARM / START / BLACKOUT over Wi-Fi.

## Fade, wipe, rainbow, pulse, strobe and twinkle LED by LED (6 Dec 2026)

On the ESP32 these six effects now run through the custom-animation engine (built-in code in
`BUILTIN_ANIMS`, lib/show/animation.ts) with the same maths as the Studio preview, so the
costume matches the preview LED by LED. Before, they were cut into 250 ms steps of one colour
per segment (still the case on the Nano bench). A 3.5 min show went from 3,471 cues to 352.

## Custom animations: your own effect code (6 Dec 2026)

Show Studio → **✎ Animations** (or **+ NEW** under *My animations* in the right panel):

1. **Name** the animation and pick an example to start from.
2. **Write its code**: a few lines of Arduino-style C that run once per LED, about 100 times a second.
   Read `i n seg t dur x y speed r1 g1 b1 r2 g2 b2`, set `r g b` (0–255). Helpers: `sin cos sqrt pow floor ceil round abs fmod min max clamp wave noise hueR hueG hueB PI`.
   The code is checked as you type (bad lines turn red) and plays live on the costume's segments.
3. **Add to timeline**: it becomes a clip like any other; colour 1, colour 2 and speed come from the clip.

The same code goes into `costume.ino` (the `ANIMS` and `ANIM_ARGS` blocks, cue effect `FX_CUSTOM`),
so the ESP32 lights what the stage preview shows (`tests/animation.test.ts` compares the two).
The Nano bench costume can't run custom code; it shows colour 1 instead.
Animations are saved in the show file, so they travel with the show.

## How the costume firmware is organised (1 Nov 2026)

Built on the open-source patterns of WLED, xLights and NTUEE LightDance, adapted to LumaCue's cue tables:

| Part | What it does |
|---|---|
| **Core 0: `commsTask`** | Applies radio packets (queued by the ESP-NOW callback, which runs in the Wi-Fi task on core 0), the START / beacon / BLACKOUT state machine, show-end and link-loss checks. Waits ~1 ms between passes |
| **Core 1: `renderTask`** | Draws a frame every `FRAME_MS` (10 ms = 100 fps) on a fixed beat (`vTaskDelayUntil`), then `FastLED.show()`. Radio work can't make the lights stutter |
| `stateLock` (mutex) | Stops the two tasks touching the show state at the same moment; `FastLED.show()` runs outside it |
| **Local playback** | The show (cue table) is stored in flash; the radio only starts it and sends time beacons. Clock error above **20 ms** (`SNAP_MS`) jumps; below it eases in |
| **Canvas effects** | RISE (up the body), SWEEP (left → right), RIPPLE (out from the chest) move by each LED's **position on the body** (`PIX_POS`, 0–255), not its place on the strip. LumaCue's download fills `PIX_POS` from Costume Setup (zone sizes + body positions), so the same show works on any LED layout. Same maths as `lumacue/lib/show/canvas.ts` and the bench costume |
| Level shifting | 3.3 V data → 5 V strip through a 74AHCT125 (see Wiring) |

## Segments and GPIO pins (5 Dec 2026)

A costume is split into **segments** (zones), each with its own strip and **its own GPIO data pin**, e.g. the
**LED suit (segments)** template in Costume Setup:

| Segment | Body position | LEDs (planning) | GPIO |
|---|---|---|---|
| A Hat | Hat | 20 | 23 |
| B Body left | Body, left half | 30 | 27 |
| C Body right | Body, right half | 30 | 14 |
| D Arm left | Arm, left | 35 | 32 |
| E Arm right | Arm, right | 35 | 33 |
| F Glove left | Glove, left | 12 | 18 |
| G Glove right | Glove, right | 12 | 19 |
| H Leg left | Leg, left | 50 | 25 |
| I Leg right | Leg, right | 50 | 26 |
| J Shoe left | Shoe, left | 15 | 21 |
| K Shoe right | Shoe, right | 15 | 22 |

Left/right are the dancer's own (the dancer's left shows on the audience's right in the twin).
**Nothing is hard-coded by hand any more:** in Costume Setup, type each segment's **LED count** (count the LEDs on the
built strip) and pick its **ESP32 pin**. The firmware download writes them into `costume.ino` between
`// SEGMENTS begin` and `// SEGMENTS end`:

```cpp
constexpr uint8_t  NUM_ZONES = 11;
constexpr uint16_t ZONE_LEDS[NUM_ZONES] = { 20, 30, 30, 35, 35, 12, 12, 50, 50, 15, 15 };
constexpr uint8_t  ZONE_PINS[NUM_ZONES] = { 23, 27, 14, 32, 33, 18, 19, 25, 26, 21, 22 };
...
#define ADD_LED_STRIPS() \
  FastLED.addLeds<WS2812B, 23, GRB>(leds(), 0, 20); \
  FastLED.addLeds<WS2812B, 27, GRB>(leds(), 20, 30); ...
```

- Up to **16 segments** and **1,500 LEDs** per costume. Cue zone masks are 16-bit (`ZA` … `ZP`, `ZALL`).
- Segments that **share a pin** are one strip, chained in list order, so they must be next to each other in Costume
  Setup (LumaCue refuses a download otherwise).
- Pins offered are the safe outputs of an ESP32-WROOM-32: 4, 5, 13, 14, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33
  (and 2, 12, 15 with a warning: boot strapping pins). Not offered: 0 (BOOT), 1/3 (USB serial), 6–11 (flash), 34–39 (input only).
  16/17 are used for PSRAM on WROVER boards.
- The classic ESP32 has **8 RMT LED channels**. With more than 8 strips, FastLED 3.10 reuses channels in turns
  (its RMT5 worker pool), so it works, but each frame takes longer to send.
  **Use FastLED 3.10.10 or newer.** Measured on a real ESP32 (6 Dec 2026, 10 strips / 296 LEDs): FastLED 3.10.8 leaks
  ~70 bytes per frame (free memory fell 6-7 KB/s) and the board rebooted after ~36 s of animation; 3.10.10 holds free
  memory flat (~214 KB). The sketch refuses to compile with 3.10.0-3.10.9.
  Frame time with 3.10.10: drawing (including custom animations) ~0.8 ms, sending to 10 strips ~8.5 ms of the 10 ms frame.
- **USB bench commands** (Serial Monitor, 115200, newline): `start [seconds]` plays the show with no radio, `stop`,
  `status` (state, show time, frame timing, free memory), `test` (lights each segment in turn: the LED check that also
  runs at boot: A red, B green, C blue, D yellow, E cyan, F magenta, G white, then the colours repeat).
- At boot the costume prints its wiring on Serial (115200), e.g. `A Hat: 20 LEDs on GPIO 23 (pixels 0-19)`, so you
  can check each strip against the plan.
- Compiled 5 Dec 2026 with an 11-segment suit and a 3-minute auto-cued show: 982,731 bytes (74 % of flash).
  **Not yet run on hardware.**

## Flash from LumaCue: no download, no Arduino IDE (8 Dec 2026, tested)

Show Studio → **Costume firmware** → choose the dancer, the **Wi-Fi router** link, the hotspot or router name and password → plug the costume's ESP32 into this computer by USB → **⚡ Flash Dancer N to USB board**.

LumaCue builds that dancer's firmware and uploads it (460800 baud, then 115200 if that fails), checks the upload, and watches the board start: it reports **"joined the Wi-Fi at …"**, or what went wrong. Show Mode then shows the firmware as matching the show.

- Needs `arduino-cli` with `esp32:esp32` 3.3.12 and FastLED 3.10.10 on this computer (setup in the [main README](../../README.md#compiling-the-esp32-firmware-on-macos--linux)). It uses `~/.lumacue-arduino/arduino-cli.yaml` if that file exists; `LUMACUE_ARDUINO_CLI` and `LUMACUE_ARDUINO_CONFIG` override the program and config.
- Only Show Studio on this computer can flash (same checks as the Wi-Fi link), only the costume sketch is accepted, and the sketch with the Wi-Fi password is deleted after the build. `LUMACUE_FLASH=off` turns it off.
- **"The board didn't answer"**: hold BOOT while you click Flash, or try another USB cable (charge-only cables don't carry data).
- **"Port in use"**: close the Arduino Serial Monitor.
- **"Flashed, but the board keeps restarting"** (`TG1WDT_SYS_RESET` in the log, right after "LED output: …"): check the strip wiring and grounds. On suit 1 this was a bad ground on the Belt strip ([session report](../../led-dance-research/session_report_2026-12-08_flash_from_app.md)).

## Get the firmware

Show Studio → **→ Costume firmware** → Board **ESP32 (ESP-NOW)** → download one dancer or **All dancers**. The zip contains `base/base.ino` and `costume/costume.ino` (or `dancer_NN/costume/costume.ino`), with the show, its length, the zone sizes and brightness already filled in.

## Build in the cloud and flash from the browser (no compiler on the laptop)

Windows Smart App Control on the development laptop blocks the ESP32 compiler (and probably the
Arduino IDE's ESP32 uploader), so firmware is compiled on GitHub and flashed from Chrome/Edge:

1. **Build.** Pushing anything under `firmware/` runs the **Firmware build** workflow
   (`.github/workflows/firmware.yml`) on GitHub. For a show, put LumaCue's firmware download in
   `firmware/shows/<show>/` first (see `../shows/README.md`). You can also start it by hand:
   GitHub → **Actions** → **Firmware build** → **Run workflow**.
2. **Download.** Open the finished run and download the **lumacue-firmware** artifact (a zip).
   Inside, each sketch has a folder (`/` written as `__`), e.g. `esp32__costume/costume.ino.merged.bin`.
   The job summary lists flash and RAM use per sketch.
3. **Flash** (Chrome or Edge, ESP32 on USB):
   - Open Espressif's web flasher: <https://espressif.github.io/esptool-js/>
   - **Connect**, pick the ESP32's COM port (if it won't connect: hold **BOOT**, press **EN/RST**, release BOOT).
   - Flash address **0x0**, file = the **`.merged.bin`** (bootloader + partitions + app in one) → **Program**.
   - Press **EN/RST**. In LumaCue Show Mode (or any serial monitor at 115200) you should see
     `LumaCue costume (ESP32, ESP-NOW)` and `Radio OK`.
4. Label each board (base / dancer number) as you flash it.

The browser flasher talks to the board through Chrome's Web Serial, so nothing new is installed or run on the laptop.

## Arduino IDE setup

1. *File → Preferences → Additional boards manager URLs:* `https://espressif.github.io/arduino-esp32/package_esp32_index.json`
2. *Boards Manager:* install **esp32 by Espressif Systems**.
3. *Library Manager:* install **FastLED**.
4. Board: **ESP32 Dev Module**. Upload `base.ino` to the base ESP32 and `costume.ino` to each costume.

## Wiring (costume)

| From | To |
|---|---|
| Each segment's ESP32 GPIO (see *Segments and GPIO pins*; GPIO 5 if not set) → ~330 Ω resistor | That segment's strip DIN |
| 2S LiPo T-plug → 2S protection board (B+, B−; middle wire from the 3-pin balance lead to BM) | Battery in. Charge the pack **off the costume** on the balance charger |
| Protection board P+ → rocker switch → buck IN+ ; P− → buck IN− | Costume power switch (emergency cut-off) |
| Buck (5 V BEC) **5 V** out | Strip 5 V **and** ESP32 5V/VIN pin (check 5.0–5.2 V with a meter first) |
| Buck GND out | Strip GND **and** ESP32 GND (common ground) |
| 1000 µF (or 100 µF from the kit) | Across strip 5 V / GND, at the strip input |

**3.3 V data → 5 V strip:** the ESP32's 3.3 V data signal is below the WS2812B's specified input-high level at 5 V. It usually works with a short data wire, but that isn't guaranteed. If the first LED flickers or shows wrong colours, add a 74AHCT125 level shifter, or run the first LED from a slightly lower supply. **Test this on the bench before building 10 costumes.**

## Test plan additions (on top of the bench T1–T12)

| # | Test | Pass |
|---|---|---|
| E1 | Base + 1 costume on the desk: ARM, START, BLACKOUT from Show Mode | Same behaviour as the bench sketches |
| E2 | 3 costumes, 10 m, people between them; filmed in slow motion | Costumes within ±20 ms of each other |
| E3 | Base clock vs music (T12 with music sync off/on) | Readout within ±20 ms with sync on |
| E4 | 3 min at the chosen brightness from a 5,000 mAh bank, then 30 min idle | No brown-outs; bank doesn't switch off during blackouts |
| E5 | Wi-Fi-heavy room (phones, venue Wi-Fi): repeat E2 | Beacons still arrive (`dropped~` low in Serial Monitor) |
