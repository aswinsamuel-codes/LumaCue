/**
 * More ready-made animations for the Animations library: cyberpunk looks for
 * one costume, and multi-costume ones where the light splits apart across the
 * dancers, merges back into one, glitches, scans and chases over the line.
 *
 * Same rules as stage-animations.ts: X = (dancer + x / 255) / dancers places an
 * LED on the stage (0 = audience's left end of the line, 1 = right end, dancers
 * in number order). Beat-synced ones expect a one-bar clip: B = dur / 4.
 * Everything is float maths (no integer division) so C and the preview agree.
 */
export const CYBER_EXAMPLES: { name: string; code: string }[] = [
  {
    name: 'Cyber: split apart',
    code: `// One core of light in the middle of the line splits in two and flies out to both ends.
float X = (dancer + x / 255) / dancers;
float p = t / dur;
float d = abs(X - 0.5);                     // distance from the centre of the line
float k = clamp(1 - abs(d - p * 0.55) * dancers * 3, 0, 1);
float core = clamp(1 - p * 4, 0, 1) * clamp(1 - d * dancers * 2, 0, 1);
k = max(k * k, core);
r = r2 * 0.05 + r1 * k; g = g2 * 0.05 + g1 * k; b = b2 * 0.05 + b1 * k;
`,
  },
  {
    name: 'Cyber: merge into one',
    code: `// Light from both ends of the line races to the centre and fuses into one bright flash.
float X = (dancer + x / 255) / dancers;
float p = t / dur;
float d = abs(X - 0.5);
float front = 0.55 * (1 - p / 0.8);         // where the two halves are now
float k = 0;
if (p < 0.8) k = clamp(1 - abs(d - front) * dancers * 3, 0, 1);
else k = (1 - (p - 0.8) * 5) * clamp(1 - d * 2.2, 0, 1);   // fused: flash from the centre
r = r2 * 0.05 + r1 * k; g = g2 * 0.05 + g1 * k; b = b2 * 0.05 + b1 * k;
`,
  },
  {
    name: 'Cyber: split & merge',
    code: `// Bar clip, again and again: two halves merge into the centre (colour 1), then explode back out (colour 2).
float X = (dancer + x / 255) / dancers;
float B = dur / 4;
float p = fmod(t, B * 2) / (B * 2);         // one merge + split every 2 beats
float d = abs(X - 0.5);
float pos = 0.55 * abs(1 - p * 2);          // 0.55 → 0 → 0.55
float k = clamp(1 - abs(d - pos) * dancers * 3, 0, 1);
float flash = clamp(1 - abs(p - 0.5) * 12, 0, 1);
if (p < 0.5) { r = r1 * k; g = g1 * k; b = b1 * k; }
else { r = r2 * k; g = g2 * k; b = b2 * k; }
r = max(r, 255 * flash); g = max(g, 255 * flash); b = max(b, 255 * flash);
`,
  },
  {
    name: 'Cyber: divide & multiply',
    code: `// Bar clip: like a cell dividing, 1 dancer lights, then 2, then 4… until the whole line is on.
float B = dur / 4;
float beat = floor(t / B);
float p = fmod(t, B) / B;
float lit = pow(2, beat);                   // dancers lit on this beat
float mid = (dancers - 1) * 0.5;
float k = 0.04;
if (abs(dancer - mid) < lit * 0.5) k = 0.35 + 0.65 * pow(1 - p, 2);
r = r1 * k; g = g1 * k; b = b1 * k;
`,
  },
  {
    name: 'Cyber: glitch',
    code: `// Neon colour 1 that glitches: whole segments jump to colour 2, drop out or tear for a few frames.
float slot = floor(t / (70 - speed * 0.5));
float hit = noise(seg + dancer * 9, slot);
r = r1 * 0.8; g = g1 * 0.8; b = b1 * 0.8;
if (hit > 0.86) { r = r2; g = g2; b = b2; }
else if (hit > 0.8) { r = 0; g = 0; b = 0; }
else if (hit > 0.76) { r = r1; g = 0; b = b2; }                         // colour tear
if (noise(i, slot) > 0.97) { r = 255; g = 255; b = 255; }              // dead pixels flash
`,
  },
  {
    name: 'Cyber: scanline',
    code: `// A bright line scans every costume from head to feet at the same time, leaving a fading trail.
float lap = 1600 - speed * 12;
float pos = fmod(t, lap) / lap * 300 - 20;  // the scan's height, 0 = head
float d = pos - y;
float k = 0;
if (d >= 0) k = clamp(1 - d / 90, 0, 1) * 0.5;
if (abs(d) < 8) k = 1;
r = r2 * 0.05 + r1 * k; g = g2 * 0.05 + g1 * k; b = b2 * 0.05 + b1 * k;
`,
  },
  {
    name: 'Cyber: data rain',
    code: `// Digital rain: streaks of colour 1 fall down each costume, a bright head on each.
float col = floor(x / 24);                  // a column of rain every ~10 % of the body
float sp = 0.6 + noise(col, dancer) * 0.8;
float lap = (2000 - speed * 14) / sp;
float head = fmod(t + noise(col, dancer + 5) * lap, lap) / lap * 340 - 40;
float d = head - y;
float k = 0;
if (d >= 0 && d < 120) k = (1 - d / 120) * 0.7;
if (d >= 0 && d < 10) k = 1;
r = r1 * k; g = g1 * k; b = b1 * k;
if (d >= 0 && d < 10) { r = max(r, 200); g = max(g, 255); b = max(b, 200); }
`,
  },
  {
    name: 'Cyber: neon circuit',
    code: `// Pulses run along every strip like signals on a circuit board, each segment out of step.
float lap = 1200 - speed * 8;
float off = noise(seg, dancer) * lap;
float p = fmod(t + off, lap) / lap;
float d = abs(i / max(n - 1, 1) - p);
float k = clamp(1 - d * 8, 0, 1);
r = r2 * 0.12 + r1 * k; g = g2 * 0.12 + g1 * k; b = b2 * 0.12 + b1 * k;
`,
  },
  {
    name: 'Cyber: laser sweep',
    code: `// A thin laser bar sweeps across the whole line and back, white-hot core, colour 1 glow.
float X = (dancer + x / 255) / dancers;
float lap = 3000 - speed * 20;
float pos = abs(fmod(t / lap, 1) * 2 - 1) * 1.1 - 0.05;
float d = abs(X - pos) * dancers;
float glow = clamp(1 - d * 3, 0, 1);
float core = clamp(1 - d * 14, 0, 1);
r = r1 * glow + (255 - r1 * glow) * core;
g = g1 * glow + (255 - g1 * glow) * core;
b = b1 * glow + (255 - b1 * glow) * core;
`,
  },
  {
    name: 'Cyber: hologram',
    code: `// A flickering hologram: colour 1 with rolling scan bands and the odd drop-out.
float band = 0.55 + 0.45 * wave(y / 40 - t / 500);
float flick = 1;
if (noise(dancer, floor(t / 50)) > 0.9) flick = 0.25;
float k = band * flick;
r = r1 * k + r2 * 0.1; g = g1 * k + g2 * 0.1; b = b1 * k + b2 * 0.1;
`,
  },
  {
    name: 'Cyber: chromatic split',
    code: `// Two copies of a pulse, colour 1 and colour 2, drift apart across the line and snap back together.
float X = (dancer + x / 255) / dancers;
float p = fmod(t, dur) / dur;
float apart = wave(p) * 0.35;               // how far the copies are apart
float k1 = clamp(1 - abs(X - (0.5 - apart)) * dancers * 2.5, 0, 1);
float k2 = clamp(1 - abs(X - (0.5 + apart)) * dancers * 2.5, 0, 1);
r = min(255, r1 * k1 + r2 * k2); g = min(255, g1 * k1 + g2 * k2); b = min(255, b1 * k1 + b2 * k2);
`,
  },
  {
    name: 'Cyber: zipper',
    code: `// Bar clip: one dancer after another zips up, alternating head-down and feet-up, colour 1 then colour 2.
float B = dur / 4;
float per = dur / max(dancers, 1);
float local = (t - dancer * per) / per;     // 0..1 while this dancer zips
float level = clamp(local, 0, 1) * 255;
float lit = 0;
if (fmod(dancer, 2) < 1) { if (y <= level) lit = 1; }
else { if (255 - y <= level) lit = 1; }
if (local < 0) lit = 0;
float flash = 1;
if (local > 0 && local < 1) flash = 0.7 + 0.3 * wave(t / (B / 2));
if (fmod(dancer, 2) < 1) { r = r1 * lit * flash; g = g1 * lit * flash; b = b1 * lit * flash; }
else { r = r2 * lit * flash; g = g2 * lit * flash; b = b2 * lit * flash; }
`,
  },
  {
    name: 'Cyber: binary count',
    code: `// Bar clip: each dancer is one bit; on every beat the line counts up in binary (1 = lit).
float B = dur / 4;
float count = floor(t / (B / 2)) + 1;       // counts twice a beat
float bit = fmod(floor(count / pow(2, dancers - 1 - dancer)), 2);
float p = fmod(t, B / 2) / (B / 2);
float k = 0.05;
if (bit >= 1) k = 0.5 + 0.5 * (1 - p);
r = r1 * k; g = g1 * k; b = b1 * k;
`,
  },
  {
    name: 'Cyber: neon grid',
    code: `// A glowing grid on every costume; diagonal waves of colour 1 roll across the whole line.
float X = (dancer + x / 255) / dancers;
float gx = abs(fmod(x, 48) - 24);
float gy = abs(fmod(y, 48) - 24);
float line = 0;
if (gx > 18 || gy > 18) line = 1;
float w = wave(X * 2 + y / 255 - t / (1800 - speed * 12));
r = r2 * 0.1 + r1 * line * w; g = g2 * 0.1 + g1 * line * w; b = b2 * 0.1 + b1 * line * w;
`,
  },
  {
    name: 'Cyber: shatter',
    code: `// The whole line flashes colour 1, then breaks into shards that fade out one by one.
float p = t / dur;
float shard = noise(seg * 3 + floor(i / 6), dancer + 0.5);   // when this shard falls
float k = 1;
if (p > 0.15) k = clamp((shard - (p - 0.15) * 1.3) * 6, 0, 1);
if (p < 0.08) k = 1;
r = r1 * k; g = g1 * k; b = b1 * k;
if (k > 0 && k < 0.5) { r = r2 * k * 2; g = g2 * k * 2; b = b2 * k * 2; }   // shards glow colour 2 as they go
`,
  },
  {
    name: 'Cyber: power up',
    code: `// Dancers boot up one after another: a flicker, then light fills from the feet and stays on.
float per = dur * 0.8 / max(dancers, 1);
float local = (t - dancer * per) / per;
float k = 0;
if (local > 0 && local < 0.3) { if (noise(dancer, floor(t / 40)) > 0.5) k = 0.6; }
if (local >= 0.3) {
  float fill = clamp((local - 0.3) / 0.7, 0, 1) * 255;
  if (255 - y <= fill) k = 1;
}
r = r1 * k; g = g1 * k; b = b1 * k;
`,
  },
  {
    name: 'Cyber: VHS tear',
    code: `// A torn tape look: colour 1 with a band that jumps up and down and shifts the colours.
float slot = floor(t / 120);
float bandY = noise(slot, 3) * 255;
float inBand = 0;
if (abs(y - bandY) < 18) inBand = 1;
float roll = 0.7 + 0.3 * wave(y / 64 + t / 300);
r = r1 * roll; g = g1 * roll; b = b1 * roll;
if (inBand > 0) { r = r2; g = g1 * 0.2; b = b1; }
if (noise(dancer, slot) > 0.92) { r = 255 - r; g = 255 - g; b = 255 - b; }
`,
  },
  {
    name: 'Cyber: light cycles',
    code: `// A bright head races along every strip leaving a long trail; neighbouring dancers race in opposite directions.
float lap = 1400 - speed * 10;
float p = fmod(t + seg * 170, lap) / lap;
if (fmod(dancer, 2) >= 1) p = 1 - p;
float pos = p * n;
float d = pos - i;
if (fmod(dancer, 2) >= 1) d = i - pos;
float k = 0;
if (d >= 0) k = clamp(1 - d / (n * 0.6), 0, 1);
k = k * k;
if (d >= 0 && d < 1.5) k = 1;
r = r1 * k; g = g1 * k; b = b1 * k;
`,
  },
  {
    name: 'Cyber: heartbeat line',
    code: `// A heart-monitor spike runs across the line; each dancer jumps as it passes.
float X = (dancer + x / 255) / dancers;
float pos = fmod(t / dur * 1.3, 1.3) - 0.15;
float d = (X - pos) * dancers;
float spike = 0;
if (d > -0.15 && d < 0.15) spike = 1 - abs(d) / 0.15;
float k = 0.08;
float height = spike * 255;
if (abs(y - 128) < height * 0.5 + 6) k = max(k, spike);
r = r2 * 0.08 + r1 * k; g = g2 * 0.08 + g1 * k; b = b2 * 0.08 + b1 * k;
`,
  },
  {
    name: 'Cyber: strobe chain',
    code: `// Bar clip: hard white-and-colour strobes hop from dancer to dancer, twice a beat.
float B = dur / 4;
float step = floor(t / (B / 2));
float who = fmod(step, dancers);
float p = fmod(t, B / 2) / (B / 2);
r = r2 * 0.04; g = g2 * 0.04; b = b2 * 0.04;
if (who == dancer && p < 0.3) {
  if (fmod(floor(t / 30), 2) < 1) { r = 255; g = 255; b = 255; } else { r = r1; g = g1; b = b1; }
}
`,
  },
  {
    name: 'Cyber: ripple from random',
    code: `// Bar clip: every beat a ripple starts on a random dancer and spreads to the rest of the line.
float X = (dancer + x / 255) / dancers;
float B = dur / 4;
float beat = floor(t / B);
float p = fmod(t, B) / B;
float origin = (floor(noise(beat, 7) * dancers) + 0.5) / dancers;
float d = abs(X - origin);
float k = clamp(1 - abs(d - p * 0.8) * dancers * 3, 0, 1) * (1 - p);
r = r2 * 0.06 + r1 * k; g = g2 * 0.06 + g1 * k; b = b2 * 0.06 + b1 * k;
`,
  },
]

/** More looks for one costume (each dancer plays it on their own suit). */
export const COSTUME_EXAMPLES: { name: string; code: string }[] = [
  {
    name: 'Comet',
    code: `// A comet runs along each strip, with a fading tail.
float lap = 1500 - speed * 10;
float pos = fmod(t, lap) / lap * (n + 10);
float d = pos - i;
float k = 0;
if (d >= 0) k = clamp(1 - d / 10, 0, 1);
r = r1 * k; g = g1 * k; b = b1 * k;
`,
  },
  {
    name: 'Sparkle',
    code: `// Colour 2 background with colour 1 sparkles popping up everywhere.
float slot = floor(t / (120 - speed));
float s = noise(i + seg * 97, slot);
float k = 0;
if (s > 0.9) k = (s - 0.9) * 10;
r = r2 * 0.15 + r1 * k; g = g2 * 0.15 + g1 * k; b = b2 * 0.15 + b1 * k;
`,
  },
  {
    name: 'Plasma',
    code: `// Slowly swirling plasma colours over the whole body.
float v = sin(x / 30 + t / 700) + sin(y / 25 - t / 900) + sin((x + y) / 40 + t / 1100);
float h = v / 6 + t / 8000;
r = hueR(h); g = hueG(h); b = hueB(h);
`,
  },
  {
    name: 'Police lights',
    code: `// Left side colour 1, right side colour 2, flashing in turns.
float p = fmod(t, 600) / 600;
float left = 0;
if (x < 128) left = 1;
float on = 0;
if (p < 0.5 && fmod(floor(t / 75), 2) < 1) on = left;
if (p >= 0.5 && fmod(floor(t / 75), 2) < 1) on = 1 - left;
if (left > 0) { r = r1 * on; g = g1 * on; b = b1 * on; } else { r = r2 * on; g = g2 * on; b = b2 * on; }
`,
  },
  {
    name: 'Equalizer',
    code: `// Music-style level bars: each segment bounces up from the bottom to a random height.
float slot = floor(t / (180 - speed));
float lvl = noise(seg, slot) * 0.8 + 0.2;
float u = 1 - i / max(n - 1, 1);           // 1 at the strip's start
float k = 0;
if (u <= lvl) k = 1;
float hot = clamp((lvl - u) * 4, 0, 1);    // top of the bar in colour 2
r = (r2 * (1 - hot) + r1 * hot) * k; g = (g2 * (1 - hot) + g1 * hot) * k; b = (b2 * (1 - hot) + b1 * hot) * k;
`,
  },
  {
    name: 'Aurora',
    code: `// Soft northern-lights curtains drifting between colour 1 and colour 2.
float a = wave(x / 180 + noise(floor(y / 40), 1) * 0.5 + t / 3000);
float k = 0.3 + 0.7 * wave(y / 300 + t / 2200);
r = (r1 * a + r2 * (1 - a)) * k; g = (g1 * a + g2 * (1 - a)) * k; b = (b1 * a + b2 * (1 - a)) * k;
`,
  },
  {
    name: 'Rise up',
    code: `// Light fills the body from the feet to the head over the clip.
float level = t / dur * 280;
float k = clamp((level - (255 - y)) / 25, 0, 1);
r = r1 * k; g = g1 * k; b = b1 * k;
`,
  },
  {
    name: 'Fall down',
    code: `// Light drains from the head down to the feet over the clip.
float level = t / dur * 280;
float k = clamp((y - level) / 25 + 1, 0, 1);
if (y < level - 25) k = 0;
r = r1 * k; g = g1 * k; b = b1 * k;
`,
  },
]
