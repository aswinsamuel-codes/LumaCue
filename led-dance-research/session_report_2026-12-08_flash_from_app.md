# Session report: new hotspot, suit 1 fault, flashing from LumaCue, suit 2 online (8–9 Dec 2026)

## What happened

| # | Problem or goal | Result |
|---|---|---|
| 1 | Suit 1 moved to a new phone hotspot; Show Mode said "not online" and "firmware out of date" | Fixed: suit 1 back online on the new hotspot with the current show |
| 2 | Suit 1 kept restarting every second (`TG1WDT_SYS_RESET`), so it never reached Wi-Fi | Cause: a **bad ground on the Belt strip**. Fixed by re-soldering it to another ground; Belt data moved to **GPIO 13** |
| 3 | Flash a costume without downloading a zip or opening the Arduino IDE | Done: **⚡ Flash Dancer N to USB board** in the firmware dialog |
| 4 | Suit 2's ESP32 | Flashed from LumaCue as **Dancer 2**; it joined the hotspot and shows online in Show Mode (bare board, no strips yet) |

## How the suit 1 fault was found

The symptom pointed at software first (the board restarted right after printing its banner), so it was ruled out step by step:

1. **Board package.** The Arduino IDE on this Mac has the old ESP32 core 2.0.17; the LumaCue build uses 3.3.12. A clean 3.3.12 build of a show that had worked before still crashed, so it wasn't the core.
2. **GPIO 12 strapping pin** (Shoe right). If GPIO 12 is high at power-on the ESP32 runs its flash at the wrong voltage. The boot line said `boot:0x13`, which means GPIO 12 was low, so it wasn't that either.
3. **Step-by-step debug build.** Prints with `Serial.flush()` after each setup step showed it hung inside the first `FastLED.show()`, with both LED drivers (RMT and I2S).
4. **Strip-by-strip test sketch.** Lit each segment alone, dim blue, and used RTC memory to skip a strip that crashed the board and carry on. Hat, Top left and Top right were fine; Belt (and Pants left, once Belt was skipped) crashed the board.
5. The Belt wire was re-soldered to a different ground, and the same test passed on all 8 strips.

**Lesson:** a loose or shared ground on a strip makes the data line noisy enough to hang the ESP32's LED driver, and it looks like a software crash. If a suit keeps restarting right after "LED output: …", run the strip test before suspecting the firmware.

## Flashing from LumaCue (new)

- **Show Studio → Costume firmware → ⚡ Flash Dancer N to USB board.** LumaCue builds the firmware for that dancer (show, LED counts, pins, Wi-Fi) and uploads it to the ESP32 on USB, then watches the board start and reports whether it joined the Wi-Fi.
- It uses `arduino-cli` on this computer (ESP32 core 3.3.12 and FastLED 3.10.10, the setup in the main README). If they are missing, the dialog says so and the download still works.
- Upload at 460800 baud, falling back to 115200. Each upload is checked (`Hash of data verified`).
- Safety:
  - only Show Studio on this computer can use it (same host and origin checks as the Wi-Fi link);
  - only the costume sketch files are accepted, and only to a USB port arduino-cli lists;
  - one flash at a time;
  - the sketch (which holds the Wi-Fi password) goes in a private temporary folder that is deleted afterwards;
  - `LUMACUE_FLASH=off` turns it off (set in the Docker image, which has no USB).
- Tested on suit 2's ESP32: build 1000 KB (78 % of flash), upload and check about 1 minute, joined the hotspot by itself.

## Still to do

- [ ] **Flash-once firmware:** one firmware for every suit, flashed once; the show, LED layout and pins are sent over Wi-Fi ("Send to suits") and saved on the suit. Needs an interpreter on the ESP32 for custom animation code (today it is compiled in as C).
- [ ] Wi-Fi name and password set over USB right after flashing (or from a phone), so changing hotspots never needs a new build.
- [ ] Flashing in the browser itself (Web Serial and esptool-js) for laptops without arduino-cli, once the firmware is the same for every suit.
- [ ] Suit 2: wire its strips, set its LED counts and pins (Costume setup → Dancer 2), flash, then both suits together.
- [ ] Full light test of suit 1 on battery; power limit set to the real battery or adapter (now 1 A).
- [ ] Offline all-in-one app for macOS, Windows and Linux: works with no internet, toolchain for flashing included (future idea).
