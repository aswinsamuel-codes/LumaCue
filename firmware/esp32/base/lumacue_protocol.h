// LumaCue radio protocol, version 1 — ESP32 build (ESP-NOW or Wi-Fi router).
// Same 10-byte packet as firmware/bench_sync_test (NRF24), so the sync logic,
// LumaCue Show Mode and the simulator are shared. This file is duplicated in
// esp32/base/ and esp32/costume/ (Arduino sketches cannot share headers
// across folders). Keep both copies identical.
#pragma once
#include <stdint.h>

#define LUMACUE_MAGIC         'L'
#define LUMACUE_PROTO_VERSION 1

// ESP-NOW: base and costumes must be on the same Wi-Fi channel (no router needed).
#define LUMACUE_WIFI_CHANNEL 1

// Wi-Fi router link (no base station): LumaCue (desktop app) sends the same
// Packet below to each costume by UDP; costumes listen on LUMACUE_COSTUME_PORT.
// Each costume announces itself to LumaCue on LUMACUE_APP_PORT with a Hello
// every second, so Show Mode can list which dancers are online.
#define LUMACUE_COSTUME_PORT 4210
#define LUMACUE_APP_PORT     4211
#define LUMACUE_PKT_HELLO    5

// 12 bytes, costume -> LumaCue only.
struct __attribute__((packed)) Hello {
  uint8_t  magic;    // LUMACUE_MAGIC
  uint8_t  version;  // LUMACUE_PROTO_VERSION
  uint8_t  type;     // LUMACUE_PKT_HELLO
  uint8_t  showId;   // show stored in this costume
  uint8_t  dancer;   // dancer number, 1-based
  uint8_t  state;    // 0 idle, 1 armed, 2 running, 3 done
  uint8_t  runId;    // run it is playing (state 2)
  int8_t   rssi;     // Wi-Fi signal, dBm
  uint32_t showMs;   // its show clock (state 2), else 0
};

enum PacketType : uint8_t {
  PKT_ARM      = 1,  // "get ready for show <showId>"
  PKT_START    = 2,  // show clock started; showMs = base clock at send time
  PKT_BEACON   = 3,  // periodic time beacon while running
  PKT_BLACKOUT = 4,  // all LEDs off, stop the show
  PKT_DISCOVER = 6,
  PKT_FRAME    = 7,  // Wi-Fi: live LED colours from Show Studio (own layout: lumacue_protocol.h FRAME_*, lib/wifi/protocol.ts)  // Wi-Fi: "here is LumaCue" sent to each address, for hotspots that drop broadcasts (no other effect)
};

// 10 bytes, little-endian on both AVR and ESP32.
struct __attribute__((packed)) Packet {
  uint8_t  magic;    // LUMACUE_MAGIC
  uint8_t  version;  // LUMACUE_PROTO_VERSION
  uint8_t  type;     // PacketType
  uint8_t  showId;   // which stored show this is about
  uint8_t  runId;    // increments on every START, so repeats/beacons are matched to one run
  uint8_t  seq;      // increments on every packet sent (lets costumes count drops)
  uint32_t showMs;   // milliseconds since show start, at the moment of sending
};

// Live frame (PKT_FRAME): [0] magic [1] version [2] PKT_FRAME [3] dancer [4] frame id
// [5] flags [6..7] first LED [8..9] LED count (little-endian), then count x R,G,B.
#define LUMACUE_FRAME_HEADER    10
#define LUMACUE_FRAME_FLAG_LAST 1   // last chunk of this frame
#define LUMACUE_FRAME_FLAG_END  2   // live preview over: go dark
