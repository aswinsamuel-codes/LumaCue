/**
 * Animations for several costumes at once: light that passes from one dancer
 * to the next, waves across the line, call and response, a soloist spotlight…
 *
 * They read `dancer` (0 = Dancer 1) and `dancers`, and place each LED on the
 * stage with X = (dancer + x / 255) / dancers: 0 at the audience's left end of
 * the line, 1 at the right end. That assumes the dancers stand in number order,
 * Dancer 1 on the audience's left, evenly spaced. With one dancer they still
 * work (the "stage" is that one body).
 *
 * Beat-synced ones expect their clip to be one bar (4 beats) long: B = dur / 4.
 */
export const STAGE_EXAMPLES: { name: string; code: string }[] = [
  {
    name: 'Stage: pass the light',
    code: `// A ball of colour 1 travels across all the dancers, left to right, once per clip.
float X = (dancer + x / 255) / dancers;   // place on stage: 0 left .. 1 right
float pos = t / dur * 1.2 - 0.1;
float d = abs(X - pos) * dancers;          // distance in bodies
float k = clamp(1 - d * 2.2, 0, 1);
k = k * k;
r = r2 * 0.06 + r1 * k;
g = g2 * 0.06 + g1 * k;
b = b2 * 0.06 + b1 * k;
`,
  },
  {
    name: 'Stage: ping-pong',
    code: `// Bar clip: the ball bounces from one end of the line to the other and back, every bar.
float X = (dancer + x / 255) / dancers;
float B = dur / 4;
float pos = abs(fmod(t / (B * 4), 1) * 2 - 1);
float k = clamp(1 - abs(X - pos) * dancers * 2.5, 0, 1);
r = r2 * 0.06 + r1 * k * k;
g = g2 * 0.06 + g1 * k * k;
b = b2 * 0.06 + b1 * k * k;
`,
  },
  {
    name: 'Stage: domino',
    code: `// Bar clip: each beat lights the next dancer in line, like falling dominoes.
float B = dur / 4;
float beat = floor(t / B);
float p = fmod(t, B) / B;
float k = 0.06;
if (fmod(beat, dancers) == dancer) k = pow(1 - p, 1.5);
r = r1 * k; g = g1 * k; b = b1 * k;
`,
  },
  {
    name: 'Stage: call and response',
    code: `// Bar clip: dancers 1, 3, 5… flash colour 1 on beats 1 and 3; dancers 2, 4… answer in colour 2 on beats 2 and 4.
float B = dur / 4;
float beat = floor(t / B);
float p = fmod(t, B) / B;
float k = pow(1 - p, 2);
if (fmod(dancer, 2) < 1) {
  if (fmod(beat, 2) < 1) { r = r1 * k; g = g1 * k; b = b1 * k; } else { r = 0; g = 0; b = 0; }
} else {
  if (fmod(beat, 2) >= 1) { r = r2 * k; g = g2 * k; b = b2 * k; } else { r = 0; g = 0; b = 0; }
}
`,
  },
  {
    name: 'Stage: sweep across',
    code: `// A wall of colour 1 sweeps over the whole line during the clip, leaving colour 2 behind it.
float X = (dancer + x / 255) / dancers;
float pos = t / dur * 1.1;
float edge = clamp(1 - abs(X - pos) * dancers * 4, 0, 1);
float behind = 0;
if (X < pos) behind = 0.35;
r = r2 * behind + (r1 - r2 * behind) * edge;
g = g2 * behind + (g1 - g2 * behind) * edge;
b = b2 * behind + (b1 - b2 * behind) * edge;
`,
  },
  {
    name: 'Stage: meet in the middle',
    code: `// Bar clip: two bands start at both ends of the line and meet in the centre on every bar.
float X = (dancer + x / 255) / dancers;
float B = dur / 4;
float p = fmod(t / (B * 4), 1);
float d = min(abs(X - p * 0.5), abs(X - (1 - p * 0.5)));
float k = clamp(1 - d * dancers * 3, 0, 1);
if (p > 0.9) k = max(k, (p - 0.9) * 10);   // flash together as they meet
r = r1 * k; g = g1 * k; b = b1 * k;
`,
  },
  {
    name: 'Stage: burst from centre',
    code: `// Bar clip: a ring of colour 1 bursts out from the middle of the line to both ends on every beat.
float X = (dancer + x / 255) / dancers;
float B = dur / 4;
float p = fmod(t, B) / B;
float d = abs(X - 0.5);
float k = clamp(1 - abs(d - p * 0.6) * dancers * 4, 0, 1) * (1 - p * 0.6);
r = r2 * 0.08 + r1 * k; g = g2 * 0.08 + g1 * k; b = b2 * 0.08 + b1 * k;
`,
  },
  {
    name: 'Stage: spotlight soloist',
    code: `// One dancer is the soloist (colour 1, breathing) while the others glow dim in colour 2; it moves on every 2 beats (bar clip).
float B = dur / 4;
float solo = fmod(floor(t / (B * 2)), dancers);
float k = 0.55 + 0.45 * wave(t / (B * 2));
if (solo == dancer) { r = r1 * k; g = g1 * k; b = b1 * k; }
else { r = r2 * 0.12; g = g2 * 0.12; b = b2 * 0.12; }
`,
  },
  {
    name: 'Stage: snake through bodies',
    code: `// One line of light climbs up Dancer 1, comes down Dancer 2, climbs up Dancer 3… over the clip.
float g0 = t / dur * dancers;              // which body the snake is in, and how far
float local = g0 - dancer;
float k = 0;
if (local >= 0 && local < 1) {
  float level = 255 - local * 255;         // even dancers: feet to head
  if (fmod(dancer, 2) >= 1) level = local * 255;   // odd dancers: head to feet
  k = clamp(1 - abs(y - level) / 40, 0, 1);
}
if (local >= 1) k = 0.12;                  // bodies already passed keep a glow
r = r1 * k; g = g1 * k; b = b1 * k;
`,
  },
  {
    name: 'Stage: rainbow across',
    code: `// One rainbow spread over the whole line, rolling from left to right.
float X = (dancer + x / 255) / dancers;
float lap = 4000 - speed * 30;
float h = X * 0.8 - t / lap;
r = hueR(h); g = hueG(h); b = hueB(h);
`,
  },
  {
    name: 'Stage: echo kick',
    code: `// Bar clip: every kick throws light up from the feet, each dancer a quarter beat after the one before.
float B = dur / 4;
float tt = t - dancer * B / 4;
float p = fmod(tt + B * 8, B) / B;
float top = 255 - p * 330;
float k = 0;
if (tt >= 0 && y > top) k = (1 - p) * clamp((y - top) / 60, 0, 1);
r = r2 * 0.1 + (r1 - r2 * 0.1) * k;
g = g2 * 0.1 + (g1 - g2 * 0.1) * k;
b = b2 * 0.1 + (b1 - b2 * 0.1) * k;
`,
  },
  {
    name: 'Stage: mirror pairs',
    code: `// Bar clip: dancers at the same distance from the centre match (outer pair, inner pair…), flashing on the beat.
float B = dur / 4;
float p = fmod(t, B) / B;
float m = floor(abs(dancer - (dancers - 1) / 2.0) + 0.25);   // 0 = centre pair
float k = pow(1 - p, 2);
if (fmod(m + floor(t / B), 2) < 1) { r = r1 * k; g = g1 * k; b = b1 * k; }
else { r = r2 * k * 0.6; g = g2 * k * 0.6; b = b2 * k * 0.6; }
`,
  },
  {
    name: 'Stage: team split',
    code: `// Bar clip: the left half of the line is colour 1, the right half colour 2; they swap every 2 beats with a flash.
float X = (dancer + x / 255) / dancers;
float B = dur / 4;
float p = fmod(t, B) / B;
float left = 0;
if (X < 0.5) left = 1;
if (fmod(floor(t / (B * 2)), 2) >= 1) left = 1 - left;
float k = 0.5 + 0.5 * pow(1 - p, 3);
r = (r1 * left + r2 * (1 - left)) * k;
g = (g1 * left + g2 * (1 - left)) * k;
b = (b1 * left + b2 * (1 - left)) * k;
`,
  },
  {
    name: 'Stage: stadium wave',
    code: `// The crowd wave: as the wave passes each dancer, their light "stands up" from feet to head and sits back down.
float X = (dancer + x / 255) / dancers;
float pos = t / dur * 1.4 - 0.2;
float u = (pos - X) * dancers * 1.5;        // 0..1 while the wave is on this spot
float k = 0;
if (u > 0 && u < 1) {
  float h = wave(u * 0.5) * 255;            // how high the light stands
  if (255 - y < h) k = 1;
}
r = r2 * 0.06 + r1 * k; g = g2 * 0.06 + g1 * k; b = b2 * 0.06 + b1 * k;
`,
  },
  {
    name: 'Stage: lightning strikes',
    code: `// Lightning of colour 1 hits one random dancer and segment at a time.
float slot = floor(t / 90);
float who = floor(noise(11, slot) * dancers);
float part = floor(noise(13, slot) * 8);
r = r2 * 0.06; g = g2 * 0.06; b = b2 * 0.06;
if (noise(17, slot) > 0.75 && who == dancer && (part == seg || noise(19, slot) > 0.8)) { r = r1; g = g1; b = b1; }
`,
  },
]
