// LumaCue costume — ESP32 + WS2812B strips, Wi-Fi router (UDP) or ESP-NOW radio.
// Powered by Aswin Samuel.
//
// UNTESTED ON HARDWARE: written before the ESP32 boards arrived
// (see ../README.md). Same show format, effects and sync rules as the bench costume
// (firmware/bench_sync_test/test_costume), so LumaCue's preview, exporter and
// simulator apply as they are. Only the radio (ESP-NOW instead of NRF24) and
// the board differ.
//
// Two ways to receive the show commands (LINK_MODE below, set by LumaCue's download):
//   LINK_WIFI   the costume joins the show's Wi-Fi router and LumaCue (desktop app)
//               sends ARM / START / time beacons / BLACKOUT straight to it by UDP.
//               No base station. The costume says hello every second so Show Mode
//               lists it as online.
//   LINK_ESPNOW an ESP32 base station on the laptop's USB broadcasts them (no router).
// Either way the link only starts the show and sends time beacons; if it drops,
// the show keeps playing on the local clock. A costume that powers up mid-show
// joins from the next beacon.
//
// Serial Monitor at 115200 shows START / late join, the clock error at every
// beacon (drift measurement), dropped packets and link loss.
//
// Board: "ESP32 Dev Module" (arduino-esp32 core 2.x or 3.x). Library: FastLED.

#include <WiFi.h>
#include <esp_now.h>
#include <esp_wifi.h>
#include <esp_mac.h>
#include <FastLED.h>
// LED output driver. 1 (default): I2S1 with DMA, every strip in one parallel stream, so
// CPU interrupts (Wi-Fi) can't disturb the LED timing; ran smoother on suit 1 (7 Dec 2026).
// 0: RMT, one hardware channel per strip. Same frame time either way (~12 ms for 696 LEDs
// on 8 strips: encoding on the CPU dominates).
#ifndef LED_OUTPUT_I2S
#define LED_OUTPUT_I2S 1
#endif
// FastLED 3.10.8 (and nearby 3.10.x releases) leak memory on every frame when a
// costume has more strips than the ESP32 has RMT channels (8): the board runs out
// of memory and restarts after about half a minute of animation. Fixed in 3.10.10.
#if defined(FASTLED_VERSION) && FASTLED_VERSION >= 3010000 && FASTLED_VERSION < 3010010
#error "Update the FastLED library to 3.10.10 or newer (Library Manager): this version leaks memory on the ESP32 with more than 8 strips."
#endif
#include "lumacue_protocol.h"

// ---- Link (written by LumaCue's firmware download) ----
#define LINK_ESPNOW 1
#define LINK_WIFI   2
// LINK begin
#define LINK_MODE LINK_WIFI
const char* const WIFI_SSID     = "LumaCue";  // the show's Wi-Fi router
const char* const WIFI_PASSWORD = "";
const uint8_t     DANCER_ID     = 1;          // shown in Show Mode
const uint8_t     NUM_DANCERS   = 1;          // dancers in the show (multi-costume animations)
// LINK end
#if LINK_MODE == LINK_WIFI
  #include <AsyncUDP.h>
  #include <ArduinoOTA.h>
#endif

#define MODE_5MM   1
#define MODE_STRIP 2
#define OUTPUT_MODE MODE_STRIP  // the ESP32 costume drives a WS2812B strip
#if OUTPUT_MODE != MODE_STRIP
  #error "The ESP32 costume supports the WS2812B strip only (MODE_STRIP)"
#endif

// ---- Settings (SHOW_ID and SHOW_LENGTH_MS must match the base station) ----
const uint8_t  SHOW_ID           = 1;
const uint32_t SHOW_LENGTH_MS    = 30000;
const uint8_t  RADIO_LATENCY_MS  = LINK_MODE == LINK_WIFI ? 3 : 1;  // air time + processing, estimate (router hop on Wi-Fi)
const uint16_t SNAP_MS           = 20;    // clock error above this: jump; below: ease in
const uint16_t LINK_LOST_MS      = 2000;  // no packets for this long while running = link lost
#if LINK_MODE == LINK_WIFI
// Wi-Fi transmit power. Lower = smaller current spikes, so fewer brownout restarts on a power
// bank, at a little less range: 11 dBm is what the suit tester uses next to a phone hotspot.
// The ESP32's maximum is WIFI_POWER_19_5dBm.
const wifi_power_t WIFI_TX_POWER = WIFI_POWER_11dBm;
#endif

// ---- Strip segments ----
// One zone per costume segment (left leg, right glove, hat ...), in the order of
// LumaCue's Costume Setup. LumaCue's firmware download writes this block from
// Costume Setup: the LED count and GPIO data pin of every segment, so nothing
// is hard-coded by hand. Segments on the same pin are one strip, chained in
// this order. Each data pin goes via ~330 ohm to its strip's DIN (3.3 V logic:
// see README about level shifting). Up to 16 segments.
// SEGMENTS begin
constexpr uint8_t  NUM_ZONES = 3;
constexpr uint16_t ZONE_LEDS[NUM_ZONES] = { 20, 20, 20 };
constexpr uint8_t  ZONE_PINS[NUM_ZONES] = { 5, 5, 5 };
const char* const  ZONE_NAMES[NUM_ZONES] = { "Zone A", "Zone B", "Zone C" };
constexpr uint16_t NUM_PIXELS = 60;  // 1 m of 60 LED/m
// One FastLED strip per data pin: pin, first pixel, LED count.
#define ADD_LED_STRIPS() \
  FastLED.addLeds<WS2812B, 5, GRB>(leds(), 0, 60);
// SEGMENTS end
const uint8_t  BRIGHTNESS     = 64;   // 0-255 (64 = 25 %); LumaCue sets it from the brightness cap
const uint16_t MAX_MILLIAMPS  = 15000; // FastLED scales brightness down to stay under this (suit battery limit; the team's 5 V supply is rated 15 A, 14 Dec 2026)
// LED positions on the body (x, y 0-255) for the canvas effects, in strip
// order. LumaCue's firmware download fills these in from Costume Setup.
// PIX_POS strip begin
const uint8_t PIX_POS[NUM_PIXELS][2] PROGMEM = {
  {84, 61}, {78, 69}, {73, 77}, {67, 84}, {62, 92}, {56, 100}, {51, 108}, {47, 115},
  {42, 123}, {38, 131}, {171, 61}, {177, 69}, {182, 77}, {188, 84}, {193, 92}, {199, 100},
  {204, 108}, {208, 115}, {213, 123}, {217, 131}, {96, 61}, {99, 66}, {103, 70}, {106, 75},
  {109, 79}, {113, 84}, {116, 88}, {119, 93}, {123, 98}, {126, 102}, {129, 102}, {132, 98},
  {136, 93}, {139, 88}, {142, 84}, {146, 79}, {149, 75}, {152, 70}, {156, 66}, {159, 61},
  {111, 148}, {110, 158}, {108, 168}, {107, 178}, {105, 188}, {104, 197}, {103, 207}, {102, 217},
  {101, 227}, {100, 237}, {144, 148}, {145, 158}, {147, 168}, {148, 178}, {150, 188}, {151, 197},
  {152, 207}, {153, 217}, {154, 227}, {155, 237},
};
// PIX_POS strip end

// ---- Show data (same format as the bench costume) ----
enum Effect : uint8_t { FX_OFF, FX_SOLID, FX_FLASH, FX_CHASE, FX_RISE, FX_SWEEP, FX_RIPPLE, FX_CUSTOM };
const uint16_t ZA = 1 << 0,  ZB = 1 << 1,  ZC = 1 << 2,  ZD = 1 << 3,  ZE = 1 << 4,  ZF = 1 << 5,  ZG = 1 << 6,  ZH = 1 << 7,
               ZI = 1 << 8,  ZJ = 1 << 9,  ZK = 1 << 10, ZL = 1 << 11, ZM = 1 << 12, ZN = 1 << 13, ZO = 1 << 14, ZP = 1 << 15;
const uint16_t ZALL = (uint16_t)((1UL << NUM_ZONES) - 1);
static_assert(NUM_ZONES >= 1 && NUM_ZONES <= 16, "1 to 16 segments");

struct Cue {
  uint32_t startMs;
  uint16_t durationMs;
  uint16_t zoneMask;  // bit n = zone n (ZA, ZB ...)
  uint8_t  effect;
  uint8_t  r, g, b;
  uint16_t param;  // FLASH: period ms (50 % duty, from the cue's start). CHASE, RISE, SWEEP, RIPPLE: ms per lap. CUSTOM: ANIM_ARGS row.
};

// Settings of one FX_CUSTOM cue (ANIM_ARGS below). Defined before any function: the
// Arduino tool puts function declarations above the first function.
struct AnimArgs {
  uint8_t  anim;        // which animation
  uint8_t  r2, g2, b2;  // colour 2 (colour 1 is the cue's r, g, b)
  uint8_t  speed;       // 0-100
  uint32_t offsetMs;    // where this cue starts within its clip (long clips are split)
  uint32_t clipMs;      // the whole clip's length
};

// Everything from here on (animations, rendering) is compiled for speed, not size:
// the custom animations do floating-point maths for every LED, every frame.
#pragma GCC optimize("O2")

// Custom animations (FX_CUSTOM): the code written in LumaCue's Animations dialog,
// one function per animation. LumaCue's firmware download fills both blocks.
// ANIMS begin
const uint8_t NUM_ANIMS = 0;
void runAnim(uint8_t which, float i, float n, float seg, float t, float dur, float x, float y, float speed,
             float r1, float g1, float b1, float r2, float g2, float b2, float& r, float& g, float& b) {}
// True for an animation that lights a whole segment one colour (its code doesn't use
// i, x or y and doesn't read the colour already there): worked out once per segment.
bool animUniform(uint8_t which) { return false; }
// ANIMS end
// ANIM_ARGS begin
const AnimArgs ANIM_ARGS[] PROGMEM = { { 0, 0, 0, 0, 0, 0, 0 } };
// ANIM_ARGS end

// Demo show 1. Later cues win where they overlap.
const Cue SHOW[] PROGMEM = {
  {     0,  2000, ZALL, FX_OFF,     0,   0, 0,    0 },
  {  2000,  4000, ZALL, FX_SOLID, 255,   0, 0,    0 },  // all red
  {  6000,  4000, ZA,   FX_SOLID, 255,   0, 0,    0 },  // A red
  {  6000,  4000, ZB,   FX_SOLID,   0, 255, 0,    0 },  // B green
  {  6000,  4000, ZC,   FX_SOLID, 255, 160, 0,    0 },  // C yellow
  { 10000, 10000, ZALL, FX_FLASH, 255, 160, 0, 1000 },  // SYNC SECTION: 1 Hz, starts on a whole second so it's in phase with the base ref LED
  { 20000,  6000, ZALL, FX_CHASE,   0, 255, 0,  900 },  // green chase
  { 26000,  2000, ZALL, FX_FLASH, 255,   0, 0,  250 },  // fast red flash
  // 28000-30000 dark, then the show ends
};
const uint16_t NUM_CUES = sizeof(SHOW) / sizeof(SHOW[0]);  // uint16: LumaCue exports can exceed 255 cues

// ---- State ----
enum State : uint8_t { ST_IDLE, ST_ARMED, ST_RUNNING, ST_DONE };
State    state            = ST_IDLE;
uint8_t  runId            = 0;
uint32_t showStartMillis  = 0;
uint32_t lastPacketMillis = 0;
uint32_t armBlinkUntil    = 0;
bool     linkLost         = false;
bool     haveSeq          = false;
uint8_t  lastSeq          = 0;
uint32_t packetsRx        = 0;
uint32_t packetsDropped   = 0;

struct Px { uint8_t r, g, b; };  // same layout as FastLED's CRGB
Px pixels[NUM_PIXELS];
CRGB* leds() { return reinterpret_cast<CRGB*>(pixels); }
uint8_t ZONE_OF[NUM_PIXELS];  // zone of every pixel, filled by buildZoneTable()
uint16_t ZONE_FIRST[NUM_ZONES];  // first pixel of every zone
uint16_t lastFrameHash = 0xFFFF;

#if LINK_MODE == LINK_WIFI
// ---- Live preview: Show Studio sends the LED colours to show now (PKT_FRAME) ----
const uint16_t LIVE_TIMEOUT_MS = 1500;  // no frame for this long: back to the stored show (dark)
Px liveBuf[NUM_PIXELS];
volatile bool     liveOn   = false;
volatile uint32_t liveAtMs = 0;
portMUX_TYPE liveMux = portMUX_INITIALIZER_UNLOCKED;

// Runs in the network task: copy the chunk and return.
void onLiveFrame(const uint8_t* d, size_t len) {
  if (len < LUMACUE_FRAME_HEADER || d[0] != LUMACUE_MAGIC || d[1] != LUMACUE_PROTO_VERSION || d[3] != DANCER_ID) return;
  uint16_t start = d[6] | (d[7] << 8), count = d[8] | (d[9] << 8);
  if (len != LUMACUE_FRAME_HEADER + (size_t)count * 3) return;
  if (d[5] & LUMACUE_FRAME_FLAG_END) { liveOn = false; return; }
  if (start >= NUM_PIXELS) return;
  if (start + count > NUM_PIXELS) count = NUM_PIXELS - start;  // costume has fewer LEDs than the app thinks
  portENTER_CRITICAL(&liveMux);
  memcpy(&liveBuf[start], d + LUMACUE_FRAME_HEADER, (size_t)count * 3);
  portEXIT_CRITICAL(&liveMux);
  liveAtMs = millis();
  liveOn = true;
}
#endif

// ---- Rendering (same rules as test_costume.ino; LumaCue's lib/show/bench.ts ports them) ----
void buildZoneTable() {
  uint16_t i = 0;
  for (uint8_t z = 0; z < NUM_ZONES; z++) {
    ZONE_FIRST[z] = i;
    for (uint16_t k = 0; k < ZONE_LEDS[z] && i < NUM_PIXELS; k++) ZONE_OF[i++] = z;
  }
  while (i < NUM_PIXELS) ZONE_OF[i++] = NUM_ZONES - 1;
}

uint8_t zoneOf(uint16_t i) { return ZONE_OF[i]; }

bool inMask(uint16_t i, uint16_t mask) { return mask & (1 << zoneOf(i)); }

// Canvas effects (RISE / SWEEP / RIPPLE): where the band is, by each LED's
// position on the body (PIX_POS, 0-255: x left -> right, y top -> bottom).
// Same maths as LumaCue's lib/show/canvas.ts.
const int16_t BAND_W = 48;

uint8_t canvasCoord(uint8_t fx, uint16_t i) {
  uint8_t x = pgm_read_byte(&PIX_POS[i][0]);
  uint8_t y = pgm_read_byte(&PIX_POS[i][1]);
  if (fx == FX_RISE) return 255 - y;
  if (fx == FX_SWEEP) return x;
  uint16_t d = (x > 128 ? x - 128 : 128 - x) + (y > 90 ? y - 90 : 90 - y);  // RIPPLE: distance from the chest
  return d > 255 ? 255 : d;
}

// FX_CUSTOM: the animation's code sets every pixel of the cue's zones, starting
// from the colour already there. Same inputs as LumaCue's preview (lib/show/bench.ts).
// Clamped like the preview (NaN gives 0).
inline uint8_t clampPx(float v) { return v > 0 ? (v < 255 ? (uint8_t)v : 255) : 0; }

// Per-LED animations are split between the two cores: the render task (core 1) does the
// first half of the cue's LEDs while animHelperTask (core 0) does the second half.
TaskHandle_t animHelper = nullptr, animWaiter = nullptr;
struct AnimJob { const Cue* c; const AnimArgs* a; float tl; uint16_t lo, hi; };
AnimJob animJob;

void animPixels(const Cue& c, const AnimArgs& a, float tl, uint16_t lo, uint16_t hi) {
  float dur = (float)a.clipMs, speed = (float)a.speed;
  for (uint16_t i = lo; i < hi; i++) {
    if (!inMask(i, c.zoneMask)) continue;
    uint8_t z = zoneOf(i);
    float r = pixels[i].r, g = pixels[i].g, b = pixels[i].b;
    runAnim(a.anim, (float)(i - ZONE_FIRST[z]), (float)ZONE_LEDS[z], (float)z, tl, dur,
            (float)pgm_read_byte(&PIX_POS[i][0]), (float)pgm_read_byte(&PIX_POS[i][1]), speed,
            c.r, c.g, c.b, a.r2, a.g2, a.b2, r, g, b);
    pixels[i].r = clampPx(r);
    pixels[i].g = clampPx(g);
    pixels[i].b = clampPx(b);
  }
}

void animHelperTask(void*) {
  for (;;) {
    ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
    animPixels(*animJob.c, *animJob.a, animJob.tl, animJob.lo, animJob.hi);
    xTaskNotifyGive(animWaiter);
  }
}

void applyCustom(const Cue& c, uint32_t t) {
  AnimArgs a;
  memcpy_P(&a, &ANIM_ARGS[c.param], sizeof(AnimArgs));
  if (a.anim >= NUM_ANIMS) return;
  float tl = (float)(t - c.startMs + a.offsetMs);
  if (animUniform(a.anim)) {
    for (uint8_t z = 0; z < NUM_ZONES; z++) {
      if (!(c.zoneMask & (1 << z))) continue;
      uint16_t first = ZONE_FIRST[z];
      uint16_t end = z == NUM_ZONES - 1 ? NUM_PIXELS : first + ZONE_LEDS[z];
      if (end > NUM_PIXELS) end = NUM_PIXELS;
      // Once for the whole segment. The code never reads r, g, b, so a channel still
      // holding KEEP after the run wasn't set: those LEDs keep their colour.
      const float KEEP = -1.0e30f;
      float r = KEEP, g = KEEP, b = KEEP;
      runAnim(a.anim, 0, (float)ZONE_LEDS[z], (float)z, tl, (float)a.clipMs, 0, 0, (float)a.speed,
              c.r, c.g, c.b, a.r2, a.g2, a.b2, r, g, b);
      bool setR = r != KEEP, setG = g != KEEP, setB = b != KEEP;
      uint8_t vr = clampPx(r), vg = clampPx(g), vb = clampPx(b);
      for (uint16_t i = first; i < end; i++) {
        if (setR) pixels[i].r = vr;
        if (setG) pixels[i].g = vg;
        if (setB) pixels[i].b = vb;
      }
    }
    return;
  }
  if (!animHelper) { animPixels(c, a, tl, 0, NUM_PIXELS); return; }
  // Split where half of the cue's LEDs are done.
  uint16_t count = 0;
  for (uint16_t i = 0; i < NUM_PIXELS; i++) if (inMask(i, c.zoneMask)) count++;
  uint16_t mid = 0;
  for (uint16_t seen = 0; mid < NUM_PIXELS && seen < count / 2; mid++) if (inMask(mid, c.zoneMask)) seen++;
  animWaiter = xTaskGetCurrentTaskHandle();
  animJob = { &c, &a, tl, mid, NUM_PIXELS };
  xTaskNotifyGive(animHelper);
  animPixels(c, a, tl, 0, mid);
  ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
}

void applyCue(const Cue& c, uint32_t t) {
  if (c.effect == FX_CUSTOM) { applyCustom(c, t); return; }
  Px col = { c.r, c.g, c.b };
  Px off = { 0, 0, 0 };

  if (c.effect == FX_OFF || c.effect == FX_SOLID || c.effect == FX_FLASH) {
    // FLASH phase counts from the cue's start, like the LumaCue preview.
    bool lit = c.effect == FX_SOLID ||
               (c.effect == FX_FLASH && c.param && ((t - c.startMs) % c.param) < c.param / 2);
    for (uint16_t i = 0; i < NUM_PIXELS; i++)
      if (inMask(i, c.zoneMask)) pixels[i] = lit ? col : off;
    return;
  }

  if (c.effect == FX_RISE || c.effect == FX_SWEEP || c.effect == FX_RIPPLE) {
    // A soft band crosses the costume once per lap (param ms) and blends over the pixel.
    if (!c.param) return;
    int16_t centre = -BAND_W + (int16_t)((uint32_t)((t - c.startMs) % c.param) * (255 + 2 * BAND_W) / c.param);
    for (uint16_t i = 0; i < NUM_PIXELS; i++) {
      if (!inMask(i, c.zoneMask)) continue;
      int16_t d = (int16_t)canvasCoord(c.effect, i) - centre;
      if (d < 0) d = -d;
      if (d >= BAND_W) continue;
      int32_t k = 255 - (int32_t)d * 255 / BAND_W;
      pixels[i].r += (int32_t)((int16_t)c.r - pixels[i].r) * k / 255;
      pixels[i].g += (int32_t)((int16_t)c.g - pixels[i].g) * k / 255;
      pixels[i].b += (int32_t)((int16_t)c.b - pixels[i].b) * k / 255;
    }
    return;
  }

  // FX_CHASE: a short lit segment runs over the cue's pixels once per lap.
  uint16_t count = 0;
  for (uint16_t i = 0; i < NUM_PIXELS; i++) if (inMask(i, c.zoneMask)) count++;
  if (!count || !c.param) return;
  uint16_t head = (uint32_t)((t - c.startMs) % c.param) * count / c.param;
  uint16_t tail = count >= 10 ? count / 10 : 1;
  uint16_t k = 0;
  for (uint16_t i = 0; i < NUM_PIXELS; i++) {
    if (!inMask(i, c.zoneMask)) continue;
    pixels[i] = ((head + count - k) % count) < tail ? col : off;
    k++;
  }
}

void render() {
  memset(pixels, 0, sizeof(pixels));

  if (state == ST_RUNNING) {
    uint32_t t = millis() - showStartMillis;
    Cue c;
    for (uint16_t n = 0; n < NUM_CUES; n++) {
      memcpy_P(&c, &SHOW[n], sizeof(Cue));
      if (t >= c.startMs && t < c.startMs + c.durationMs) applyCue(c, t);
    }
  } else if (state == ST_ARMED && millis() < armBlinkUntil && (armBlinkUntil - millis()) / 200 % 2) {
    // Armed: every zone blinks amber 3 times (1.2 s), so the whole costume shows it got ARM.
    for (uint16_t i = 0; i < NUM_PIXELS; i++) pixels[i] = { 160, 100, 0 };
  }
}

void output() {
  // Only push to the LEDs when the frame changed.
  uint16_t h = 7;
  const uint8_t* p = (const uint8_t*)pixels;
  for (uint16_t i = 0; i < sizeof(pixels); i++) h = h * 31 + p[i];
  if (h == lastFrameHash) return;
  lastFrameHash = h;
  FastLED.show();
}

// ---- Radio: ESP-NOW callback runs on the Wi-Fi task, so it only queues packets ----
const uint8_t QUEUE_LEN = 16;
Packet queue[QUEUE_LEN];
volatile uint8_t qHead = 0, qTail = 0;
portMUX_TYPE qMux = portMUX_INITIALIZER_UNLOCKED;

void enqueue(const uint8_t* data, int len) {
  if (len != (int)sizeof(Packet)) return;
  portENTER_CRITICAL(&qMux);
  uint8_t next = (qHead + 1) % QUEUE_LEN;
  if (next != qTail) { memcpy(&queue[qHead], data, sizeof(Packet)); qHead = next; }
  portEXIT_CRITICAL(&qMux);
}

bool dequeue(Packet& p) {
  bool got = false;
  portENTER_CRITICAL(&qMux);
  if (qTail != qHead) { p = queue[qTail]; qTail = (qTail + 1) % QUEUE_LEN; got = true; }
  portEXIT_CRITICAL(&qMux);
  return got;
}

#if LINK_MODE == LINK_ESPNOW
#if ESP_ARDUINO_VERSION_MAJOR >= 3
void onRecv(const esp_now_recv_info_t* info, const uint8_t* data, int len) { (void)info; enqueue(data, len); }
#else
void onRecv(const uint8_t* mac, const uint8_t* data, int len) { (void)mac; enqueue(data, len); }
#endif
#endif

#if LINK_MODE == LINK_WIFI
// ---- Wi-Fi router link: UDP from LumaCue, hello back every second ----
AsyncUDP  udp;
IPAddress appIp;            // LumaCue's address, learned from its first packet
bool      haveAppIp = false;
uint32_t  lastHelloMs = 0;
bool      wifiUp = false;
volatile uint8_t wifiLastReason = 0;
char      wifiJoinSsid[33];        // the name we join: WIFI_SSID, or the visible network that matches it apart from spaces/capitals
volatile bool wifiNotFound = false;  // the last join said "no network with that name"
bool      wifiScanning = false;
uint32_t  wifiLookupMs = 0;

// Phone hotspots often have a trailing space or different capitals in their name.
bool sameWifiName(const char* want, String seen) {
  String w(want); w.trim(); seen.trim();
  return w.length() && w.equalsIgnoreCase(seen);
}  // why the last join attempt failed (esp_wifi reason code), 0 = none yet

// Plain words for the join failures you actually see with a phone hotspot or router.
const __FlashStringHelper* wifiReasonText(uint8_t r) {
  switch (r) {
    case 2: case 15: case 204: case 205: return F("wrong password (or WPA3-only hotspot)");
    case 201: return F("network not found: wrong name, hotspot off, or 5 GHz only");
    case 202: return F("authentication failed: check the password");
    case 203: return F("association failed: hotspot full or blocking new devices");
    case 200: return F("beacon timeout: signal too weak");
    case 8: return F("left the network");
    default: return F("see esp_wifi reason codes");
  }
}

void startWifi() {
  WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t info) {
    static uint32_t lastLogMs = 0;
    uint8_t r = info.wifi_sta_disconnected.reason;
    if (r != wifiLastReason && millis() - lastLogMs > 10000) { lastLogMs = millis(); Serial.print(F("Wi-Fi: not joined, reason ")); Serial.print(r); Serial.print(F(": ")); Serial.println(wifiReasonText(r)); }
    wifiLastReason = r;
    if (r == 201) wifiNotFound = true;  // other reasons (e.g. 36) follow it; keep the flag until we have looked
  }, ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  strncpy(wifiJoinSsid, WIFI_SSID, sizeof(wifiJoinSsid) - 1);
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);  // no modem sleep: packets arrive at once, not at the router's next DTIM beacon
  WiFi.setAutoReconnect(true);
  WiFi.begin(wifiJoinSsid, WIFI_PASSWORD);
  WiFi.setTxPower(WIFI_TX_POWER);
  Serial.print(F("Wi-Fi: joining \"")); Serial.print(wifiJoinSsid); Serial.println(F("\""));
  if (udp.listen(LUMACUE_COSTUME_PORT)) {
    udp.onPacket([](AsyncUDPPacket& pkt) {
      // Runs in the network task: only queue it (and remember who sent it).
      if (pkt.length() >= LUMACUE_FRAME_HEADER && pkt.data()[2] == PKT_FRAME) { onLiveFrame(pkt.data(), pkt.length()); return; }
      if (pkt.length() != sizeof(Packet)) return;
      portENTER_CRITICAL(&qMux);
      appIp = pkt.remoteIP();
      haveAppIp = true;
      portEXIT_CRITICAL(&qMux);
      enqueue(pkt.data(), pkt.length());
    });
  } else {
    Serial.println(F("ERROR: UDP listen failed"));
  }
}

// ---- Firmware update over Wi-Fi (OTA) ----
// LumaCue's "Flash over Wi-Fi" sends a new build to this costume (espota, UDP/TCP port
// OTA_PORT), protected by the hotspot password. Only between shows: never while one runs.
// The first firmware with this still goes on by USB.
const uint16_t OTA_PORT = 3232;
bool otaStarted = false;            // tried to start it (once, after joining the Wi-Fi)
bool otaOn      = false;            // listening for updates
volatile bool rendering = false;    // renderTask is sending a frame to the LEDs

void startOta() {
  otaStarted = true;
  if (!WIFI_PASSWORD[0]) { Serial.println(F("Wi-Fi update: off (the hotspot has no password to protect it)")); return; }
  static char host[24];
  snprintf(host, sizeof(host), "lumacue-dancer-%u", (unsigned)DANCER_ID);
  ArduinoOTA.setHostname(host);
  ArduinoOTA.setPort(OTA_PORT);
  ArduinoOTA.setPassword(WIFI_PASSWORD);
  ArduinoOTA.setMdnsEnabled(false);  // LumaCue knows the address from the hello
  ArduinoOTA.onStart([]() {
    // Runs in commsTask with stateLock held, so renderTask stops at its next frame.
    // Let a frame being sent finish before the flash is written; the LEDs keep that frame.
    uint32_t t0 = millis();
    while (rendering && millis() - t0 < 200) delay(1);
    delay(20);
    Serial.println(F("Wi-Fi update: receiving new firmware (don't switch off)..."));
  });
  ArduinoOTA.onProgress([](unsigned int done, unsigned int total) {
    static uint8_t last = 255;
    uint8_t pct = total ? (uint8_t)((uint64_t)done * 100 / total) : 0;
    if (pct / 25 != last / 25 || last == 255) { last = pct; Serial.print(F("Wi-Fi update: ")); Serial.print(pct); Serial.println(F(" %")); }
  });
  ArduinoOTA.onEnd([]() { Serial.println(F("Wi-Fi update: done, restarting with the new firmware")); });
  ArduinoOTA.onError([](ota_error_t e) {
    Serial.print(F("Wi-Fi update failed: "));
    Serial.println(e == OTA_AUTH_ERROR ? F("wrong password (it is the hotspot password this costume was flashed with)")
                 : e == OTA_BEGIN_ERROR ? F("not enough room for the new firmware")
                 : e == OTA_CONNECT_ERROR ? F("couldn't connect back to LumaCue (firewall?)")
                 : e == OTA_RECEIVE_ERROR ? F("the transfer broke off (weak signal?)")
                 : F("couldn't finish writing it"));
  });
  ArduinoOTA.begin();
  otaOn = true;
  Serial.print(F("Wi-Fi update: ready on port ")); Serial.print(OTA_PORT); Serial.println(F(" (LumaCue: Flash over Wi-Fi)"));
}

// Called from commsTask (with stateLock held): Wi-Fi status and the hello.
void serviceWifi() {
  bool up = WiFi.status() == WL_CONNECTED;
  if (up && !otaStarted) startOta();
  // A firmware update blocks this task (and the LEDs) for ~20 s: only when no show is running.
  if (up && otaOn && state != ST_RUNNING) ArduinoOTA.handle();
  // Name not found: look (in the background) for a network with the same name apart from spaces/capitals.
  if (!up && wifiNotFound && !wifiScanning && millis() - wifiLookupMs > 15000) {
    wifiLookupMs = millis();
    WiFi.setAutoReconnect(false);
    WiFi.disconnect(false);
    wifiScanning = WiFi.scanNetworks(true) == WIFI_SCAN_RUNNING;
    if (!wifiScanning) { WiFi.setAutoReconnect(true); WiFi.begin(wifiJoinSsid, WIFI_PASSWORD); }
  }
  if (wifiScanning) {
    int n = WiFi.scanComplete();
    if (n != WIFI_SCAN_RUNNING) {
      wifiScanning = false;
      for (int k = 0; k < n; k++) {
        String seen = WiFi.SSID(k);
        if (seen != wifiJoinSsid && sameWifiName(WIFI_SSID, seen) && seen.length() < sizeof(wifiJoinSsid)) {
          Serial.print(F("Wi-Fi: no network called \"")); Serial.print(WIFI_SSID); Serial.print(F("\"; joining \""));
          Serial.print(seen); Serial.println(F("\" (same name apart from spaces/capitals)"));
          strncpy(wifiJoinSsid, seen.c_str(), sizeof(wifiJoinSsid) - 1);
          break;
        }
      }
      WiFi.scanDelete();
      wifiNotFound = false;
      WiFi.setAutoReconnect(true);
      WiFi.begin(wifiJoinSsid, WIFI_PASSWORD);
    }
  }
  if (up != wifiUp) {
    wifiUp = up;
    if (up) { Serial.print(F("Wi-Fi connected, IP ")); Serial.print(WiFi.localIP()); Serial.print(F(" RSSI ")); Serial.println(WiFi.RSSI()); }
    else Serial.println(F("Wi-Fi lost - reconnecting; the show keeps playing on the local clock"));
  }
  if (!up || millis() - lastHelloMs < 1000) return;
  lastHelloMs = millis();
  Hello h;
  h.magic   = LUMACUE_MAGIC;
  h.version = LUMACUE_PROTO_VERSION;
  h.type    = LUMACUE_PKT_HELLO;
  h.showId  = SHOW_ID;
  h.dancer  = DANCER_ID;
  h.state   = (uint8_t)state;
  h.runId   = runId;
  h.rssi    = (int8_t)WiFi.RSSI();
  h.showMs  = state == ST_RUNNING ? millis() - showStartMillis : 0;
  portENTER_CRITICAL(&qMux);
  bool known = haveAppIp;
  IPAddress to = appIp;
  portEXIT_CRITICAL(&qMux);
  // Broadcast until LumaCue has talked to us, then straight to it.
  if (known) udp.writeTo((const uint8_t*)&h, sizeof(h), to, LUMACUE_APP_PORT);
  else udp.broadcastTo((uint8_t*)&h, sizeof(h), LUMACUE_APP_PORT);
}

// Through a router some packets arrive a few to tens of ms late, never early.
// So the least-delayed of the last few beacons is the best clock reading: each
// START/BEACON is passed on as if it had arrived with that lowest delay. The
// same correctClock() as the bench then eases or snaps the clock.
const uint8_t LAG_WINDOW = 8;  // ~2 s of beacons
int32_t lagSamples[LAG_WINDOW];
uint8_t lagCount = 0, lagNext = 0, lagRun = 0;

void smoothArrival(Packet& p) {
  int32_t lag = (int32_t)(millis() - p.showMs);  // this board's millis minus LumaCue's show clock
  int32_t best = lag;
  for (uint8_t i = 0; i < lagCount; i++) if (lagSamples[i] < best) best = lagSamples[i];
  // New run, or LumaCue's clock jumped (start from a point, big music sync): start over.
  if (p.type == PKT_START || p.runId != lagRun || (lagCount && (lag - best > 200 || best - lag > 200))) {
    lagCount = 0; lagNext = 0; lagRun = p.runId; best = lag;
  }
  lagSamples[lagNext] = lag;
  lagNext = (lagNext + 1) % LAG_WINDOW;
  if (lagCount < LAG_WINDOW) lagCount++;
  p.showMs = millis() - best;
}
#endif

// ---- Show logic (same as test_costume.ino) ----
void beginRun(const Packet& p, bool late) {
  runId           = p.runId;
  showStartMillis = millis() - p.showMs - RADIO_LATENCY_MS;
  state           = ST_RUNNING;
  linkLost        = false;
  Serial.print(late ? F("LATE JOIN run ") : F("START run "));
  Serial.print(runId);
  Serial.print(F(" at t="));
  Serial.println(p.showMs);
}

void correctClock(const Packet& p) {
  long expected = (long)p.showMs + RADIO_LATENCY_MS;
  long local    = (long)(millis() - showStartMillis);
  long err      = local - expected;  // + means this costume is ahead of the base
  if (err > (long)SNAP_MS || err < -(long)SNAP_MS) showStartMillis += err;
  else showStartMillis += err / 2;
  if (p.type == PKT_BEACON) {
    Serial.print(F("beacon t=")); Serial.print(p.showMs);
    Serial.print(F(" err_ms=")); Serial.print(err);
    Serial.print(F(" rx=")); Serial.print(packetsRx);
    Serial.print(F(" dropped~")); Serial.println(packetsDropped);
  }
}

void onPacket(const Packet& p) {
  if (p.magic != LUMACUE_MAGIC || p.version != LUMACUE_PROTO_VERSION) return;
  if (p.type == PKT_DISCOVER) return;  // only tells us LumaCue's address (learned when it arrived)

  packetsRx++;
  if (haveSeq) packetsDropped += (uint8_t)(p.seq - lastSeq - 1);  // approximate; resets if the base reboots
  lastSeq = p.seq;
  haveSeq = true;
  lastPacketMillis = millis();
  if (linkLost) { linkLost = false; Serial.println(F("link back")); }

  if (p.showId != SHOW_ID) {
    Serial.print(F("ignored: base wants show ")); Serial.print(p.showId);
    Serial.print(F(", this costume has show ")); Serial.println(SHOW_ID);
    return;
  }

  switch (p.type) {
    case PKT_ARM:
      if (state != ST_RUNNING) {
        state = ST_ARMED;
        armBlinkUntil = millis() + 1200;
        Serial.println(F("ARMED"));
      }
      break;

    case PKT_START:
    case PKT_BEACON:
      if (state == ST_RUNNING && p.runId == runId) correctClock(p);
      else if (state == ST_DONE && p.runId == runId && p.type == PKT_BEACON) { /* blacked out: stay dark */ }
      else if (p.showMs < SHOW_LENGTH_MS) beginRun(p, p.type == PKT_BEACON);  // START always (re)starts
      break;

    case PKT_BLACKOUT:
      if (state != ST_DONE && state != ST_IDLE) Serial.println(F("BLACKOUT"));
      state = ST_DONE;
      break;
  }
}

// This board's Wi-Fi MAC, from eFuse (WiFi.macAddress() can read zeros before Wi-Fi is up).
String macText() {
  uint8_t m[6];
  esp_read_mac(m, ESP_MAC_WIFI_STA);
  char t[18];
  snprintf(t, sizeof(t), "%02X:%02X:%02X:%02X:%02X:%02X", m[0], m[1], m[2], m[3], m[4], m[5]);
  return String(t);
}

void setup() {
  Serial.begin(115200);
  Serial.println(LINK_MODE == LINK_WIFI ? F("LumaCue costume (ESP32, Wi-Fi router) - Powered by Aswin Samuel")
                                        : F("LumaCue costume (ESP32, ESP-NOW) - Powered by Aswin Samuel"));
  {
    esp_reset_reason_t r = esp_reset_reason();
    Serial.print(F("Started after: "));
    Serial.println(r == ESP_RST_POWERON ? F("power on") : r == ESP_RST_SW ? F("restart (new firmware or command)")
                 : r == ESP_RST_BROWNOUT ? F("BROWNOUT - the power supply dipped (weak power bank, thin wires, or too many LEDs at once)")
                 : r == ESP_RST_PANIC ? F("a crash") : r == ESP_RST_EXT ? F("reset button")
                 : (r == ESP_RST_INT_WDT || r == ESP_RST_TASK_WDT || r == ESP_RST_WDT) ? F("watchdog (the board hung)") : F("other"));
  }

  buildZoneTable();
#if LED_OUTPUT_I2S
  FastLED.setExclusiveDriver<fl::Bus::FLEX_IO, 0>();
  Serial.println(F("LED output: I2S (all strips in one DMA stream)"));
#else
  Serial.println(F("LED output: RMT (one channel per strip)"));
#endif
  ADD_LED_STRIPS();
  FastLED.setBrightness(BRIGHTNESS);
  // No temporal dithering: at ~70-100 frames/s it shows as flicker on dim colours and slow fades.
  FastLED.setDither(DISABLE_DITHER);
  FastLED.setMaxPowerInVoltsAndMilliamps(5, MAX_MILLIAMPS);
  memset(pixels, 0, sizeof(pixels));
  output();

#if LINK_MODE == LINK_WIFI
  startWifi();
  Serial.print(F("Dancer ")); Serial.print(DANCER_ID);
  Serial.print(F(", listening on UDP ")); Serial.print(LUMACUE_COSTUME_PORT);
  Serial.print(F(". MAC ")); Serial.println(macText());
#else
  WiFi.mode(WIFI_STA);
  WiFi.disconnect();
  esp_wifi_set_channel(LUMACUE_WIFI_CHANNEL, WIFI_SECOND_CHAN_NONE);
  if (esp_now_init() != ESP_OK) {
    Serial.println(F("ERROR: ESP-NOW failed to start"));
    while (true) {  // zone A blinks red fast
      memset(pixels, 0, sizeof(pixels));
      if ((millis() / 100) % 2) for (uint16_t i = 0; i < NUM_PIXELS; i++) if (zoneOf(i) == 0) pixels[i] = { 255, 0, 0 };
      output();
      delay(10);
    }
  }
  esp_now_register_recv_cb(onRecv);
  Serial.print(F("Radio OK (ESP-NOW, channel ")); Serial.print(LUMACUE_WIFI_CHANNEL);
  Serial.print(F("). MAC ")); Serial.println(macText());
#endif
  printSegments();
  startLedCheck();
  Serial.println(F("USB commands: start [seconds] | stop | status | test | fill R G B / fill off | scan (Wi-Fi)"));
  startTasks();
}

// ---- Bench testing over USB, no radio needed ----
// LED check: each segment lights in turn (colour by segment letter), at boot and
// on "test", so you can see which strip is on which pin. Drawn by renderTask over the show frame.
const uint16_t LED_CHECK_STEP_MS = 700;
const Px LED_CHECK_COLOURS[] = { {255, 0, 0}, {0, 255, 0}, {0, 0, 255}, {255, 160, 0}, {0, 255, 255}, {255, 0, 255}, {255, 255, 255} };
const char* const LED_CHECK_NAMES[] = { "red", "green", "blue", "yellow", "cyan", "magenta", "white" };
volatile bool ledCheck = false;
// Frame timing, shown by "status": how long drawing (render + custom animations) and sending to the LEDs take.
volatile uint32_t drawUsMax = 0, sendUsMax = 0, drawUsLast = 0, framesLate = 0;

uint32_t ledCheckStart = 0;

void startLedCheck() {
  Serial.println(F("LED check: each segment lights in turn:"));
  for (uint8_t z = 0; z < NUM_ZONES; z++) {
    Serial.print(F("  ")); Serial.print((char)('A' + z)); Serial.print(F(" ")); Serial.print(ZONE_NAMES[z]);
    Serial.print(F(" (GPIO ")); Serial.print(ZONE_PINS[z]); Serial.print(F("): ")); Serial.println(LED_CHECK_NAMES[z % 7]);
  }
  ledCheckStart = millis();
  ledCheck = true;
}

// Overwrites the frame while the LED check runs; ends it after the last segment.
// USB "fill R G B": hold one steady colour on every LED (wiring check: any flicker on a steady
// colour is the hardware). "fill off" goes back to the show.
volatile bool fillOn = false;
Px fillColour;

void drawLedCheck() {
  if (fillOn) { for (uint16_t i = 0; i < NUM_PIXELS; i++) pixels[i] = fillColour; return; }
  if (!ledCheck) return;
  uint32_t step = (millis() - ledCheckStart) / LED_CHECK_STEP_MS;
  if (step >= NUM_ZONES) { ledCheck = false; memset(pixels, 0, sizeof(pixels)); return; }
  memset(pixels, 0, sizeof(pixels));
  for (uint16_t i = ZONE_FIRST[step]; i < ZONE_FIRST[step] + ZONE_LEDS[step] && i < NUM_PIXELS; i++) pixels[i] = LED_CHECK_COLOURS[step % 7];
}

bool usbRun = false;  // the show was started from USB, so no packets are expected
char usbLine[32];
uint8_t usbLen = 0;

void handleUsb(const char* s) {
  if (!strncmp(s, "start", 5)) {
    Packet p = {};
    p.runId = runId + 1;
    p.showMs = (uint32_t)(atof(s + 5) * 1000);
    if (p.showMs >= SHOW_LENGTH_MS) { Serial.println(F("start: past the end of the show")); return; }
    ledCheck = false;
    usbRun = true;
    beginRun(p, false);
  } else if (!strcmp(s, "stop")) {
    if (state != ST_IDLE) state = ST_DONE;
    usbRun = false;
    Serial.println(F("BLACKOUT"));
  } else if (!strcmp(s, "status")) {
    Serial.print(F("state ")); Serial.print(state == ST_RUNNING ? F("RUNNING") : state == ST_ARMED ? F("ARMED") : state == ST_DONE ? F("DONE") : F("IDLE"));
#if LINK_MODE == LINK_WIFI
    if (liveOn) Serial.print(F(" (live preview)"));
#endif
    if (state == ST_RUNNING) { Serial.print(F(" t=")); Serial.print(millis() - showStartMillis); }
    Serial.print(F(" show ")); Serial.print(SHOW_LENGTH_MS); Serial.print(F(" ms, ")); Serial.print(NUM_CUES); Serial.print(F(" cues, "));
    Serial.print(NUM_ANIMS); Serial.print(F(" custom animations, rx=")); Serial.println(packetsRx);
    Serial.print(F("frame: draw ")); Serial.print(drawUsLast); Serial.print(F(" us (max ")); Serial.print(drawUsMax);
    Serial.print(F("), send max ")); Serial.print(sendUsMax); Serial.print(F(" us, late frames ")); Serial.print(framesLate);
    Serial.print(F(" | heap free ")); Serial.print(ESP.getFreeHeap()); Serial.print(F(" (lowest ")); Serial.print(ESP.getMinFreeHeap()); Serial.println(F(")"));
    drawUsMax = sendUsMax = 0;
#if LINK_MODE == LINK_WIFI
    if (WiFi.status() == WL_CONNECTED) {
      Serial.print(F("wifi: connected to \"")); Serial.print(wifiJoinSsid); Serial.print(F("\", IP ")); Serial.print(WiFi.localIP());
      Serial.print(F(", RSSI ")); Serial.print(WiFi.RSSI()); Serial.print(F(" dBm, app ")); Serial.println(haveAppIp ? appIp.toString() : String(F("not heard yet")));
    } else {
      Serial.print(F("wifi: NOT connected to \"")); Serial.print(WIFI_SSID); Serial.print(F("\""));
      if (wifiLastReason) { Serial.print(F(", last reason ")); Serial.print(wifiLastReason); Serial.print(F(": ")); Serial.print(wifiReasonText(wifiLastReason)); }
      Serial.println();
    }
#endif
#if LINK_MODE == LINK_WIFI
  } else if (!strcmp(s, "scan") && state == ST_RUNNING) {
    Serial.println(F("scan: not while the show is running (it drops the Wi-Fi and pauses the LEDs). Send stop first."));
  } else if (!strcmp(s, "scan")) {
    // The networks this costume can see: check the show router's name, band and signal.
    Serial.println(F("Scanning Wi-Fi (2.4 GHz only; the ESP32 can't see 5 GHz)..."));
    WiFi.setAutoReconnect(false);
    WiFi.disconnect(false);              // a scan fails while a join attempt is running
    delay(100);
    int n = WiFi.scanNetworks();
    if (n == 0) Serial.println(F("  no networks found"));
    else if (n < 0) { Serial.print(F("  scan failed (")); Serial.print(n); Serial.println(F(")")); }
    for (int k = 0; k < n; k++) {
      Serial.print(F("  \"")); Serial.print(WiFi.SSID(k)); Serial.print(F("\"  channel ")); Serial.print(WiFi.channel(k));
      Serial.print(F("  ")); Serial.print(WiFi.RSSI(k)); Serial.print(F(" dBm"));
      if (WiFi.encryptionType(k) == WIFI_AUTH_WPA3_PSK) Serial.print(F("  WPA3 only"));
      Serial.println();
    }
    WiFi.scanDelete();
    WiFi.setAutoReconnect(true);
    WiFi.begin(wifiJoinSsid, WIFI_PASSWORD);  // back to joining the show router
#endif
  } else if (!strncmp(s, "fill", 4)) {
    int r = 0, g = 0, b = 0;
    if (sscanf(s + 4, "%d %d %d", &r, &g, &b) == 3) {
      fillColour.r = constrain(r, 0, 255); fillColour.g = constrain(g, 0, 255); fillColour.b = constrain(b, 0, 255);
      fillOn = true;
      Serial.print(F("FILL ")); Serial.print(r); Serial.print(' '); Serial.print(g); Serial.print(' '); Serial.println(b);
    } else {
      fillOn = false;
      memset(pixels, 0, sizeof(pixels));
      Serial.println(F("FILL off"));
    }
  } else if (!strcmp(s, "test")) {
    startLedCheck();
  } else if (*s) {
    Serial.println(F("USB commands: start [seconds] | stop | status | test | fill R G B / fill off | scan (Wi-Fi)"));
  }
}

void serviceUsb() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\r' || c == '\n') { usbLine[usbLen] = 0; if (usbLen) handleUsb(usbLine); usbLen = 0; }
    else if (usbLen < sizeof(usbLine) - 1) usbLine[usbLen++] = c;
  }
}

// Wiring check at boot: which segment is on which pin.
void printSegments() {
  Serial.print(NUM_ZONES); Serial.print(F(" segments, ")); Serial.print(NUM_PIXELS); Serial.println(F(" LEDs:"));
  uint16_t first = 0;
  for (uint8_t z = 0; z < NUM_ZONES; z++) {
    Serial.print(F("  ")); Serial.print((char)('A' + z)); Serial.print(F(" ")); Serial.print(ZONE_NAMES[z]);
    Serial.print(F(": ")); Serial.print(ZONE_LEDS[z]); Serial.print(F(" LEDs on GPIO ")); Serial.print(ZONE_PINS[z]);
    Serial.print(F(" (pixels ")); Serial.print(first); Serial.print(F("-")); Serial.print(first + ZONE_LEDS[z] - 1); Serial.println(F(")"));
    first += ZONE_LEDS[z];
  }
}

// ---- Dual core: radio and show logic on core 0, LED rendering on core 1 ----
// The ESP-NOW callback already runs in the Wi-Fi task (core 0) and only queues
// packets. commsTask (core 0) applies them and checks show end / link loss.
// renderTask (core 1) draws a frame on a fixed FRAME_MS beat, so radio work
// can't make the lights stutter. stateLock stops the two touching the show
// state at the same time; FastLED.show() runs outside it.
// 50 frames per second: a steady 20 ms beat that a full suit (about 1,900 LEDs) can keep.
// At 10 ms the bigger suits missed frames now and then, which showed as jerky colour changes.
const uint8_t FRAME_MS = 20;
SemaphoreHandle_t stateLock;

void commsTask(void*) {
  for (;;) {
    Packet p;
    xSemaphoreTake(stateLock, portMAX_DELAY);
    while (dequeue(p)) {
#if LINK_MODE == LINK_WIFI
      if ((p.type == PKT_START || p.type == PKT_BEACON) && p.magic == LUMACUE_MAGIC) smoothArrival(p);
      if (p.type == PKT_ARM || p.type == PKT_START) liveOn = false;  // the stored show takes over again
#endif
      usbRun = false;  // the radio is in charge again
      onPacket(p);
    }
    serviceUsb();
#if LINK_MODE == LINK_WIFI
    serviceWifi();
    static bool wasLive = false;
    if (liveOn && millis() - liveAtMs > LIVE_TIMEOUT_MS) liveOn = false;
    if (liveOn != wasLive) {
      wasLive = liveOn;
      if (liveOn) {
        if (state == ST_RUNNING || state == ST_ARMED) state = ST_IDLE;  // Show Studio's preview replaces the stored show
        lastPacketMillis = millis();
        Serial.println(F("live preview from Show Studio"));
      } else {
        portENTER_CRITICAL(&liveMux);
        memset(liveBuf, 0, sizeof(liveBuf));
        portEXIT_CRITICAL(&liveMux);
        Serial.println(F("live preview ended"));
      }
    }
#endif
    if (state == ST_RUNNING) {
      if (millis() - showStartMillis >= SHOW_LENGTH_MS) {
        state = ST_DONE;
        Serial.println(F("show ended"));
      } else if (!usbRun && !linkLost && millis() - lastPacketMillis > LINK_LOST_MS) {
        linkLost = true;
        Serial.println(F("link lost - continuing on local clock"));
      }
    }
    xSemaphoreGive(stateLock);
    vTaskDelay(1);  // ~1 ms: a packet waits at most this long
  }
}

void renderTask(void*) {
  TickType_t lastWake = xTaskGetTickCount();
  for (;;) {
    uint32_t t0 = micros();
    xSemaphoreTake(stateLock, portMAX_DELAY);
#if LINK_MODE == LINK_WIFI
    if (liveOn) {  // Show Studio's live preview instead of the stored show
      portENTER_CRITICAL(&liveMux);
      memcpy(pixels, liveBuf, sizeof(pixels));
      portEXIT_CRITICAL(&liveMux);
    } else
#endif
    render();
    drawLedCheck();
    xSemaphoreGive(stateLock);
    uint32_t t1 = micros();
#if LINK_MODE == LINK_WIFI
    rendering = true;   // a Wi-Fi update waits for this frame to finish
#endif
    output();  // only this task touches pixels[]
#if LINK_MODE == LINK_WIFI
    rendering = false;
#endif
    uint32_t t2 = micros();
    drawUsLast = t1 - t0;
    if (t1 - t0 > drawUsMax) drawUsMax = t1 - t0;
    if (t2 - t1 > sendUsMax) sendUsMax = t2 - t1;
    if (t2 - t0 > FRAME_MS * 1000UL) framesLate++;
    vTaskDelayUntil(&lastWake, pdMS_TO_TICKS(FRAME_MS));
  }
}

void startTasks() {
  stateLock = xSemaphoreCreateMutex();
  // 8 KB: a Wi-Fi firmware update runs in this task (ArduinoOTA's 1.4 KB buffer, MD5, TCP).
  xTaskCreatePinnedToCore(commsTask, "lumacue-comms", 8192, nullptr, 2, nullptr, 0);
  xTaskCreatePinnedToCore(animHelperTask, "lumacue-anim", 4096, nullptr, 3, &animHelper, 0);
  xTaskCreatePinnedToCore(renderTask, "lumacue-render", 4096, nullptr, 3, nullptr, 1);
  Serial.print(F("Tasks: radio on core 0, LEDs on core 1 every ")); Serial.print(FRAME_MS); Serial.println(F(" ms"));
}

void loop() {
  // All work runs in commsTask and renderTask (see startTasks()).
  vTaskDelete(nullptr);
}
