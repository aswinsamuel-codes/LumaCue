/**
 * Animations written for this song. Beat-synced ones assume their clip is one
 * bar (4 beats) long: B = dur / 4, so they follow the song's real beat even
 * where its tempo drifts. Builds use t / dur (progress through the clip).
 * seg: 0 hat, 1 top left, 2 top right, 3 belt, 4 pants left, 5 pants right, 6 shoe left, 7 shoe right.
 */
export const SONG_ANIMS: { key: string; name: string; code: string }[] = [
  { key: 'beatFlash', name: 'Beat Flash', code: `// Bar clip: a punch of colour 1 on every beat, fading to a glow of colour 2.
float B = dur / 4;
float p = fmod(t, B) / B;
float k = pow(1 - p, 2.5);
r = r1 * k + r2 * (1 - k) * 0.25;
g = g1 * k + g2 * (1 - k) * 0.25;
b = b1 * k + b2 * (1 - k) * 0.25;
` },
  { key: 'bassRise', name: 'Bass Rise', code: `// Bar clip: every kick throws light up from the feet; colour 2 stays as a dim base.
float B = dur / 4;
float p = fmod(t, B) / B;
float top = 255 - p * 330;
float k = 0;
if (y > top) k = (1 - p) * clamp((y - top) / 60, 0, 1);
r = r2 * 0.12 + (r1 - r2 * 0.12) * k;
g = g2 * 0.12 + (g1 - g2 * 0.12) * k;
b = b2 * 0.12 + (b1 - b2 * 0.12) * k;
` },
  { key: 'lrBounce', name: 'Left Right Bounce', code: `// Bar clip: left half on one beat (colour 1), right half on the next (colour 2).
float B = dur / 4;
float beat = floor(t / B);
float p = fmod(t, B) / B;
float k = pow(1 - p, 1.6);
float left = 0;
if (x < 128) left = 1;
if (fmod(beat, 2) < 1) {
  r = r1 * k * left; g = g1 * k * left; b = b1 * k * left;
} else {
  r = r2 * k * (1 - left); g = g2 * k * (1 - left); b = b2 * k * (1 - left);
}
` },
  { key: 'segHop', name: 'Segment Hop', code: `// Bar clip: one segment flashes per half beat, hat to shoes; the rest glow in colour 2.
float B = dur / 4;
float step = floor(t / (B / 2));
float p = fmod(t, B / 2) / (B / 2);
float k = 0.12;
if (fmod(step, 8) == seg) k = 1 - p * 0.6;
if (fmod(step, 8) == seg) { r = r1 * k; g = g1 * k; b = b1 * k; }
else { r = r2 * k; g = g2 * k; b = b2 * k; }
` },
  { key: 'headToToe', name: 'Head To Toe', code: `// Bar clip: segments fill one by one from hat to shoes over the bar, flashing on each beat.
float B = dur / 4;
float fill = floor(t / (B / 2));
float p = fmod(t, B) / B;
float k = 0.55 + 0.45 * pow(1 - p, 2);
if (seg <= fill) { r = r1 * k; g = g1 * k; b = b1 * k; }
else { r = r2 * 0.1; g = g2 * 0.1; b = b2 * 0.1; }
` },
  { key: 'comets', name: 'Comets', code: `// Three comets per strip, one lap every two beats (bar clip), tails in colour 2.
float B = dur / 4;
float u = fmod(i / n * 3 - t / (B * 2) + 100, 1);
float k = pow(u, 5);
float tail = pow(u, 1.5) * 0.18;
r = r1 * k + r2 * tail;
g = g1 * k + g2 * tail;
b = b1 * k + b2 * tail;
` },
  { key: 'scanner', name: 'Scanner', code: `// A bright line sweeps head to feet and back every bar.
float B = dur / 4;
float u = fmod(t / (B * 4), 1);
float pos = abs(u * 2 - 1) * 255;
float k = clamp(1 - abs(y - pos) / 28, 0, 1);
r = r1 * k + r2 * 0.08;
g = g1 * k + g2 * 0.08;
b = b1 * k + b2 * 0.08;
` },
  { key: 'plasma', name: 'Plasma', code: `// Slow liquid blend of colour 1 and colour 2 over the body.
float v = sin(x / 38.0 + t / 900.0) + sin(y / 30.0 - t / 1300.0) + sin((x + y) / 55.0 + t / 700.0);
float u = (v + 3) / 6;
float k = 0.35 + 0.65 * u;
r = (r1 * u + r2 * (1 - u)) * k;
g = (g1 * u + g2 * (1 - u)) * k;
b = (b1 * u + b2 * (1 - u)) * k;
` },
  { key: 'fire', name: 'Body Fire', code: `// Flames licking up from the shoes; hotter (whiter) low down.
float heat = noise(i + seg * 300, t / 55) * 0.55 + (y / 255) * 0.75 - 0.25;
heat = clamp(heat, 0, 1);
r = 255 * heat;
g = 150 * heat * heat;
b = 40 * heat * heat * heat;
` },
  { key: 'starfield', name: 'Starfield', code: `// Soft stars of colour 1 twinkling over a faint colour 2 sky.
float ph = noise(i + seg * 311, 7);
float w = wave(fmod(t / 1700.0 + ph * 5, 1));
float k = pow(w, 10);
if (noise(i + seg * 97, 3) < 0.55) k = 0;
r = r2 * 0.06 + r1 * k;
g = g2 * 0.06 + g1 * k;
b = b2 * 0.06 + b1 * k;
` },
  { key: 'sparkleBurst', name: 'Sparkle Burst', code: `// Bar clip: a burst of colour 1 sparkles on each beat over whatever is below.
float B = dur / 4;
float p = fmod(t, B) / B;
float v = noise(i + seg * 997, floor(t / B));
if (v > 0.62) {
  float k = pow(1 - p, 2) * (v - 0.62) / 0.38 * 1.6;
  k = clamp(k, 0, 1);
  r = r + (r1 - r) * k; g = g + (g1 - g) * k; b = b + (b1 - b) * k;
}
` },
  { key: 'rippleBeat', name: 'Ripple Beat', code: `// Bar clip: a ring of colour 1 spreads out from the chest on every beat.
float B = dur / 4;
float p = fmod(t, B) / B;
float d = sqrt((x - 128) * (x - 128) + (y - 85) * (y - 85));
float k = clamp(1 - abs(d - p * 260) / 30, 0, 1) * (1 - p * 0.7);
r = r2 * 0.1 + (r1 - r2 * 0.1) * k;
g = g2 * 0.1 + (g1 - g2 * 0.1) * k;
b = b2 * 0.1 + (b1 - b2 * 0.1) * k;
` },
  { key: 'rainbowBeat', name: 'Rainbow Beat', code: `// Bar clip: a rainbow along each strip that jumps colour and flashes on every beat.
float B = dur / 4;
float p = fmod(t, B) / B;
float h = floor(t / B) * 0.137 + i / n * 0.35 + seg * 0.05;
float k = 0.3 + 0.7 * pow(1 - p, 2);
r = hueR(h) * k; g = hueG(h) * k; b = hueB(h) * k;
` },
  { key: 'riser', name: 'Riser Fill', code: `// Build-up: colour 1 fills the body from the feet up over the clip, with sparkles of colour 2 getting faster.
float u = t / dur;
float lit = 0;
if (y > 255 * (1 - u)) lit = 1;
float rate = 3 + 30 * u * u;
float s = noise(i + seg * 131, floor(t / 1000.0 * rate));
float k = lit * (0.35 + 0.65 * u);
r = r1 * k; g = g1 * k; b = b1 * k;
if (s > 0.9 - u * 0.15) { r = r2; g = g2; b = b2; }
` },
  { key: 'strobeBuild', name: 'Strobe Build', code: `// Build-up: colour 1 strobes from 2 to 16 flashes a second over the clip.
float s = t / 1000.0;
float L = dur / 1000.0;
float ph = 2 * s + 7 * s * s / L;
if (fmod(ph, 1) < 0.35) { r = r1; g = g1; b = b1; }
else { r = r2 * 0.05; g = g2 * 0.05; b = b2 * 0.05; }
` },
  { key: 'breath', name: 'Breathing Glow', code: `// Slow breathing, colour 1 at the head blending to colour 2 at the feet; fades in at the start.
float lap = 4000 - speed * 30;
float k = 0.12 + 0.88 * wave(t / lap);
float u = y / 255;
k = k * clamp(t / 3000.0, 0, 1);
r = (r1 * (1 - u) + r2 * u) * k;
g = (g1 * (1 - u) + g2 * u) * k;
b = (b1 * (1 - u) + b2 * u) * k;
` },
  { key: 'gradFlow', name: 'Gradient Flow', code: `// Bands of colour 1 and colour 2 flowing down the body.
float lap = 4000 - speed * 30;
float u = wave(fmod(y / 255 * 1.5 - t / lap + 10, 1));
r = r1 * u + r2 * (1 - u);
g = g1 * u + g2 * (1 - u);
b = b1 * u + b2 * (1 - u);
` },
  { key: 'zipper', name: 'Zipper', code: `// Bar clip: odd and even LEDs swap between colour 1 and colour 2 every half beat.
float B = dur / 4;
float e = floor(t / (B / 2));
float p = fmod(t, B / 2) / (B / 2);
float k = 0.4 + 0.6 * (1 - p);
if (fmod(i + e, 2) < 1) { r = r1 * k; g = g1 * k; b = b1 * k; }
else { r = r2 * k * 0.5; g = g2 * k * 0.5; b = b2 * k * 0.5; }
` },
  { key: 'lightning', name: 'Lightning', code: `// Random lightning strikes of colour 1 on single segments, over a faint colour 2.
float slot = floor(t / 80);
float hit = noise(3, slot);
float which = floor(noise(5, slot) * 8);
r = r2 * 0.07; g = g2 * 0.07; b = b2 * 0.07;
if (hit > 0.8 && which == seg) { r = r1; g = g1; b = b1; }
if (hit > 0.97) { r = r1; g = g1; b = b1; }
` },
  { key: 'snarePair', name: 'Snare Hits', code: `// Bar clip: flashes colour 1 on beats 2 and 4 over whatever is below.
float B = dur / 4;
float beat = floor(t / B);
float p = fmod(t, B) / B;
if (fmod(beat, 2) >= 1) {
  float k = pow(1 - p, 4);
  r = r + (r1 - r) * k; g = g + (g1 - g) * k; b = b + (b1 - b) * k;
}
` },
  { key: 'spiral', name: 'Rainbow Spiral', code: `// Diagonal rainbow bands turning around the body, a lap per bar.
float B = dur / 4;
float h = fmod(x / 255 * 0.6 + y / 255 * 0.8 - t / (B * 4) + 10, 1);
r = hueR(h); g = hueG(h); b = hueB(h);
` },
  { key: 'equalizer', name: 'Equalizer', code: `// Bar clip: each segment jumps to a new level every half beat, like a VU meter; colour 1 low, colour 2 at the top.
float B = dur / 4;
float step = floor(t / (B / 2));
float p = fmod(t, B / 2) / (B / 2);
float lvl = (0.35 + 0.65 * noise(seg, step)) * (1 - p * 0.45);
float u = i / n;
if (u < lvl) {
  float m = u / lvl;
  r = r1 * (1 - m) + r2 * m; g = g1 * (1 - m) + g2 * m; b = b1 * (1 - m) + b2 * m;
} else { r = 0; g = 0; b = 0; }
` },
  { key: 'rain', name: 'Pixel Rain', code: `// Drops of colour 1 falling down the body over a faint colour 2.
float col = floor(x / 18);
float pos = fmod(t / 900.0 + noise(col, 3) * 3, 1) * 320 - 30;
float k = 0;
if (y <= pos) k = clamp(1 - (pos - y) / 70, 0, 1);
r = r2 * 0.06 + r1 * k; g = g2 * 0.06 + g1 * k; b = b2 * 0.06 + b1 * k;
` },
  { key: 'shock', name: 'Shockwave Hit', code: `// One hit: white flash that turns colour 1 and rolls out from the belt, dying away by the clip end.
float p = t / dur;
float d = abs(y - 140);
float front = p * 400;
float k = 0;
if (d < front) k = pow(1 - p, 1.4);
float w = clamp(1 - p * 5, 0, 1);
r = (r1 + (255 - r1) * w) * k;
g = (g1 + (255 - g1) * w) * k;
b = (b1 + (255 - b1) * w) * k;
` },
  { key: 'mirror', name: 'Mirror Wave', code: `// Waves of colour 1 run out from the middle of the body to both sides (bar clip, one wave per beat).
float B = dur / 4;
float k = pow(wave(abs(x - 128) / 128.0 * 1.5 - t / B + 10), 3);
r = r1 * k + r2 * (1 - k) * 0.15;
g = g1 * k + g2 * (1 - k) * 0.15;
b = b1 * k + b2 * (1 - k) * 0.15;
` },
  { key: 'halves', name: 'Swap Halves', code: `// Bar clip: top half colour 1, bottom half colour 2; they swap every two beats with a flash.
float B = dur / 4;
float half = floor(t / (B * 2));
float p = fmod(t, B) / B;
float k = 0.5 + 0.5 * pow(1 - p, 3);
float top = 0;
if (y < 128) top = 1;
if (fmod(half, 2) >= 1) top = 1 - top;
r = (r1 * top + r2 * (1 - top)) * k;
g = (g1 * top + g2 * (1 - top)) * k;
b = (b1 * top + b2 * (1 - top)) * k;
` },
  { key: 'fadeOut', name: 'Final Fade', code: `// The ending: colour 1 dims to black over the clip while the last sparkles of colour 2 die out.
float u = t / dur;
float k = pow(1 - u, 2);
r = r1 * k; g = g1 * k; b = b1 * k;
if (noise(i + seg * 53, floor(t / 90)) > 0.93 + u * 0.07) { r = r2 * (1 - u); g = g2 * (1 - u); b = b2 * (1 - u); }
` },
  { key: 'heartbeat', name: 'Heartbeat', code: `// Bar clip: a double thump of colour 1 on beats 1 and 3, over a faint colour 2.
float B = dur / 4;
float p = fmod(t, B * 2) / (B * 2);
float k = 0;
if (p < 0.12) k = wave(p / 0.24);
else if (p > 0.18 && p < 0.3) k = wave((p - 0.18) / 0.24) * 0.6;
r = r2 * 0.08 + r1 * k; g = g2 * 0.08 + g1 * k; b = b2 * 0.08 + b1 * k;
` },
]
