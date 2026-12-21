# Changelog

All notable changes to LumaCue. Versions follow [Semantic Versioning](https://semver.org/).

## [0.4.0] - 2026-12-21

### Changed
- **Faster costume animations (ESP32):** a steady 50 frames per second instead of aiming for 100; per-LED animations are split across both cores; sin, cos and wave come from a table and repeated `pow` results are reused; animations that light a whole segment one colour are worked out once per segment; the drawing code is compiled for speed. On a 3,000 LED suit the slowest frame took 31-36 ms to work out instead of 49-85 ms (sending that many LEDs still takes about 34 ms). Costumes need flashing again to get it.
- **Bigger suits:** up to 3,200 LEDs per ESP32 costume (was 1,500, which cut the strips short).
- **Current cap 15 A** (was 1 A, which dimmed big suits to a few percent). It is written into every ESP32 firmware and used by the app's power checks. **Only for suits whose 5 V supply and wiring are rated for 15 A:** for a smaller supply, lower `CURRENT_LIMIT_MA` in `lib/show/checklist.ts` before flashing.
- **LumaCue keeps its data in a local database** (SQLite, `~/.lumacue/lumacue.db`) instead of each browser's storage, so Safari, Chrome and the desktop app all open the same people, shows, costumes and hotspot. The test copy (`npm run dev:test`) has its own `lumacue-test.db`. A browser with data from before asks once whether to move it in; whatever is replaced is kept in the database's backups. Reached only by LumaCue on this computer (`/api/store`, see SECURITY.md).

### Added
- **Flash over Wi-Fi:** update a costume that is online in Show Mode without a cable (the first flash is by USB).
- **Suits running LED Dance Studio's firmware** show up in Show Mode as "Studio suit" and follow ARM, START and BLACKOUT with the others. They can't be flashed over Wi-Fi.
- **`npm run release`**: bumps the version, tags and pushes; GitHub then builds and **publishes** the Windows, macOS and Linux installers (they used to wait as a draft). The desktop app now always opens on `127.0.0.1:47321` (a free port if that one is taken).
- **⤓ Use its LED counts and pins** next to a picked firmware zip: copies the file's segment names, LED counts and GPIO pins into Costume setup (as that dancer's own values, or as the costume layout when the file has different segments).
- `firmware/esp32/segment_test` (each suit 1 segment in turn) and `firmware/esp32/strip_demo` (colours and animations on every suit pin, looping) for bench checks without the app.
- `firmware/esp32/SUIT-1-WIRING.md`: Suit 1 segments, LED counts, pins, power notes and what was tested on real hardware. `docs/VICTUS-SETUP-PROMPT.md`: a prompt for setting LumaCue up from scratch on a new Windows laptop. `docs/DANCER-1-SETUP-PROMPT.md`: a prompt that sets up Suit 1 (segments, pins, digital twin) on another laptop.

### Fixed
- The Suit 1 song show file (`shows/suit1-song/suit1-song-show.lumacue.json`) had the Belt on GPIO 14; it is wired to GPIO 13.
- **Line-wide animations go on the All costumes track.** Ready-made (or your own) animations that use the dancer number, such as split apart, merge into one and the stage ones, were added to the selected dancer's track, so only that dancer lit their part of it. Ones that look the same on every costume still go on the selected track.
- **Shortcuts no longer reach the show behind a dialog:** Delete, ⌘Z and Space did their timeline action (delete the selected clip, undo) while a dialog was open on top.
- **Costume firmware dialog:** its top (dancer and board pickers) could be pushed off-screen on smaller windows and couldn't be scrolled to; it now scrolls and Escape closes it. Escape also closes Sections, Auto cues and the bench test log. Renamed from "Export to bench costume firmware".
- **3D stage framing:** the whole line fits on narrow stages (Show Mode showed 3 of 7 dancers), the single-dancer view no longer cuts off the hat, and the fog no longer hides dancers when zoomed out.
- **Small windows (1100 × 700, the desktop app's minimum):** the stage toolbar stays on one line, the costume view's power line and captions no longer sit under the toolbar or on each other, and Show Mode's base-station buttons wrap instead of covering the title.
- The "This show's animations" heading in the Animations dialog sits above the list again, and saving a show file or a cue sheet is noted in the System log.

## [0.3.0] - 2026-12-09

### Added
- **⚡ Flash Dancer N to USB board** in the Costume firmware dialog: LumaCue builds the dancer's ESP32 firmware and uploads it over USB with `arduino-cli`, shows the progress, and checks the board joined the Wi-Fi. No zip and no Arduino IDE needed. `/api/flash` is local-only, accepts only the costume sketch and listed USB ports, runs one flash at a time, deletes the sketch (with the Wi-Fi password) afterwards, and is off in Docker (`LUMACUE_FLASH=off`).
- **＋ Add dancer** (Show Studio toolbar and a Show Mode card): set up the new suit's LED counts and GPIO pins, copied from Dancer 1 or another dancer, then flash its ESP32 in the same dialog.
- **⧉ Duplicate** a dancer wired to the same pins, and **✕ remove** a dancer (timeline header, Show Mode card, Costume setup); later dancers move up one.
- **Suit 1 (from the sketch)** costume template, **upload your own design** (front/back picture shown on the digital twin and behind the LED line editor), and import/export of costume design files.
- **People and Sign out:** each person on the laptop has their own access code and their own show, cues, costume setup and design pictures. Sign out (top bar) saves and locks the screen; the old single access code becomes the person "Admin" with the existing work.
- **Admin and 👥 People area:** the first person is the admin and can add people, rename them, set new codes, make or remove admins and remove people. **Forgot access code?** prints a one-time reset code in the terminal running LumaCue; the work is kept.
- **✏️ Sketch → Twin builder** (digital twin toolbar): draw each LED strip on a front/back dummy, or drag ready-made strip pieces (straight, curve, ring, L, U, V, zigzag) onto it and move, resize, rotate, mirror or copy them to the other side. The **🤖 AI** tab reads uploaded costume sketches with Claude and chats to build the twin, using the AI key from **👤 My profile** (click your name, top right) or `ant auth login`. Paste a key from Anthropic, OpenAI, Google Gemini, OpenRouter, Groq or xAI: LumaCue recognises the service by the key, checks it for free, lists its models that can read pictures and sends each request to that service. Without a key, the AI tab shows a banner pointing to the profile.
- LumaCue's own confirm dialog in place of the browser's pop-ups.
- **📶 Show hotspot**, one for the whole show, at the top of Costume setup (also in the firmware dialog and Add dancer): the phone hotspot or router every costume and this computer join. Its name and password go into every ESP32 firmware and are saved in the signed-in person's profile on this computer, so they don't have to be typed again. Download and flash wait until it's filled in (or **No password** is ticked). Each dancer shows whether their last firmware joins it (✓ ready, or ⚠ flash again: other hotspot / no hotspot) and **● online** once connected. Wi-Fi is the default; ESP-NOW with a base station is under **Advanced**. Show Mode says which hotspot to put the computer on, and hints when no costume comes online. A downloaded firmware picked with 📂 says which hotspot it joins and warns if it isn't the show hotspot.
- **📚 Animations library** (71 ready-made): always shown in Show Studio's side panel under READY-MADE (one click adds it at the playhead or changes the selected clip) and in the Animations dialog, which previews each one on every dancer of the line at once. New: 21 **⚡ cyberpunk and split** animations across the dancers (split apart, merge into one, split & merge, divide & multiply, glitch, scanline, data rain, neon circuit, laser sweep, hologram, chromatic split, zipper, binary count, neon grid, shatter, power up, VHS tear, light cycles, heartbeat line, strobe chain, ripple from random) and 8 more for one costume (comet, sparkle, plasma, police lights, equalizer, aurora, rise up, fall down). **🔥 Energetic** (11: beat drop, bass thump, fireworks, hyper chase, confetti, shockwave, double-time strobe, jump, rave rainbow, build-up, pogo line) and **🌙 Calm** (11: ocean, candlelight, slow breathe, moonlight, starfield, sunrise, lava lamp, gentle pass, pastel drift, fireflies, tide). All 71 build into one ESP32 firmware (78 % of flash); a show holds up to 64.
- **📂 Choose firmware .zip…** in the flash area: flash a costume firmware downloaded earlier, exactly as it was made (its dancer, segments and pins are shown first).
- Live preview on the suit from Show Studio; ARM blinks the whole costume.
- Stage animations for several suits (`dancer`, `dancers` inputs) and a two-suit demo show.
- Hand-made song show for suit 1 and its real LED layout in the twin.

### Changed
- **New logo, "Precision grid":** a 4 × 4 grid of LED squares, six lit as an L, with a pink cue square. On the login screen the L squares slide in one by one and the cue snaps on; the desktop splash loops the same build while LumaCue starts. New app icons and favicon (`desktop/make_icons.py`).

### Security
- `npm start` listens on 127.0.0.1 only (a device on the show network could otherwise fake the headers the local API routes check). Every page now refuses to be framed by other sites (`X-Frame-Options`, `frame-ancestors`), and build-tool dependencies were updated (`npm audit fix`). See SECURITY.md.
- A crash screen (Try again / Reload) instead of a blank page.

### Fixed
- Flicker on the strips: I2S LED output by default, dithering off.

### Hardware notes
- Suit 1's restart loop (`TG1WDT_SYS_RESET` right after start-up) was a bad ground on the Belt strip, not firmware; Belt now on GPIO 13. See `led-dance-research/session_report_2026-12-08_flash_from_app.md`.

## [0.2.0] - 2026-11-23 (desktop app)

### Added
- **Desktop app** for Windows (`.exe`), Linux (`.deb`, AppImage) and macOS (`.dmg`, Intel and Apple Silicon), built with Electron. It has its own window, an animated splash screen, a native USB-port picker for the base station, and bundled costume firmware.
- New **LumaCue logo** (an "L" made of LED dots with a light-sweep arc) and an animated login screen.
- **Docker image** for the web version (`lumacue/Dockerfile`).
- GitHub Actions: `Desktop release` builds and tests all installers on version tags, and `Docker image` builds and smoke-tests the container.

### Security
- The fixed login code is replaced by a **user-chosen access code**, stored as a salted PBKDF2-SHA256 hash, with an attempt lockout.
- Desktop hardening: sandbox, context isolation, no Node.js in pages, navigation and popup locks, a minimal permission set, and the local server on 127.0.0.1 only with DNS-rebinding protection.
- Raspberry Pi hardware server: `WS_TOKEN` access token, `WS_ALLOWED_ORIGINS`, and a 16 KB message limit.
- Dependency updates: Next.js 16.4.6 (critical DoS advisory), Electron 42.11.18, vitest 5, ws 8.23, plus patched PostCSS, sharp, nanoid, source-map-js and brace-expansion.
- `SECURITY.md` with the threat model and private vulnerability reporting.

## [0.1.0] - 2026-11-23 (first public release, alpha)

The first open-source release of LumaCue.

### Show Studio
- Music timeline with waveform, beat grid and energy sections; **✨ Auto cues** drafts a show from the music (calm / balanced / energetic).
- Clips on an *All costumes* track and on each dancer's track: undo, duplicate, and **Spread across dancers** for staggered hand-sweep looks.
- Costume setup with templates (Bench test, Hand bands + jacket, Full suit), body zones, LED counts and brightness cap.
- **Sections:** parts of the show where some zones stay dark.
- Canvas effects (rise, sweep, ripple), drawn LED lines and a **3D digital twin** of every dancer.
- Rehearsal video playback in step with the show; YouTube as a music source through the official IFrame player.
- `.lumacue.json` save and open, with repair of damaged files.

### Firmware
- **Bench prototype** (Arduino Nano + NRF24L01+): base station and test costume, 5 mm bi-colour or WS2812B output, bench test plan T1–T12.
- **ESP32 + ESP-NOW** base and costume: dual-core (radio on core 0, rendering at 100 fps on core 1), 1 A current limit. Written, not yet compiled on hardware.
- Firmware generator: one dancer or all dancers as a zip, with preflight (cue budget, fidelity, power and battery runtime) and a printable cue sheet.
- GitHub Actions **Firmware build** compiles any show dropped into `firmware/shows/`; flash ESP32 boards from the browser.

### Show Mode
- CONNECT USB (Web Serial) or **SIMULATE** with a virtual base station and costumes.
- ARM, START, RESTART (1 s hold), instant BLACKOUT, start from any section.
- **Music sync** re-anchors the show clock every 2 s, with a speaker-delay setting for the venue's sound system.
- Pre-show checklist and bench-test logger, including clock-drift measurement in ppm.

### Quality
- 170+ Vitest tests, including a TypeScript port of the costume firmware checked against the `.ino` sketches and a virtual bench simulating drift, packet loss and late joins.

### Known limitations
- **Not yet run on real hardware.** The bench sketches compile, but bench tests T1–T12 are still to be done.
- The ESP32 firmware has not been compiled on a device yet (the CI build is ready).
- The radio link between base station and costumes is not authenticated.
- The login screen uses a fixed access code checked in the browser. It is replaced by a hashed, user-chosen code in the upcoming desktop release.

[0.1.0]: https://github.com/aswinsamuel-codes/LumaCue/releases/tag/v0.1.0
[0.2.0]: https://github.com/aswinsamuel-codes/LumaCue/releases/tag/v0.2.0
[0.3.0]: https://github.com/aswinsamuel-codes/LumaCue/releases/tag/v0.3.0
