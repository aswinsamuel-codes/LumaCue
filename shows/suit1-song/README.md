# Suit 1 · song show (hand-made, 7 Dec 2026)

`suit1-song-show.lumacue.json` is a full show for suit 1, with its costume setup. Open it in Show Studio (**Open**),
then load the song with **Load music** (the song itself is not in the repo).

- **Costume:** the 8 real segments (LED counts and GPIO pins), each traced from the owner's sketches as drawn LED lines:
  cap brim, crown stripes and back band; blazer lapels, front edges, hem, side panels, sleeves and cuffs; the two
  rows of the belt; the outer and inner seams of the joggers; a ring around each shoe sole.
- **Show:** 178 cues and 28 custom animations, timed to the song's real beats (about 133 BPM; the tempo drifts
  slightly, so beat-synced animations take one bar per clip, `B = dur / 4`). Sections follow the song: intro,
  build, drop 1, breakdowns, grooves, risers, big drop, climax at 2:44, final drop at 3:12, three end hits, fade.
- **Rebuild:** `beats.py` (beat times), `analyse_song.py` (energy per second, sections), `song-anims.ts` (the
  animations), `build-show.gen.test.ts` (the timeline; see the comment at its top).
