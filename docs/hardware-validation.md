# Hardware validation and benchmarks

Results from running LumaCue on real costume hardware. The main [README](../README.md) gives the overview; this page has the measurements, the test setup and what is still to be tested.

## Test setup

| Part | What was used |
|---|---|
| Costume | Full LED suit prototype: cap, blazer halves with sleeves, belt, joggers and shoes |
| LEDs | WS2812B strips, 8 segments, 696 LEDs, each segment on its own GPIO data pin |
| Controller | ESP32 DevKit (ESP32-D0WD-V3, 4 MB flash, CP2102 USB) |
| Firmware | `firmware/esp32/costume`, arduino-esp32 core 3.3.12, FastLED 3.10.10, I2S LED output |
| Show network | Phone hotspot (2.4 GHz); the laptop running LumaCue is the base station (no base board) |
| Laptop | MacBook Air (macOS), LumaCue from source (`npm run dev`) |
| Power | Mains 5 V adapter; current limit 1 A per costume in firmware |

## Results

| Test | Result |
|---|---|
| Build | Costume firmware with a 3.5-minute show, 178 cues and 28 custom animations: 1000 KB, 78 % of the app partition; 199 KB of RAM free at run time |
| Rendering | Every LED computed each 10 ms frame (100 fps): drawing 18 µs typical, 48 µs worst; sending 696 LEDs over I2S about 12 ms |
| LED check | All 8 segments light in turn at boot (colour per segment) on the right pins |
| Sync | ARM / START / BLACKOUT over Wi-Fi; costume clock held within ±5 ms of the show clock |
| Live preview | Show Studio drives the costume frame by frame (about 30 fps) while playing, pausing or scrubbing; colours match the digital twin |
| Full show with music | Complete song played on the suit from its own memory, in time with the music |
| Several costumes | Two ESP32 costumes online on the same hotspot at once as Dancer 1 and Dancer 2 |
| Wi-Fi signal | −46 to −57 dBm at rehearsal distance from the hotspot |
| One-click flash | Build and upload from LumaCue (460800 baud, 115200 fallback), upload verified, board joins the Wi-Fi: about 1 minute end to end |

## Problems found and fixed

| Symptom | Cause | Fix |
|---|---|---|
| Visible flicker on the strips | LED output disturbed by Wi-Fi activity (RMT), and FastLED dithering | I2S parallel output by default, dithering off |
| Board restarts about once a second right after "LED output: …" (`TG1WDT_SYS_RESET`), never reaches Wi-Fi | Bad ground on one strip: the noisy data line hangs the ESP32's LED driver | Re-soldered the ground; that data line moved to another pin. A per-strip test sketch found the faulty strip in minutes |
| "Network not found" on a new hotspot | Name typed with different spaces or capitals | The firmware now matches the visible network that differs only in spaces or capitals |

Design notes that came out of testing:

- **GPIO 12, 2 and 15 are boot strapping pins.** A strip that pulls GPIO 12 high at power-on stops the ESP32 booting. Costume setup marks these pins ⚠.
- **Ground every strip directly to the controller's ground.** A loose or shared ground looks like a software crash.
- Use a data USB cable (charge-only cables can't flash), and close the Arduino Serial Monitor before flashing.

## Not yet tested

- Battery runtime of a full suit, and the power limit for a given battery or adapter.
- A large ensemble (10 or more costumes) on one network, with a dedicated show router.
- The Arduino Nano + NRF24 bench kit (test plan T1–T12 in [`firmware/bench_sync_test`](../firmware/bench_sync_test/README.md)).
- Other ESP32 variants (S3, C3) and LED types other than WS2812B.

## Session reports

Day-by-day notes with logs and decisions:

- [5 Dec 2026: first ESP32 compile on macOS](../led-dance-research/session_report_2026-12-05_mac_setup.md)
- [6 Dec 2026: first flash and first wireless run](../led-dance-research/session_report_2026-12-06_first_flash_wifi.md)
- [8 Dec 2026: new hotspot, ground fault, flashing from the app](../led-dance-research/session_report_2026-12-08_flash_from_app.md)
