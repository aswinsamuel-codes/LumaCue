# Two suits · song show (Stage animations, 7 Dec 2026)

The suit 1 song show made for **2 dancers**, with light passing from one body to the other.
Open `two-suits-song-show.lumacue.json` in Show Studio, then load the song with **Load music**.

- Same main show as `../suit1-song`, with **Stage animations** in the drops, grooves, breakdown, riser and climax:
  echo kick (kicks travel from suit to suit), domino, ping-pong, call and response, pass the light, burst from
  centre, mirror pairs, team split, meet in the middle, spotlight soloist, snake through bodies (up suit 1, down
  suit 2), rainbow across both, stadium wave, lightning strikes.
- Dancer 1's accents (drop hits, shoe kicks, hat snares) are copied to Dancer 2.
- Both suits use suit 1's costume setup. When suit 2 is built, set its own LED counts and pins in Costume setup
  (Dancer 2) if they differ.
- **Stage order:** Dancer 1 stands on the audience's left, Dancer 2 to its right. Stage animations place each LED on
  the line of dancers as `X = (dancer + x / 255) / dancers`.
- **Rebuild:** `build-two-suits.gen.test.ts` (see the comment at its top).

## Adding suit 2 (checklist)

1. Show Studio: set **Dancers** to 2. Open this show, or your own.
2. Costume setup → **Dancer 2**: enter suit 2's LED count and GPIO pin for each segment if they differ from suit 1.
   Gloves: the Gloves section (all dancers) asks for their LED count and pins.
3. Costume firmware → **Dancer 2** (with the hotspot or router name and password) → plug suit 2's ESP32 in by USB → **⚡ Flash Dancer 2 to USB board**
   (or download the zip and upload it with the Arduino IDE). Done for suit 2's bare board on 8 Dec 2026: it joined the hotspot as Dancer 2.
   Each suit knows its dancer number and the dancer count, so the Stage animations know where it stands.
4. Show Mode → **Connect Wi-Fi**: both suits appear. ARM blinks both; START runs both on one clock.
5. Show Studio → **📡 Suit: LIVE** drives both suits live while you edit.
