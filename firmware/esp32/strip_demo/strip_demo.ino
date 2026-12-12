// LumaCue strip demo: solid colours and animations, looping until the ESP32 is unplugged.
// No LumaCue app, no Wi-Fi. For checking new strips and new suits on the bench.
//
// The same picture goes to every pin a LumaCue suit uses, so a strip lights wherever it is wired:
//   GPIO 16, 18, 17, 13, 19, 23, 27, 12 (suit 1's segments) and 4, 5 (planned for the gloves).
// Up to 150 LEDs per pin; a shorter strip simply ignores the rest.
// Current is capped at 1 A (5 V), so a USB power bank is fine. Serial Monitor at 115200 names each effect.

#include <FastLED.h>

const uint16_t PER_PIN = 150;           // per pin
CRGB leds[PER_PIN];                     // one picture, sent to every pin

const uint32_t EFFECT_MS = 6000;     // each effect plays this long

void setup() {
  Serial.begin(115200);
  FastLED.addLeds<WS2812B, 16, GRB>(leds, PER_PIN);
  FastLED.addLeds<WS2812B, 18, GRB>(leds, PER_PIN);
  FastLED.addLeds<WS2812B, 17, GRB>(leds, PER_PIN);
  FastLED.addLeds<WS2812B, 13, GRB>(leds, PER_PIN);
  FastLED.addLeds<WS2812B, 19, GRB>(leds, PER_PIN);
  FastLED.addLeds<WS2812B, 23, GRB>(leds, PER_PIN);
  FastLED.addLeds<WS2812B, 27, GRB>(leds, PER_PIN);
  FastLED.addLeds<WS2812B, 12, GRB>(leds, PER_PIN);
  FastLED.addLeds<WS2812B, 4, GRB>(leds, PER_PIN);
  FastLED.addLeds<WS2812B, 5, GRB>(leds, PER_PIN);
  FastLED.setMaxPowerInVoltsAndMilliamps(5, 1000);
  FastLED.setBrightness(90);
  FastLED.clear(true);
  Serial.println("\nLumaCue strip demo: colours and animations on GPIO 16 18 17 13 19 23 27 12 4 5, looping.");
}

// ---- effects: each draws one frame for time t (ms since the effect started) ----
void solid(CRGB c, uint32_t)      { fill_solid(leds, PER_PIN, c); }
void rainbow(uint32_t t)          { fill_rainbow(leds, PER_PIN, t / 8, 4); }
void breathe(uint32_t t)          { fill_solid(leds, PER_PIN, CHSV(160, 255, quadwave8(t / 6))); }
void wipe(uint32_t t) {           // colour wipe: red, green, blue filling the strip in turn
  uint16_t pos = (t / 12) % (PER_PIN * 3);
  CRGB c = pos < PER_PIN ? CRGB::Red : pos < PER_PIN * 2 ? CRGB::Green : CRGB::Blue;
  for (uint16_t i = 0; i < PER_PIN; i++) if (i <= pos % PER_PIN) leds[i] = c;
}
void chase(uint32_t t) {          // theatre chase, every third LED, changing colour
  uint8_t step = (t / 90) % 3;
  for (uint16_t i = 0; i < PER_PIN; i++) leds[i] = (i % 3 == step) ? CRGB(CHSV(t / 20, 255, 255)) : CRGB::Black;
}
void comet(uint32_t t) {          // bright head with a fading tail, bouncing end to end
  fadeToBlackBy(leds, PER_PIN, 40);
  uint16_t span = PER_PIN * 2 - 2;
  uint16_t p = (t / 6) % span;
  leds[p < PER_PIN ? p : span - p] = CRGB(255, 120, 20);
}
void sparkle(uint32_t) {          // random white twinkles on a dim blue
  fadeToBlackBy(leds, PER_PIN, 30);
  for (uint16_t i = 0; i < PER_PIN; i++) if (!leds[i]) leds[i] = CRGB(0, 0, 12);
  for (uint8_t k = 0; k < 3; k++) leds[random16(PER_PIN)] = CRGB::White;
}
void fire(uint32_t t) {           // flickering warm colours
  for (uint16_t i = 0; i < PER_PIN; i++) {
    uint8_t heat = qsub8(inoise8(i * 40, t / 2), 40);
    leds[i] = HeatColor(scale8(heat, 240));
  }
}
void police(uint32_t t) {         // red / blue halves flashing
  bool a = (t / 120) % 2;
  for (uint16_t i = 0; i < PER_PIN; i++) leds[i] = ((i < PER_PIN / 2) == a) ? CRGB::Red : CRGB::Blue;
}
void hueCycle(uint32_t t)         { fill_solid(leds, PER_PIN, CHSV(t / 15, 255, 255)); }

struct Effect { const char *name; void (*draw)(uint32_t); };
void red(uint32_t t)     { solid(CRGB::Red, t); }
void green(uint32_t t)   { solid(CRGB::Green, t); }
void blue(uint32_t t)    { solid(CRGB::Blue, t); }
void white(uint32_t t)   { solid(CRGB(160, 160, 160), t); }
void yellow(uint32_t t)  { solid(CRGB(255, 170, 0), t); }
void purple(uint32_t t)  { solid(CRGB(150, 0, 255), t); }
void cyan(uint32_t t)    { solid(CRGB::Cyan, t); }
void pink(uint32_t t)    { solid(CRGB(255, 20, 120), t); }

Effect effects[] = {
  { "solid red", red }, { "solid green", green }, { "solid blue", blue }, { "solid white", white },
  { "solid yellow", yellow }, { "solid purple", purple }, { "solid cyan", cyan }, { "solid pink", pink },
  { "rainbow", rainbow }, { "colour wipe", wipe }, { "theatre chase", chase }, { "comet", comet },
  { "breathing blue", breathe }, { "sparkle", sparkle }, { "fire", fire }, { "police", police },
  { "colour cycle", hueCycle },
};
const uint8_t COUNT = sizeof(effects) / sizeof(effects[0]);

void loop() {
  static uint8_t current = 255;
  static uint32_t started = 0;
  uint32_t now = millis();
  if (current == 255 || now - started >= EFFECT_MS) {
    current = (current + 1) % COUNT;
    started = now;
    FastLED.clear();
    Serial.printf("%2u/%u %s\n", current + 1, COUNT, effects[current].name);
  }
  effects[current].draw(now - started);
  FastLED.show();
  delay(16);  // about 60 frames a second
}
