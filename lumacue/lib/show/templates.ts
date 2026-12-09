/**
 * Ready-made costume layouts for Costume setup. LED counts are planning
 * figures for 60 LED/m strip, not measurements of a built costume.
 * Zone ids are a, b, c… in every template, so sections and clips that
 * target a zone keep working when you switch template.
 */
import type { Placement, StripPath } from '@/lib/show/body'
import { SUIT1_TEMPLATE } from '@/lib/show/suit1-template'

export interface CostumeTemplate {
  id: string
  label: string
  hint: string
  zones: { id: string; name: string; leds: number; placement: Placement; pin?: number; paths?: StripPath[] }[]
}

export const COSTUME_TEMPLATES: CostumeTemplate[] = [
  {
    id: 'bench',
    label: 'Bench test',
    hint: 'Matches the bench firmware: 1 m of strip in 3 zones',
    zones: [
      { id: 'a', name: 'Zone A — arms', leds: 20, placement: 'arms' },
      { id: 'b', name: 'Zone B — chest', leds: 20, placement: 'chest' },
      { id: 'c', name: 'Zone C — legs', leds: 20, placement: 'legs' },
    ],
  },
  {
    id: 'hands-jacket',
    label: 'Hand bands + jacket',
    hint: 'Hand bands wired to the jacket controller (zone A), for a hands-only opening then the full costume',
    zones: [
      { id: 'a', name: 'Hand bands', leds: 24, placement: 'hands' },
      { id: 'b', name: 'Arms', leds: 40, placement: 'arms' },
      { id: 'c', name: 'Chest V', leds: 30, placement: 'chest' },
    ],
  },
  {
    id: 'hands',
    label: 'Hand bands only',
    hint: 'Two wrist bands, no costume',
    zones: [{ id: 'a', name: 'Hand bands', leds: 24, placement: 'hands' }],
  },
  {
    id: 'full',
    label: 'Full suit',
    hint: 'Hood, arms, chest, belt, legs and hand bands: needs an ESP32-class controller (the bench Nano drives 3 zones)',
    zones: [
      { id: 'a', name: 'Hand bands', leds: 24, placement: 'hands' },
      { id: 'b', name: 'Arms', leds: 50, placement: 'arms' },
      { id: 'c', name: 'Chest V', leds: 30, placement: 'chest' },
      { id: 'd', name: 'Legs', leds: 50, placement: 'legs' },
      { id: 'e', name: 'Hood', leds: 24, placement: 'head' },
      { id: 'f', name: 'Belt', leds: 16, placement: 'belt' },
    ],
  },
  {
    id: 'led-suit',
    label: 'LED suit (segments)',
    hint: 'ESP32 suit with a strip per segment, each on its own GPIO pin: hat, both halves of the body, each arm, glove, leg and shoe. Set each LED count after measuring the strips',
    zones: [
      { id: 'a', name: 'Hat', leds: 20, placement: 'hat', pin: 23 },
      { id: 'b', name: 'Body left', leds: 30, placement: 'body-l', pin: 27 },
      { id: 'c', name: 'Body right', leds: 30, placement: 'body-r', pin: 14 },
      { id: 'd', name: 'Arm left', leds: 35, placement: 'arm-l', pin: 32 },
      { id: 'e', name: 'Arm right', leds: 35, placement: 'arm-r', pin: 33 },
      { id: 'f', name: 'Glove left', leds: 12, placement: 'glove-l', pin: 18 },
      { id: 'g', name: 'Glove right', leds: 12, placement: 'glove-r', pin: 19 },
      { id: 'h', name: 'Leg left', leds: 50, placement: 'leg-l', pin: 25 },
      { id: 'i', name: 'Leg right', leds: 50, placement: 'leg-r', pin: 26 },
      { id: 'j', name: 'Shoe left', leds: 15, placement: 'shoe-l', pin: 21 },
      { id: 'k', name: 'Shoe right', leds: 15, placement: 'shoe-r', pin: 22 },
    ],
  },
  {
    id: 'led-suit-belt',
    label: 'LED suit · no gloves, with belt',
    hint: 'ESP32 suit, 8 strips each on its own GPIO pin: hat, top left and top right (shirt half and sleeve as one strip), belt, pants and shoes. No gloves yet (add them later on free pins such as GPIO 4 and 5). Set each LED count after measuring the strips',
    zones: [
      { id: 'a', name: 'Hat', leds: 20, placement: 'hat', pin: 23 },
      { id: 'b', name: 'Top left', leds: 65, placement: 'top-l', pin: 27 },
      { id: 'c', name: 'Top right', leds: 65, placement: 'top-r', pin: 14 },
      { id: 'd', name: 'Belt', leds: 16, placement: 'belt', pin: 18 },
      { id: 'e', name: 'Pants left', leds: 50, placement: 'leg-l', pin: 25 },
      { id: 'f', name: 'Pants right', leds: 50, placement: 'leg-r', pin: 26 },
      { id: 'g', name: 'Shoe left', leds: 15, placement: 'shoe-l', pin: 21 },
      { id: 'h', name: 'Shoe right', leds: 15, placement: 'shoe-r', pin: 22 },
    ],
  },
  SUIT1_TEMPLATE,
]
