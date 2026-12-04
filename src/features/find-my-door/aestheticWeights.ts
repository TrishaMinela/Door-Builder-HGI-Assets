import type { LightPreference, StyleMood } from './types.js'

/**
 * Weighted preferences for a coordinated entrance.
 * A higher weight is a stronger design preference. It is not a compatibility rule.
 * Every candidate is still checked against the live catalog before it can be shown.
 */
export type HardwarePreference = {
  manufacturer: 'Schlage' | 'Baldwin'
  style: string
  finish: string
  handing: 'Left' | 'Right'
  weight: number
  /** Dark door finishes pair with dark hardware. Light doors pair with light hardware. */
  door: 'dark' | 'light'
}

export type StyleWeight = { code: string; weight: number }

export const AESTHETIC_STYLES: Record<StyleMood, StyleWeight[]> = {
  timeless: [
    { code: 'S1', weight: 10 },
    { code: 'S', weight: 10 },
    { code: 'F48', weight: 10 },
    { code: 'S2', weight: 9 },
    { code: 'E1', weight: 8 },
    { code: 'N1', weight: 8 },
  ],
  warm: [
    { code: 'CR14', weight: 10 },
    { code: 'CR14PL', weight: 9 },
    { code: 'S', weight: 8 },
    { code: 'F482', weight: 8 },
    { code: '2PPLSS', weight: 8 },
  ],
  bold: [
    { code: 'F', weight: 10 },
    { code: '3STEP', weight: 8 },
    { code: 'F4', weight: 8 },
    { code: 'F848', weight: 7 },
    { code: 'F1', weight: 6 },
  ],
  modern: [
    { code: 'F1', weight: 9 },
    { code: 'SHAK2', weight: 10 },
    { code: 'F', weight: 9 },
    { code: 'F848', weight: 8 },
    { code: 'S836', weight: 8 },
    { code: '3STEP', weight: 7 },
  ],
  rustic: [
    { code: 'CR14', weight: 10 },
    { code: 'CR14PL', weight: 8 },
    { code: '2PPLSS', weight: 8 },
    { code: 'F48', weight: 7 },
    { code: 'F482', weight: 7 },
    { code: 'SHAK2', weight: 6 },
  ],
  coastal: [
    { code: 'F', weight: 10 },
    { code: 'F48', weight: 9 },
    { code: 'F482', weight: 8 },
    { code: 'S', weight: 8 },
    { code: 'SHAK2', weight: 7 },
    { code: 'S1', weight: 7 },
  ],
}

/** Door line ids from doorLineChoices. Signature grain is chosen separately. */
export const LINE_WEIGHTS: Record<StyleMood, { lineId: string; weight: number }[]> = {
  timeless: [
    { lineId: '20-gauge-smooth-steel', weight: 8 },
    { lineId: 'textured-fiberglass', weight: 5 },
    { lineId: '22-gauge-steel', weight: 4 },
    { lineId: 'signature-series', weight: 4 },
  ],
  warm: [
    { lineId: 'signature-series', weight: 10 },
    { lineId: '22-gauge-steel', weight: 7 },
    { lineId: 'textured-fiberglass', weight: 4 },
    { lineId: '20-gauge-smooth-steel', weight: 3 },
  ],
  bold: [
    { lineId: '20-gauge-smooth-steel', weight: 9 },
    { lineId: 'brushed-smooth-fiberglass', weight: 7 },
    { lineId: '22-gauge-steel', weight: 3 },
  ],
  modern: [
    { lineId: '20-gauge-smooth-steel', weight: 9 },
    { lineId: 'brushed-smooth-fiberglass', weight: 8 },
    { lineId: '22-gauge-steel', weight: 3 },
  ],
  rustic: [
    { lineId: 'signature-series', weight: 10 },
    { lineId: '22-gauge-steel', weight: 7 },
    { lineId: 'textured-fiberglass', weight: 5 },
    { lineId: '20-gauge-smooth-steel', weight: 3 },
  ],
  coastal: [
    { lineId: '20-gauge-smooth-steel', weight: 8 },
    { lineId: 'brushed-smooth-fiberglass', weight: 5 },
    { lineId: 'signature-series', weight: 4 },
  ],
}

/** Finish id without the paint- or stain- prefix. Missing ids are simply skipped. */
export const FINISH_WEIGHTS: Record<StyleMood, { id: string; weight: number }[]> = {
  timeless: [
    { id: 'paint-black', weight: 8 },
    { id: 'paint-navy', weight: 7 },
    { id: 'paint-white', weight: 6 },
    { id: 'paint-eggshell', weight: 5 },
    { id: 'paint-iron-ore', weight: 4 },
  ],
  warm: [
    { id: 'stain-nutmeg', weight: 10 },
    { id: 'stain-natural-gold', weight: 8 },
    { id: 'stain-black-cherry', weight: 7 },
    { id: 'stain-tobacco-road', weight: 6 },
    { id: 'paint-white', weight: 3 },
    { id: 'paint-black', weight: 2 },
  ],
  bold: [
    { id: 'paint-black', weight: 10 },
    { id: 'paint-navy', weight: 8 },
    { id: 'paint-forest', weight: 6 },
    { id: 'paint-iron-ore', weight: 5 },
    { id: 'paint-white', weight: 3 },
  ],
  modern: [
    { id: 'paint-black', weight: 8 },
    { id: 'paint-white', weight: 8 },
    { id: 'paint-iron-ore', weight: 6 },
    { id: 'paint-eggshell', weight: 4 },
  ],
  rustic: [
    { id: 'stain-nutmeg', weight: 9 },
    { id: 'stain-natural-gold', weight: 6 },
    { id: 'paint-forest', weight: 7 },
    { id: 'paint-black', weight: 4 },
    { id: 'paint-white', weight: 2 },
  ],
  coastal: [
    { id: 'paint-white', weight: 8 },
    { id: 'paint-coastal-plain', weight: 9 },
    { id: 'paint-eggshell', weight: 7 },
    { id: 'paint-navy', weight: 5 },
    { id: 'paint-pewter', weight: 4 },
  ],
}

export const GRID_PATTERNS: Record<StyleMood, string> = {
  timeless: '6 Lite',
  warm: '4 Lite',
  bold: '8 Lite',
  modern: '4 Lite',
  rustic: '4 Lite',
  coastal: '4 Lite',
}

/** Preferred sidelite slab for a main-door code. The family must actually stock it. */
export const SIDELITE_FOR_DOOR: Record<string, 'fsl' | 'f48sl' | 'ssl' | 's2sl' | 'cr14sl'> = {
  F: 'fsl',
  F764: 'fsl',
  F48: 'f48sl',
  F482: 'f48sl',
  F848: 'f48sl',
  S: 'ssl',
  S2: 'ssl',
  S3: 'ssl',
  S4: 'ssl',
  S836: 'ssl',
  CR14: 'cr14sl',
  CR14PL: 'cr14sl',
  S1: 's2sl',
  E1: 's2sl',
  N1: 's2sl',
  SHAK1: 's2sl',
  SHAK2: 's2sl',
  SHAK3: 's2sl',
  F1: 's2sl',
  '2PPLSS': 's2sl',
  '3STEP': 'f48sl',
  F4: 'f48sl',
}

export const HARDWARE_WEIGHTS: Record<StyleMood, HardwarePreference[]> = {
  timeless: [
    { manufacturer: 'Baldwin', style: 'Adirondack', finish: 'Dark Bronze', handing: 'Right', weight: 8, door: 'dark' },
    { manufacturer: 'Schlage', style: 'Georgian Knob with Deadbolt', finish: 'Satin Nickel', handing: 'Left', weight: 7, door: 'light' },
    { manufacturer: 'Schlage', style: 'Plymouth Handleset', finish: 'Matte Black', handing: 'Left', weight: 5, door: 'dark' },
  ],
  warm: [
    { manufacturer: 'Baldwin', style: 'Napa', finish: 'Venetian Bronze', handing: 'Right', weight: 9, door: 'dark' },
    { manufacturer: 'Baldwin', style: 'La Jolla', finish: 'Venetian Bronze', handing: 'Right', weight: 6, door: 'dark' },
    { manufacturer: 'Schlage', style: 'Camelot Handleset', finish: 'Satin Nickel', handing: 'Left', weight: 5, door: 'light' },
  ],
  bold: [
    { manufacturer: 'Schlage', style: 'Camelot Handleset', finish: 'Matte Black', handing: 'Left', weight: 9, door: 'dark' },
    { manufacturer: 'Baldwin', style: 'Santa Cruz', finish: 'Matte Black', handing: 'Right', weight: 6, door: 'dark' },
    { manufacturer: 'Schlage', style: 'Century Handleset', finish: 'Satin Nickel', handing: 'Left', weight: 5, door: 'light' },
  ],
  modern: [
    { manufacturer: 'Schlage', style: 'Century Handleset', finish: 'Matte Black', handing: 'Left', weight: 9, door: 'dark' },
    { manufacturer: 'Schlage', style: 'Century Handleset', finish: 'Satin Nickel', handing: 'Left', weight: 9, door: 'light' },
    { manufacturer: 'Schlage', style: 'Latitude Lever with Deadbolt', finish: 'Matte Black', handing: 'Left', weight: 5, door: 'dark' },
  ],
  rustic: [
    { manufacturer: 'Baldwin', style: 'Longview', finish: 'Dark Bronze', handing: 'Right', weight: 9, door: 'dark' },
    { manufacturer: 'Baldwin', style: 'Adirondack', finish: 'Dark Bronze', handing: 'Right', weight: 6, door: 'dark' },
    { manufacturer: 'Schlage', style: 'Plymouth Handleset', finish: 'Satin Nickel', handing: 'Left', weight: 4, door: 'light' },
  ],
  coastal: [
    { manufacturer: 'Schlage', style: 'Latitude Lever with Deadbolt', finish: 'Satin Nickel', handing: 'Left', weight: 8, door: 'light' },
    { manufacturer: 'Baldwin', style: 'La Jolla', finish: 'Satin Nickel', handing: 'Right', weight: 6, door: 'light' },
    { manufacturer: 'Schlage', style: 'Century Handleset', finish: 'Matte Black', handing: 'Left', weight: 5, door: 'dark' },
  ],
}

const LOTS = new Set(['F', 'F764'])
const LARGE = new Set(['F48', 'F482', 'F848'])
const MEDIUM = new Set(['S', 'S2', 'S3', 'S4', 'S836', 'CR14', 'CR14PL', '3STEP', 'F4', '3LT', '4LT', '5LT'])
const PANEL = new Set(['F1', 'S1', 'E1', 'N1', 'SHAK1', 'SHAK2', 'SHAK3', '2PPLSS', '2PNGSS', '3PNG'])

/** Higher means the door's glass amount fits the homeowner's glass choice. */
export function glassFit(light: LightPreference, code: string) {
  if (light === 'lots') {
    if (LOTS.has(code)) return 8
    if (LARGE.has(code)) return 5
    if (MEDIUM.has(code)) return 3
    return 0
  }
  if (light === 'some') {
    if (MEDIUM.has(code) || LARGE.has(code)) return 8
    if (LOTS.has(code)) return 4
    return 1
  }
  if (PANEL.has(code)) return 8
  if (LARGE.has(code) || MEDIUM.has(code)) return 3
  return 1
}

export function styleWeight(mood: StyleMood, code: string) {
  return AESTHETIC_STYLES[mood].find((item) => item.code === code)?.weight ?? 0
}

export function lineWeight(mood: StyleMood, lineId: string) {
  return LINE_WEIGHTS[mood].find((item) => item.lineId === lineId)?.weight ?? 1
}

export function finishWeight(mood: StyleMood, finishId: string) {
  return FINISH_WEIGHTS[mood].find((item) => item.id === finishId)?.weight ?? 0
}
