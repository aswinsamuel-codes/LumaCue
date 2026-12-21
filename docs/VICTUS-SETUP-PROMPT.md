# Master prompt: set up LumaCue on a new laptop (HP Victus, Windows 11)

Open Claude Code on the new laptop, in an empty folder such as `C:\LumaCue-work`, and paste everything inside the box below.

The new laptop starts **blank**: no people, no shows, no costumes. You create your own admin on the first start. The Mac keeps its own data (Aswin Samuel, Dancer 1's suit).

---

```text
Set up LumaCue on this Windows laptop from scratch, so I can run the show software as a DESKTOP APP (not in a browser) and flash the costume ESP32s from it. Work step by step, tell me what each step does, and stop to let me do anything that needs my password, an installer's admin prompt, or a decision. Keep a task list.

About the project
- Repo: https://github.com/aswinsamuel-codes/LumaCue (public, no sign-in needed). The app is in the lumacue/ folder: Next.js 16 inside an Electron desktop app. Each version's Windows installer (LumaCue-Setup-<version>-win-x64.exe) is published on the repo's GitHub Releases page. ESP32 costume firmware is in firmware/esp32/.
- Data: the desktop app saves people, shows, costumes and the show hotspot in ONE SQLite file per computer: %USERPROFILE%\.lumacue\lumacue.db. The test copy (npm run dev:test, port 3100) uses lumacue-test.db next to it. This laptop must start with NO database, so the first screen asks me to create the admin. Do not copy any data from another computer.
- Read firmware/esp32/SUIT-1-WIRING.md first: it has the suit's segments, LED counts, ESP32 pins, the toolchain versions that worked, and the two bench sketches.

Steps
1. Check what is installed: Windows version, git, node and npm, and whether Smart App Control is on (Windows Security → App & browser control → Smart App Control). On an earlier Windows laptop, Smart App Control blocked the ESP32 compiler's unsigned programs, so flashing failed. If it is On, tell me and STOP. Turning it off can't be undone without reinstalling Windows, so it's my decision; don't change it yourself.
2. Install what is missing with winget (I'll approve the prompts): Git (Git.Git) and the current Node.js LTS (OpenJS.NodeJS.LTS; LumaCue needs Node 22.5 or newer for its built-in SQLite). Open a new terminal afterwards so PATH is fresh.
3. Clone it into this folder: git clone https://github.com/aswinsamuel-codes/LumaCue.git Check that lumacue\lib\server\store-db.ts exists (that's the local-database version). If it doesn't, the latest code isn't on GitHub yet: tell me and stop.
4. In lumacue\: npm ci, then npm run check (type check, lint and about 320 tests). Report the totals. Fix nothing in the app without asking me; tell me what failed. (The clone is for the bench sketches and checks; the show itself runs from the installed desktop app.)
5. Install the desktop app: download the latest LumaCue-Setup-<version>-win-x64.exe from https://github.com/aswinsamuel-codes/LumaCue/releases/latest into my Downloads folder (find its URL with: curl -s https://api.github.com/repos/aswinsamuel-codes/LumaCue/releases/latest, the asset ending in win-x64.exe; then curl -L -o). Check its SHA-256 against SHA256SUMS.txt in the same release. Tell me to run the installer myself. It isn't code-signed yet, so Windows SmartScreen says "unknown publisher": that's my call to click More info → Run anyway. Then I open LumaCue from the Start menu or the desktop shortcut. It must show the splash, then "First start: you become the admin". I type my own name and access code: never type an access code, Wi-Fi password or API key for me, and never print one.
6. ESP32 toolchain, kept in its own folder:
   - Install arduino-cli (winget: ArduinoSA.CLI).
   - Make %USERPROFILE%\.lumacue-arduino\arduino-cli.yaml with directories data, downloads and user inside that folder, and board_manager additional_urls = https://espressif.github.io/arduino-esp32/package_esp32_index.json. LumaCue's flasher uses this file automatically.
   - With --config-file pointing at it: core update-index, core install esp32:esp32@3.3.12, lib install FastLED@3.10.10.
   - The ESP32 boards use a CP2102 USB chip. If no COM port appears when I plug one in, tell me to install the Silicon Labs "CP210x Universal Windows Driver" from silabs.com myself. Don't download drivers for me.
7. Bench test with a board plugged in: find its COM port (arduino-cli board list), compile and upload firmware\esp32\strip_demo with board esp32:esp32:esp32:UploadSpeed=115200. If the upload drops ("No more data to read"), retry once. Read its serial output at 115200 for about 20 seconds and confirm the effect names (" 1/17 solid red" ...) cycle with no restarts. Then tell me what I should see on a strip.
8. In the desktop app, check flashing works from LumaCue (it finds arduino-cli and the .lumacue-arduino settings by itself; restart LumaCue if it was open while you installed them): Show Studio → Costume firmware should say arduino-cli and the ESP32 core are found. Don't flash a dancer unless I ask.
9. Windows Firewall: the first time Show Mode → CONNECT WI-FI runs, Windows asks to allow LumaCue on private networks. Tell me to click Allow, or the costumes' hellos (UDP 4211) never arrive.
10. Optional, only if I ask: build an installer from this clone with npm run desktop:dist (output in lumacue\dist-desktop\). Normally the installers come from GitHub Releases instead.

Rules
- If you need to test the app in a browser, use the test copy (npm run dev:test, http://127.0.0.1:3100, its own lumacue-test.db), never my real data, unless I ask.
- Commit or push only when I ask. Never commit a .env, the .lumacue folder, a .db file, or downloaded firmware zips (they contain the Wi-Fi password).
- The costume firmware zips I download from LumaCue contain the hotspot password. Don't print their contents. If you must unzip one, do it in a private temp folder and delete it afterwards.
- Run anything that takes over 2 minutes in the background.

When done, give me a short report: versions installed, test totals, whether the first-start screen appeared, the COM port and strip_demo result, and anything I still need to do myself.
```

---

## After setup: suits on this laptop

1. Create your admin on the first start.
2. Show Studio → Costume setup → **ALL DANCERS** → apply **"Suit 1 (from the sketch) · 10 segments"** (the segments and pins in `firmware/esp32/SUIT-1-WIRING.md`). Or let an agent do it and check it for you: [DANCER-1-SETUP-PROMPT.md](DANCER-1-SETUP-PROMPT.md).
3. Show Mode → set the show hotspot name and password (typed by you, kept only in this laptop's database).
4. Costume firmware → flash each dancer's ESP32 from the app.

## Updating LumaCue later

Changes are made in the code (on the Mac, with Claude), merged into `main` on GitHub, and released:

1. On the Mac, in `lumacue/`: `npm run release` (bumps the version, e.g. 0.3.1 → 0.3.2, tags it and pushes it).
2. GitHub builds the installers and publishes the release (about 15 minutes): https://github.com/aswinsamuel-codes/LumaCue/releases
3. On each Victus: close LumaCue, download the new `LumaCue-Setup-…-win-x64.exe` from https://github.com/aswinsamuel-codes/LumaCue/releases/latest, and run it. It installs over the old version.

Your people, shows and costumes are **kept**: they live in `%USERPROFILE%\.lumacue\lumacue.db`, which installing or uninstalling never touches. The version you're running is in LumaCue's **Help** menu.
