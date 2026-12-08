/**
 * Suit 1 as built: the LED lines traced from the costume sketches (cap, blazer
 * halves with sleeves, belt, joggers, shoes), with the measured LED counts and
 * the GPIO pins it is wired to (Belt on GPIO 13 since 8 Dec 2026), plus the
 * two gloves, which have no pin until they are built.
 * Generated from shows/suit1-song/suit1-song-show.lumacue.json.
 */
import type { CostumeTemplate } from '@/lib/show/templates'

export const SUIT1_TEMPLATE: CostumeTemplate = {
  id: 'suit1-sketch',
  label: 'Suit 1 (from the sketch) · 10 segments',
  hint: 'The suit traced from the costume sketches: cap, blazer halves with sleeves, belt, joggers and shoes (8 strips / 696 LEDs, each on its own GPIO pin, as wired on suit 1) plus left and right gloves, not wired yet: set their LED counts and pins when they are built',
  zones: [
    { id: "a", name: "Hat", leds: 63, placement: 'custom', pin: 16, paths: [{ side: "front", points: [{ x: 38, y: 16 }, { x: 44, y: 18 }, { x: 50, y: 18.5 }, { x: 56, y: 18 }, { x: 62, y: 16 }] }, { side: "front", points: [{ x: 50, y: 8.5 }, { x: 45, y: 11 }, { x: 41, y: 15 }] }, { side: "front", points: [{ x: 50, y: 8.5 }, { x: 55, y: 11 }, { x: 59, y: 15 }] }, { side: "back", points: [{ x: 62, y: 15 }, { x: 56, y: 13 }, { x: 50, y: 12.5 }, { x: 44, y: 13 }, { x: 38, y: 15 }] }] },
    { id: "b", name: "Body left", leds: 148, placement: 'custom', pin: 18, paths: [{ side: "front", points: [{ x: 56, y: 41 }, { x: 60, y: 50 }, { x: 54, y: 58 }, { x: 53, y: 64 }, { x: 53, y: 108 }] }, { side: "front", points: [{ x: 53, y: 109 }, { x: 62.5, y: 109 }] }, { side: "front", points: [{ x: 61, y: 104 }, { x: 61, y: 58 }] }, { side: "front", points: [{ x: 56, y: 41.5 }, { x: 65, y: 42.5 }, { x: 69, y: 47 }, { x: 82, y: 77 }, { x: 90, y: 106 }] }, { side: "front", points: [{ x: 84, y: 108.5 }, { x: 91, y: 105.5 }] }] },
    { id: "c", name: "Body right", leds: 146, placement: 'custom', pin: 17, paths: [{ side: "front", points: [{ x: 44, y: 41 }, { x: 40, y: 50 }, { x: 46, y: 58 }, { x: 47, y: 64 }, { x: 47, y: 108 }] }, { side: "front", points: [{ x: 47, y: 109 }, { x: 37.5, y: 109 }] }, { side: "front", points: [{ x: 39, y: 104 }, { x: 39, y: 58 }] }, { side: "front", points: [{ x: 44, y: 41.5 }, { x: 35, y: 42.5 }, { x: 31, y: 47 }, { x: 18, y: 77 }, { x: 10, y: 106 }] }, { side: "front", points: [{ x: 16, y: 108.5 }, { x: 9, y: 105.5 }] }] },
    { id: "d", name: "Belt", leds: 58, placement: 'custom', pin: 13, paths: [{ side: "front", points: [{ x: 38, y: 103 }, { x: 62, y: 103 }] }, { side: "front", points: [{ x: 62, y: 107 }, { x: 38, y: 107 }] }] },
    { id: "e", name: "Leg left", leds: 106, placement: 'custom', pin: 19, paths: [{ side: "front", points: [{ x: 61.5, y: 110 }, { x: 64.5, y: 152 }, { x: 66, y: 190 }] }, { side: "front", points: [{ x: 51, y: 116 }, { x: 54, y: 152 }, { x: 56, y: 190 }] }] },
    { id: "f", name: "Leg right", leds: 105, placement: 'custom', pin: 23, paths: [{ side: "front", points: [{ x: 38.5, y: 110 }, { x: 35.5, y: 152 }, { x: 34, y: 190 }] }, { side: "front", points: [{ x: 49, y: 116 }, { x: 46, y: 152 }, { x: 44, y: 190 }] }] },
    { id: "g", name: "Shoe left", leds: 34, placement: 'custom', pin: 27, paths: [{ side: "front", points: [{ x: 55, y: 195 }, { x: 57, y: 192.5 }, { x: 62, y: 192 }, { x: 67, y: 193.5 }, { x: 68, y: 196 }, { x: 62, y: 197.5 }, { x: 56, y: 197 }, { x: 55, y: 195 }] }] },
    { id: "h", name: "Shoe right", leds: 36, placement: 'custom', pin: 12, paths: [{ side: "front", points: [{ x: 45, y: 195 }, { x: 43, y: 192.5 }, { x: 38, y: 192 }, { x: 33, y: 193.5 }, { x: 32, y: 196 }, { x: 38, y: 197.5 }, { x: 44, y: 197 }, { x: 45, y: 195 }] }] },
    // Gloves aren't built yet: placeholder counts and no pin (set both once they're wired, e.g. GPIO 4 and 5).
    { id: "i", name: "Glove left", leds: 12, placement: 'glove-l' },
    { id: "j", name: "Glove right", leds: 12, placement: 'glove-r' },
  ],
}
