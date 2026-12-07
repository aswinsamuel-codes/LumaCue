# Session report — 6 Dec 2026 · First flash of suit 1, custom animations, first wireless run

**Machine:** MacBook Air (macOS), ESP32-D0WD-V3 (4 MB) on a USB hub at `/dev/cu.usbserial-0001`
**Branch:** `esp32-costume-segments` (PR #1)
**Goal:** flash the real costume ESP32, add user-written animations, and run suit 1 wirelessly from the app.

## Hardware: suit 1

The board's original firmware was backed up first (full 4 MB flash image, kept outside the repo).
Uploads through the hub need `UploadSpeed=115200` and sometimes a retry.

| Segment | LEDs | GPIO |
|---|---|---|
| Hat | 63 | 16 |
| Top left (shirt + sleeve) | 148 | 18 |
| Top right (shirt + sleeve) | 146 | 17 |
| Belt | 58 | 14 |
| Pants left | 106 | 19 |
| Pants right | 105 | 23 |
| Shoe left | 34 | 27 |
| Shoe right | 36 | 12 |

8 strips, 696 LEDs, one RMT channel each. The owner confirmed every segment lights fully in the LED check.
Gloves come later (Costume setup now has a Gloves section; free pins e.g. GPIO 4 and 5).

## Done this session

| Step | Result |
|---|---|
| Custom animations | Name an animation, write its code (Arduino-style subset), add it to the timeline. Same code runs in the preview and, translated to C, on the ESP32 |
| FastLED crash | FastLED 3.10.8 leaked memory with more than 8 strips and aborted after ~36 s. Fixed by 3.10.10 (CI and setup updated; the sketch refuses 3.10.8–3.10.9) |
| ESP32 effects | Fade, wipe, rainbow, pulse, strobe and twinkle now run LED by LED on the ESP32 (built-in animations), matching the preview: a 3.5 min show went from 3,471 cues / 65 % match to 292 cues / 100 % |
| USB bench commands | `start`, `stop`, `status`, `test` (LED check), `scan` (Wi-Fi networks) |
| Access code | "Change access code" on the login screen; the code is saved per browser |
| Wi-Fi on a phone hotspot | Costume joins a network whose name differs only by spaces/capitals (hotspot names often end in a space); LumaCue sends `PKT_DISCOVER` to every address until costumes are online (hotspots drop broadcasts) |
| **First wireless run** | Suit 1 online in Show Mode; ARM / START / BLACKOUT over Wi-Fi; 137 beacons, clock error −5 to +2 ms (median −1 ms); heap steady ~204 KB |
| Tests | 213 passed, 4 skipped |

## Open points

- Full light test on battery with the music (batteries were flat; the wireless run was on USB power).
- Sending 696 LEDs takes ~12.8 ms, over the 10 ms frame: about 80 fps instead of 100. Timing is unaffected.
- The show's preview peaks at ~10.4 A at full brightness; the firmware caps each costume at 1 A. Pick the brightness cap after the light test.
- The automatic `PKT_DISCOVER` was verified in tests; on hardware the costume was brought online with one manual DISCOVER packet because the running dev server still had the old code. Confirm after the next app restart.

## 7 Dec 2026 follow-up (adapter power, flicker)

- LEDs now on a mains adapter; ESP32 on USB (or its own adapter, with grounds joined).
- App server restarted: the costume came online by itself via `PKT_DISCOVER` (~9 s), confirming the hotspot fix.
- Full show over Wi-Fi: 768 beacons, clock error −3 to +5 ms (median −1 ms), no link loss, heap steady.
- Flicker: steady blue on every LED was solid, so the wiring carries data. The show's "beat" flicker came from
  FastLED dithering on the opening fade: dithering turned off. LED output switched to I2S (Wi-Fi-proof). The owner
  reports smoother lights; remaining glitches follow loose resistor joints (1 kΩ, being reworked).
