/**
 * Ready-made animations by mood: 🔥 energetic ones for drops, choruses and fast
 * beats, and 🌙 calm ones for intros, slow songs and quiet moments.
 *
 * Same rules as stage-animations.ts: X = (dancer + x / 255) / dancers places an
 * LED on the stage (0 = audience's left end of the line, 1 = right end).
 * Beat-synced ones expect a one-bar clip (B = dur / 4). Float maths only.
 */
export const ENERGY_EXAMPLES: { name: string; code: string }[] = [
  {
    name: 'Energy: beat drop',
    code: `// The build and the drop: flickers get faster and brighter, then the whole line hits full white and fades to colour 2.
float p = t / dur;
if (p < 0.75) {
  float rate = 260 - p * 300;               // flickers speed up
  float on = 0;
  if (fmod(t, rate) < rate * 0.3) on = 1;
  float k = on * (0.15 + p);
  r = r1 * k; g = g1 * k; b = b1 * k;
} else {
  float q = (p - 0.75) / 0.25;
  float k = pow(1 - q, 2);
  r = 255 * k + r2 * (1 - k); g = 255 * k + g2 * (1 - k); b = 255 * k + b2 * (1 - k);
}
`,
  },
  {
    name: 'Energy: bass thump',
    code: `// Bar clip: on every beat the body pumps out from the chest, like a speaker cone.
float B = dur / 4;
float p = fmod(t, B) / B;
float k = pow(1 - p, 3);
float d = abs(y - 110) / 145;               // 0 at the chest, 1 at the head and feet
float lit = clamp((0.3 + 0.7 * k - d) * 4, 0, 1);
r = r2 * 0.1 + r1 * lit * (0.4 + 0.6 * k);
g = g2 * 0.1 + g1 * lit * (0.4 + 0.6 * k);
b = b2 * 0.1 + b1 * lit * (0.4 + 0.6 * k);
`,
  },
  {
    name: 'Energy: fireworks',
    code: `// Bar clip: every beat a firework bursts somewhere on each costume, a ring of rainbow light.
float B = dur / 4;
float beat = floor(t / B);
float p = fmod(t, B) / B;
float cx = 40 + noise(beat, dancer) * 175;
float cy = 30 + noise(beat + 50, dancer) * 195;
float d = sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
float ring = clamp(1 - abs(d - p * 160) / 22, 0, 1) * (1 - p);
float h = noise(beat, dancer + 3);
r = r2 * 0.04 + hueR(h) * ring; g = g2 * 0.04 + hueG(h) * ring; b = b2 * 0.04 + hueB(h) * ring;
`,
  },
  {
    name: 'Energy: hyper chase',
    code: `// Fast dashes race along every strip; the colour swaps every lap.
float lap = 500 - speed * 4;
float d = fmod(i + t / lap * 8 + seg * 2 + dancer * 4, 8);
r = 0; g = 0; b = 0;
if (d < 3) {
  if (fmod(floor(t / (lap * 4)), 2) < 1) { r = r1; g = g1; b = b1; } else { r = r2; g = g2; b = b2; }
}
`,
  },
  {
    name: 'Energy: confetti',
    code: `// Rainbow confetti: random LEDs flash random colours, fast.
float slot = floor(t / (90 - speed * 0.6));
float s = noise(i + seg * 61 + dancer * 997, slot);
float k = 0;
if (s > 0.8) k = (s - 0.8) * 5;
float h = noise(i + seg * 7, slot + 99);
r = hueR(h) * k; g = hueG(h) * k; b = hueB(h) * k;
`,
  },
  {
    name: 'Energy: shockwave',
    code: `// Bar clip: every beat a shockwave crosses the whole line, left to right then right to left, swapping colours.
float X = (dancer + x / 255) / dancers;
float B = dur / 4;
float beat = floor(t / B);
float p = fmod(t, B) / B;
float pos = p * 1.2 - 0.1;
float odd = fmod(beat, 2);
if (odd >= 1) pos = 1.1 - p * 1.2;
float k = clamp(1 - abs(X - pos) * dancers * 2, 0, 1);
if (odd < 1) { r = r2 * 0.05 + r1 * k; g = g2 * 0.05 + g1 * k; b = b2 * 0.05 + b1 * k; }
else { r = r1 * 0.05 + r2 * k; g = g1 * 0.05 + g2 * k; b = b1 * 0.05 + b2 * k; }
`,
  },
  {
    name: 'Energy: double-time strobe',
    code: `// Bar clip: hard strobe hits twice a beat, alternating colour 1 and colour 2.
float B = dur / 4;
float p = fmod(t, B / 2) / (B / 2);
float which = fmod(floor(t / (B / 2)), 2);
r = 0; g = 0; b = 0;
if (p < 0.18) {
  if (which < 1) { r = r1; g = g1; b = b1; } else { r = r2; g = g2; b = b2; }
}
`,
  },
  {
    name: 'Energy: jump',
    code: `// Bar clip: on every beat the light jumps from the feet to the head and lands again; each dancer a little later.
float B = dur / 4;
float p = fmod(t + dancer * B * 0.12, B) / B;
float top = 255 - sin(p * PI) * 255;       // the jump's height
float k = clamp(1 - abs(y - top) / 35, 0, 1);
if (y > top) k = max(k, 0.25);              // light below the jump
r = r1 * k; g = g1 * k; b = b1 * k;
`,
  },
  {
    name: 'Energy: rave rainbow',
    code: `// A fast rainbow rolling across the line, punching brighter on every beat (bar clip).
float X = (dancer + x / 255) / dancers;
float B = dur / 4;
float p = fmod(t, B) / B;
float h = X * 2 - t / (900 - speed * 6) + y / 500;
float k = 0.5 + 0.5 * pow(1 - p, 3);
r = hueR(h) * k; g = hueG(h) * k; b = hueB(h) * k;
`,
  },
  {
    name: 'Energy: build-up',
    code: `// A riser for the whole clip: pulses get faster and brighter and turn white at the very end.
float p = t / dur;
float rate = 600 - p * 540;
float pulse = pow(1 - fmod(t, rate) / rate, 2);
float k = clamp(p * 0.6 + pulse * (0.2 + p * 0.6), 0, 1);
float w = clamp((p - 0.85) / 0.15, 0, 1);  // whiten at the end
r = (r1 + (255 - r1) * w) * k; g = (g1 + (255 - g1) * w) * k; b = (b1 + (255 - b1) * w) * k;
`,
  },
  {
    name: 'Energy: pogo line',
    code: `// Bar clip: odd and even dancers jump on alternate beats, the whole line bouncing like a crowd.
float B = dur / 4;
float beat = floor(t / B);
float p = fmod(t, B) / B;
float mine = 0;
if (fmod(beat + dancer, 2) < 1) mine = 1;
float k = mine * pow(1 - p, 2);
float top = 255 - k * 255;
float lit = 0;
if (y >= top) lit = 1;
r = r2 * 0.08 + r1 * lit * (0.3 + 0.7 * k); g = g2 * 0.08 + g1 * lit * (0.3 + 0.7 * k); b = b2 * 0.08 + b1 * lit * (0.3 + 0.7 * k);
`,
  },
]

export const CALM_EXAMPLES: { name: string; code: string }[] = [
  {
    name: 'Calm: ocean',
    code: `// Slow waves of colour 1 and colour 2 rolling over the whole line, like the sea.
float X = (dancer + x / 255) / dancers;
float lap = 9000 - speed * 60;
float w1 = wave(X * 1.5 + y / 600 - t / lap);
float w2 = wave(X * 0.7 - y / 400 + t / (lap * 1.7));
float m = (w1 + w2) * 0.5;
float k = 0.25 + 0.55 * m;
r = (r1 * m + r2 * (1 - m)) * k; g = (g1 * m + g2 * (1 - m)) * k; b = (b1 * m + b2 * (1 - m)) * k;
`,
  },
  {
    name: 'Calm: candlelight',
    code: `// Warm, gently flickering candlelight, a little brighter low on the body.
float u = t / 180;
float s = fmod(u, 1);
s = s * s * (3 - 2 * s);                    // smooth between two random levels
float f = (noise(seg + dancer * 13, u) * (1 - s) + noise(seg + dancer * 13, u + 1) * s) * 0.35 + 0.65;
float base = 0.5 + 0.5 * (y / 255);
r = 255 * f * base; g = 110 * f * f * base; b = 18 * base;
`,
  },
  {
    name: 'Calm: slow breathe',
    code: `// The whole line breathes together in colour 1, slowly in and out.
float lap = 7000 - speed * 40;
float k = 0.08 + 0.92 * wave(t / lap);
r = r1 * k; g = g1 * k; b = b1 * k;
`,
  },
  {
    name: 'Calm: moonlight',
    code: `// Dim colour 2 with soft brighter clouds of colour 1 drifting past.
float u = t / 2500 + y / 200;
float s = fmod(u, 1);
s = s * s * (3 - 2 * s);                    // smooth between two random levels
float c = noise(floor(x / 32) + dancer * 9, u) * (1 - s) + noise(floor(x / 32) + dancer * 9, u + 1) * s;
float k = 0.1 + 0.3 * c;
r = r2 * k + r1 * c * c * 0.25; g = g2 * k + g1 * c * c * 0.25; b = b2 * k + b1 * c * c * 0.25;
`,
  },
  {
    name: 'Calm: starfield',
    code: `// A dark sky: a few stars of colour 1 slowly twinkle in and out.
float s = noise(i + seg * 53 + dancer * 211, 0.5);
float k = 0;
if (s > 0.85) k = wave((s - 0.85) * 40 + t / 3000);
r = r2 * 0.03 + r1 * k * 0.8; g = g2 * 0.03 + g1 * k * 0.8; b = b2 * 0.03 + b1 * k * 0.8;
`,
  },
  {
    name: 'Calm: sunrise',
    code: `// Over the clip a soft light rises from the feet: colour 2 low, colour 1 high, getting brighter.
float p = t / dur;
float above = (255 - y) - p * 300;          // how far above the rising light this LED is
float k = clamp(1 - above / 80, 0, 1) * (0.15 + 0.85 * p);
float warm = clamp((255 - y) / 255, 0, 1);
r = (r2 * (1 - warm) + r1 * warm) * k; g = (g2 * (1 - warm) + g1 * warm) * k; b = (b2 * (1 - warm) + b1 * warm) * k;
`,
  },
  {
    name: 'Calm: lava lamp',
    code: `// Two soft blobs, colour 1 and colour 2, float slowly up and down each costume.
float yA = 128 + 100 * sin(t / 2300 + dancer);
float yB = 128 + 100 * sin(t / 3100 + 2 + dancer * 1.7);
float kA = clamp(1 - abs(y - yA) / 50, 0, 1);
float kB = clamp(1 - abs(y - yB) / 50, 0, 1);
r = min(255, r1 * kA + r2 * kB + 6); g = min(255, g1 * kA + g2 * kB + 6); b = min(255, b1 * kA + b2 * kB + 6);
`,
  },
  {
    name: 'Calm: gentle pass',
    code: `// A soft glow drifts slowly across the line from one dancer to the next.
float X = (dancer + x / 255) / dancers;
float lap = 12000 - speed * 80;
float pos = fmod(t / lap, 1) * 1.4 - 0.2;
float k = clamp(1 - abs(X - pos) * 2.2, 0, 1);
k = k * k * (3 - 2 * k);
r = r2 * 0.1 + r1 * k * 0.8; g = g2 * 0.1 + g1 * k * 0.8; b = b2 * 0.1 + b1 * k * 0.8;
`,
  },
  {
    name: 'Calm: pastel drift',
    code: `// Soft pastel colours drifting very slowly along the line.
float X = (dancer + x / 255) / dancers;
float h = t / (20000 - speed * 150) + X * 0.25;
r = (hueR(h) * 0.6 + 100) * 0.55; g = (hueG(h) * 0.6 + 100) * 0.55; b = (hueB(h) * 0.6 + 100) * 0.55;
`,
  },
  {
    name: 'Calm: fireflies',
    code: `// A few soft dots of colour 1 glow up and fade away, somewhere new every second and a half.
float slot = floor(t / 1500);
float ph = fmod(t, 1500) / 1500;
float s = noise(i + seg * 41 + dancer * 389, slot);
float k = 0;
if (s > 0.93) k = wave(ph);
r = r2 * 0.03 + r1 * k; g = g2 * 0.03 + g1 * k; b = b2 * 0.03 + b1 * k;
`,
  },
  {
    name: 'Calm: tide',
    code: `// Light washes slowly up each body and back down, one dancer just after the other.
float lap = 8000 - speed * 50;
float lvl = wave(t / lap - dancer * 0.08) * 255;
float k = clamp(1 - ((255 - y) - lvl) / 60, 0, 1) * 0.7;   // lit below the water line, soft edge above
r = r2 * 0.05 + r1 * k; g = g2 * 0.05 + g1 * k; b = b2 * 0.05 + b1 * k;
`,
  },
]
