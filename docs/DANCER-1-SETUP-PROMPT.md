# Prompt: set up Dancer 1 (Suit 1) in LumaCue on another laptop

Use this **after** LumaCue is installed and you have created your admin on that laptop (see [VICTUS-SETUP-PROMPT.md](VICTUS-SETUP-PROMPT.md)). Open Claude Code in the LumaCue clone on that laptop and paste everything inside the box below.

It gives that laptop exactly the suit set up on the Mac: the 8 segments, their LED counts, their GPIO pins, and the traced LED lines that draw the digital twin. Nothing is picked by hand. The suit is already built into LumaCue as a template, so the agent only applies it and checks it.

---

```text
Set up Dancer 1's costume (Suit 1) in LumaCue on this laptop, exactly as it is on the Mac, so I don't have to pick pins or draw the digital twin by hand. Keep a task list, and tell me what you're doing as you go.

What Suit 1 is (the source of truth is firmware/esp32/SUIT-1-WIRING.md in this repo; read it first):

| # | Segment (as named in LumaCue) | LEDs | ESP32 pin |
|---|---|---:|---|
| 1 | Hat | 63 | GPIO 16 |
| 2 | Body left | 148 | GPIO 18 |
| 3 | Body right | 146 | GPIO 17 |
| 4 | Belt | 58 | GPIO 13 |
| 5 | Leg left | 106 | GPIO 19 |
| 6 | Leg right | 105 | GPIO 23 |
| 7 | Shoe left | 34 | GPIO 27 |
| 8 | Shoe right | 36 | GPIO 12 |
| 9, 10 | Glove left / right | 12 each (placeholders) | no pin yet (GPIO 4 and 5 are free for them) |

Total 696 wired LEDs. WS2812B strips, GRB. The traced LED lines for the digital twin come with the template (lumacue/lib/show/suit1-template.ts): never redraw them.

How to work
- LumaCue keeps its data in %USERPROFILE%\.lumacue\lumacue.db (on a Mac, ~/.lumacue/lumacue.db). The desktop app and the browser version at http://localhost:3000 share that file, so a change made in one shows up in the other.
- Do the clicks in your browser on the browser version: in lumacue\, run npm run dev (only if it isn't running already), then open http://localhost:3000. Ask me to close the LumaCue desktop app first, so the two don't save over each other.
- I sign in myself. Never type my access code, the Wi-Fi password, or an API key, and never print them.
- Don't change anything except the costume setup (and, if I choose option B, the show).

Steps
1. Ask me which I want:
   A) Just the suit: apply the Suit 1 template and keep whatever show I have.
   B) The suit and the hand-made Suit 1 song show from the Mac: open shows/suit1-song/suit1-song-show.lumacue.json (it carries its own costume: the same 8 segments and pins, without the glove placeholders). Warn me first that this replaces the show that's open now (save it first with Save file if I want to keep it).
2. A: Show Studio → ⚙ Costume setup → ALL DANCERS → under TEMPLATE click "Suit 1 (from the sketch) · 10 segments". Confirm if it asks. (ALL DANCERS sets it for every dancer; that's what I want, since suits 2 to 5 are wired the same way.)
   B: Show Studio → Open → pick shows/suit1-song/suit1-song-show.lumacue.json from this clone. If the file picker is mine to use, ask me to pick it.
3. Check, and show me as a table: open ⚙ Costume setup → DANCER 1 and read each segment's name, LED count and ESP32 data pin (fields labelled "Dancer 1 <segment> LED count" and "Dancer 1 <segment> ESP32 data pin"). Every row must match the table above (with option B, the names can be "Top left", "Pants left" and so on, and there are no gloves; counts and pins must still match). If DANCER 1 shows a "•", it has its own values that differ from the shared ones: tell me which and ask before resetting them.
4. Check the digital twin: close the setup and look at the stage. Dancer 1 should show the suit's LED lines (cap, both body halves with the sleeves, belt, both legs, both shoes), not the plain default figure. Take a screenshot and show me.
5. Close the browser tab and stop npm run dev if you started it. Tell me to open the LumaCue desktop app and check that Costume setup shows the same values there.
6. Optional, only if I ask: flash Dancer 1's ESP32 from LumaCue (Show Studio → Costume firmware → Dancer 1, LINK: Wi-Fi router). I type the hotspot name and password myself. Before flashing, run arduino-cli board list and tell me which COM port you'll use.

When done, give me a short report: which option, the Dancer 1 table as read from the app, whether it matched, the twin screenshot, and anything I still need to do.
```

---

## If something doesn't match

- **The pins are wrong for one dancer only:** that dancer has its own values (its tab shows a •). In ⚙ Costume setup → DANCER n, click **reset** to go back to the shared values.
- **The gloves get built:** set their LED counts and pins (GPIO 4 and 5 are free) under ALL DANCERS, and update `firmware/esp32/SUIT-1-WIRING.md`.
- **A suit is wired differently** (another pin or LED count): set it under that dancer's own tab (DANCER 2, DANCER 3 …), not under ALL DANCERS.
- **The costume photo behind the twin** (an uploaded sketch picture) isn't in the template; it stays on the Mac. The twin works without it. To add one, use Show Studio → ✏️ Sketch → Twin.
