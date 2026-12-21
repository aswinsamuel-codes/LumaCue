// LumaCue suit 1 segment test: no LumaCue app, no Wi-Fi, no show. Flash it and watch.
//
// Every strip is tested in turn, on its own GPIO pin:
//   1. a red dot runs from the first LED to the last  (shows the strip's direction and every LED)
//   2. the whole strip green, then blue                (shows each colour channel works)
//   3. off, and on to the next segment
// After all 8: every segment white (dim) for 3 s, then a rainbow, then it starts again.
//
// Serial Monitor at 115200 says which segment is on. Type a number to hold one segment:
//   1-8 = light only that segment (steady white)    0 = back to the automatic test
//
// Wiring as on suit 1 (Belt on GPIO 13 since 8 Dec 2026). The gloves are not wired yet, so not tested.
// Current is capped at 1 A (5 V) like the show firmware, so a power bank is fine.

#include <FastLED.h>

struct Segment { const char *name; uint16_t count; uint8_t pin; CRGB *leds; };

CRGB hat[63], bodyL[148], bodyR[146], belt[58], legL[106], legR[105], shoeL[34], shoeR[36];

Segment segs[] = {
  { "Hat",        63,  16, hat   },
  { "Body left",  148, 18, bodyL },
  { "Body right", 146, 17, bodyR },
  { "Belt",       58,  13, belt  },
  { "Leg left",   106, 19, legL  },
  { "Leg right",  105, 23, legR  },
  { "Shoe left",  34,  27, shoeL },
  { "Shoe right", 36,  12, shoeR },
};
const uint8_t N = sizeof(segs) / sizeof(segs[0]);

int held = -1;  // segment held from the Serial Monitor, -1 = automatic test

void allOff() { for (uint8_t s = 0; s < N; s++) fill_solid(segs[s].leds, segs[s].count, CRGB::Black); }

// Waits while still reading the Serial Monitor; returns true if the user picked something.
bool pause(uint32_t ms) {
  uint32_t end = millis() + ms;
  while (millis() < end) {
    if (Serial.available()) {
      char c = Serial.read();
      if (c >= '1' && c <= '0' + N) { held = c - '1'; return true; }
      if (c == '0') { held = -1; return true; }
    }
    delay(2);
  }
  return false;
}

void hold(uint8_t s) {
  allOff();
  fill_solid(segs[s].leds, segs[s].count, CRGB(90, 90, 90));
  FastLED.show();
  Serial.printf("Holding %u: %s, %u LEDs, GPIO %u (type 0 for the automatic test)\n", s + 1, segs[s].name, segs[s].count, segs[s].pin);
  while (held == (int)s) pause(100);
}

void testSegment(uint8_t s) {
  Segment &g = segs[s];
  Serial.printf("Segment %u/%u: %s, %u LEDs, GPIO %u\n", s + 1, N, g.name, g.count, g.pin);
  allOff();
  for (uint16_t i = 0; i < g.count; i++) {            // red dot, first LED to last
    if (i) g.leds[i - 1] = CRGB(40, 0, 0);
    g.leds[i] = CRGB::Red;
    FastLED.show();
    if (pause(12)) return;
  }
  fill_solid(g.leds, g.count, CRGB::Green); FastLED.show(); if (pause(700)) return;
  fill_solid(g.leds, g.count, CRGB::Blue);  FastLED.show(); if (pause(700)) return;
  allOff(); FastLED.show(); pause(250);
}

void setup() {
  Serial.begin(115200);
  delay(300);
  FastLED.addLeds<WS2812B, 16, GRB>(hat, 63);
  FastLED.addLeds<WS2812B, 18, GRB>(bodyL, 148);
  FastLED.addLeds<WS2812B, 17, GRB>(bodyR, 146);
  FastLED.addLeds<WS2812B, 13, GRB>(belt, 58);
  FastLED.addLeds<WS2812B, 19, GRB>(legL, 106);
  FastLED.addLeds<WS2812B, 23, GRB>(legR, 105);
  FastLED.addLeds<WS2812B, 27, GRB>(shoeL, 34);
  FastLED.addLeds<WS2812B, 12, GRB>(shoeR, 36);
  FastLED.setMaxPowerInVoltsAndMilliamps(5, 1000);
  FastLED.setBrightness(80);
  allOff(); FastLED.show();
  Serial.println("\nLumaCue suit 1 segment test: 8 segments, 696 LEDs. Type 1-8 to hold a segment, 0 for the automatic test.");
}

void loop() {
  if (held >= 0) { hold(held); return; }
  for (uint8_t s = 0; s < N && held < 0; s++) testSegment(s);
  if (held >= 0) return;

  Serial.println("All segments: white");
  for (uint8_t s = 0; s < N; s++) fill_solid(segs[s].leds, segs[s].count, CRGB(70, 70, 70));
  FastLED.show();
  if (pause(3000)) return;

  Serial.println("All segments: rainbow");
  for (uint16_t f = 0; f < 300 && held < 0; f++) {
    for (uint8_t s = 0; s < N; s++) fill_rainbow(segs[s].leds, segs[s].count, f * 3 + s * 32, 255 / segs[s].count + 1);
    FastLED.show();
    pause(15);
  }
  allOff(); FastLED.show();
  Serial.println("Test done, starting again.\n");
  pause(800);
}
