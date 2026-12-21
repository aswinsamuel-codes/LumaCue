# Suit 1 wiring and bench-tested firmware

The record of what was built and tested on real hardware (December 2026). Use it to wire suits 2 to 5 the same way and to set up LumaCue on another laptop.

## Suit 1 segments (Dancer 1)

WS2812B strips, colour order **GRB**, 5 V. Each segment has its own data pin on the ESP32 (ESP32-D0WD-V3 dev board, CP2102 USB chip).

| # | Segment | LEDs | ESP32 pin |
|---|---|---:|---|
| 1 | Hat | 63 | GPIO 16 |
| 2 | Body/Top left | 148 | GPIO 18 |
| 3 | Body/Top right | 146 | GPIO 17 |
| 4 | Belt | 58 | GPIO 13 |
| 5 | Leg/Pants left | 106 | GPIO 19 |
| 6 | Leg/Pants right | 105 | GPIO 23 |
| 7 | Shoe left | 34 | GPIO 27 |
| 8 | Shoe right | 36 | GPIO 12 |
| | **Total wired** | **696** | |
| 9, 10 | Gloves left / right | not built yet (12 LEDs each as a placeholder) | none yet: GPIO 4 and GPIO 5 are free for them |

**GPIO 12** is a boot-strapping pin. It works with the strip on it (tested), but if a board ever refuses to boot or flash with the shoe connected, unplug that shoe while flashing.

**In LumaCue:** Show Studio → Costume setup → apply the template **"Suit 1 (from the sketch) · 10 segments"**. That gives exactly these names, LED counts and pins. Choose **ALL DANCERS** first to set it for every suit, or one dancer to set only that one. A firmware zip made for this suit can also be read back with **⤓ Use its LED counts and pins** in the flash panel.

## Power

- The costume firmware caps the strips at **1 A** (`setMaxPowerInVoltsAndMilliamps(5, 1000)`), so a USB power bank can drive a whole suit and the lights dim instead of browning out.
- Full white on all 696 LEDs would draw about 40 A. The current show peaks around **10 A per costume** uncapped, so the 1 A cap is doing real work. Plan power packs and wiring before raising it.
- Feed 5 V into long segments (Body/Top, Legs) at both ends if the far end looks yellow or dim.

## What was tested

| Date | Test | Result |
|---|---|---|
| 6 Dec 2026 | Costume firmware on a bare ESP32 | Boots, LED check runs, USB-started show plays (custom animations included) |
| Dec 2026 | `segment_test` on Suit 1 | All 8 segments light, in the right order and on the right pins |
| 11 Dec 2026 | Dancer 1 show firmware (`lumacue_Song_show_hand-made__esp32_dancer1-2.zip`, Wi-Fi router link) | Flash verified; boot shows 8 segments with Belt on GPIO 13; LED check runs; joins the show Wi-Fi (signal about −55 dBm); holds the show (209 s, 179 cues); no restarts |
| 11–12 Dec 2026 | `strip_demo` on a spare ESP32 | Loops 17 effects with no restarts |

**Dancer 1's board currently has the show firmware** for "Song show (hand-made)". Reflash it from LumaCue (Show Studio → Costume firmware) whenever the show or the Wi-Fi changes.

## Bench sketches (no app needed)

Both are in this folder and flash with the commands below.

| Sketch | What it does | Use it for |
|---|---|---|
| `segment_test/` | Each Suit 1 segment in turn: a red, then green, then blue dot runs first LED to last; then all white, then a rainbow. Serial 115200: type `1`–`8` to hold one segment, `0` to go back to the automatic test. | Checking a finished suit: every segment, its pin, and its LED count |
| `strip_demo/` | The same picture on GPIO 16, 18, 17, 13, 19, 23, 27, 12, 4 and 5 (up to 150 LEDs each), looping 17 effects of 6 s each: solid red, green, blue, white, yellow, purple, cyan, pink; rainbow; colour wipe; theatre chase; comet; breathing blue; sparkle; fire; police; colour cycle. | Checking a loose strip or a new board before it goes into a suit |

Reading the strip in `strip_demo`:
- Dark: check the data wire is on one of those pins, plus 5 V and ground, and that data goes into the **DIN** end (the arrows point away from it).
- Red shows as green: a different strip type; change `GRB` in the sketch.
- Only part lights: the first dark LED, or the joint before it, is bad.

## Toolchain that worked

| | |
|---|---|
| ESP32 boards package | `esp32:esp32` **3.3.12** |
| FastLED | **3.10.10** |
| Board | `esp32:esp32:esp32` (ESP32 Dev Module) |
| Upload speed | **115200** (`esp32:esp32:esp32:UploadSpeed=115200`). Faster speeds dropped through the USB hub. If an upload drops ("No more data to read"), just run it again. |
| USB driver | CP210x (Silicon Labs). macOS has it built in (`/dev/cu.usbserial-0001`); Windows needs the CP210x driver and shows the board as a `COM` port. |

```bash
# compile and flash a bench sketch (from firmware/esp32/)
arduino-cli compile -b esp32:esp32:esp32 --output-dir build/strip_demo strip_demo
arduino-cli upload -b esp32:esp32:esp32:UploadSpeed=115200 -p <port> --input-dir build/strip_demo strip_demo
```

Add `--config-file ~/.lumacue-arduino/arduino-cli.yaml` when arduino-cli is set up in its own folder (LumaCue's flasher uses that file automatically when it exists).
