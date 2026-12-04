import type { LightPreference, StyleMood } from './types.js'

/** Versioned translation of HGI_Find_My_Door_Master_Design_Matrix.xlsx. Catalog checks still win. */
export const DESIGN_MATRIX_VERSION = 1 as const

export type MatrixDoor = { code: string; preference: 'preferred' | 'complementary' | 'expanded'; weight: number }
export type MatrixFinish = { id: string; palette: 'light' | 'dark' | 'wood'; weight: number }
export type MatrixHardware = { manufacturer: 'Schlage' | 'Baldwin'; style: string; finishes: string[] }

export const VISUAL_FAMILY: Record<string, string> = {
  F: 'full-glass', F764: 'full-glass',
  F48: 'three-quarter', F482: 'three-quarter',
  F848: 'twin-lite', S836: 'twin-lite',
  S: 'half-lite', S2: 'half-lite', S3: 'half-lite', S4: 'half-lite',
  CR14: 'craftsman', CR14PL: 'craftsman',
  '3STEP': 'step-lite', F4: 'step-lite',
  F1: 'flush',
  SHAK1: 'shaker', SHAK2: 'shaker', SHAK3: 'shaker',
  S1: 'raised-panel', E1: 'raised-panel', N1: 'raised-panel', S1NGSS: 'raised-panel',
  '2PPLSS': 'plank', '2PNGSS': 'plank', '3PNG': 'plank',
}

/** Preferred sidelite, then alternatives. A family without the slab is skipped. */
export const SIDELITE_CHOICES: Record<string, Array<'fsl' | 'f48sl' | 'ssl' | 's2sl' | 'cr14sl'>> = {
  F: ['fsl', 'f48sl'], F764: ['fsl', 'f48sl'],
  F48: ['f48sl', 'fsl', 'ssl'], F482: ['f48sl', 'fsl', 'ssl'], F848: ['f48sl', 'fsl', 'ssl'],
  S: ['ssl', 's2sl', 'f48sl'], S2: ['ssl', 's2sl', 'f48sl'], S836: ['ssl', 's2sl', 'f48sl'],
  S3: ['ssl', 's2sl'], S4: ['ssl', 's2sl'],
  CR14: ['cr14sl', 'ssl', 's2sl'], CR14PL: ['cr14sl', 'ssl', 's2sl'],
  S1: ['s2sl', 'ssl'], E1: ['s2sl', 'ssl'], N1: ['s2sl', 'ssl'],
  F1: ['s2sl', 'fsl', 'ssl'], SHAK2: ['s2sl', 'fsl', 'ssl'], '2PPLSS': ['s2sl', 'fsl', 'ssl'],
  '3STEP': ['f48sl', 'fsl', 'ssl'], F4: ['f48sl', 'fsl', 'ssl'],
  '2PNGSS': ['s2sl', 'ssl'], '3PNG': ['s2sl', 'ssl'],
}

export const DOOR_POOLS: Record<StyleMood, Record<LightPreference, MatrixDoor[]>> = {
  timeless: {
    lots: [
      { code: 'F', preference: 'preferred', weight: 10 },
      { code: 'F48', preference: 'complementary', weight: 8 },
      { code: 'F482', preference: 'complementary', weight: 8 },
      { code: 'F848', preference: 'expanded', weight: 7 },
    ],
    some: [
      { code: 'S', preference: 'preferred', weight: 10 },
      { code: 'S2', preference: 'complementary', weight: 8 },
      { code: 'F48', preference: 'complementary', weight: 8 },
      { code: 'S4', preference: 'complementary', weight: 8 },
      { code: 'CR14', preference: 'expanded', weight: 6 },
    ],
    privacy: [
      { code: 'S1', preference: 'preferred', weight: 10 },
      { code: 'E1', preference: 'complementary', weight: 8 },
      { code: 'N1', preference: 'complementary', weight: 8 },
      { code: 'S', preference: 'expanded', weight: 6 },
      { code: 'F48', preference: 'expanded', weight: 6 },
    ],
  },
  warm: {
    lots: [
      { code: 'F48', preference: 'preferred', weight: 10 },
      { code: 'F482', preference: 'complementary', weight: 8 },
      { code: 'F', preference: 'complementary', weight: 8 },
      { code: 'F848', preference: 'expanded', weight: 7 },
    ],
    some: [
      { code: 'CR14', preference: 'preferred', weight: 10 },
      { code: 'CR14PL', preference: 'complementary', weight: 8 },
      { code: 'S', preference: 'complementary', weight: 8 },
      { code: 'S2', preference: 'complementary', weight: 8 },
      { code: 'F48', preference: 'expanded', weight: 6 },
    ],
    privacy: [
      { code: '2PPLSS', preference: 'preferred', weight: 10 },
      { code: 'S1', preference: 'complementary', weight: 8 },
      { code: '3PNG', preference: 'complementary', weight: 8 },
      { code: 'SHAK2', preference: 'expanded', weight: 6 },
    ],
  },
  bold: {
    lots: [
      { code: 'F', preference: 'preferred', weight: 10 },
      { code: 'F848', preference: 'complementary', weight: 8 },
      { code: 'F48', preference: 'complementary', weight: 8 },
    ],
    some: [
      { code: '3STEP', preference: 'preferred', weight: 10 },
      { code: 'F4', preference: 'complementary', weight: 8 },
      { code: 'S836', preference: 'complementary', weight: 8 },
      { code: 'S', preference: 'expanded', weight: 6 },
    ],
    privacy: [
      { code: 'F1', preference: 'preferred', weight: 10 },
      { code: 'SHAK2', preference: 'complementary', weight: 8 },
      { code: '2PPLSS', preference: 'complementary', weight: 8 },
    ],
  },
  modern: {
    lots: [
      { code: 'F', preference: 'preferred', weight: 10 },
      { code: 'F848', preference: 'complementary', weight: 8 },
      { code: 'F482', preference: 'complementary', weight: 8 },
    ],
    some: [
      { code: 'S836', preference: 'preferred', weight: 10 },
      { code: '3STEP', preference: 'complementary', weight: 8 },
      { code: 'F4', preference: 'complementary', weight: 8 },
      { code: 'S', preference: 'expanded', weight: 6 },
    ],
    privacy: [
      { code: 'F1', preference: 'preferred', weight: 10 },
      { code: 'SHAK2', preference: 'complementary', weight: 8 },
      { code: '2PNGSS', preference: 'complementary', weight: 8 },
    ],
  },
  rustic: {
    lots: [
      { code: 'F48', preference: 'preferred', weight: 10 },
      { code: 'F482', preference: 'complementary', weight: 8 },
      { code: 'F', preference: 'complementary', weight: 8 },
      { code: 'F848', preference: 'expanded', weight: 7 },
    ],
    some: [
      { code: 'CR14', preference: 'preferred', weight: 10 },
      { code: 'CR14PL', preference: 'complementary', weight: 8 },
      { code: 'S', preference: 'complementary', weight: 8 },
      { code: 'F48', preference: 'expanded', weight: 6 },
    ],
    privacy: [
      { code: '2PPLSS', preference: 'preferred', weight: 10 },
      { code: 'SHAK2', preference: 'complementary', weight: 8 },
      { code: 'S1', preference: 'complementary', weight: 8 },
    ],
  },
  coastal: {
    lots: [
      { code: 'F', preference: 'preferred', weight: 10 },
      { code: 'F48', preference: 'complementary', weight: 8 },
      { code: 'F482', preference: 'complementary', weight: 8 },
      { code: 'F848', preference: 'expanded', weight: 7 },
    ],
    some: [
      { code: 'S', preference: 'preferred', weight: 10 },
      { code: 'CR14', preference: 'complementary', weight: 8 },
      { code: 'S2', preference: 'complementary', weight: 8 },
      { code: 'F48', preference: 'expanded', weight: 6 },
    ],
    privacy: [
      { code: 'SHAK2', preference: 'preferred', weight: 10 },
      { code: 'S1', preference: 'complementary', weight: 8 },
      { code: '2PNGSS', preference: 'complementary', weight: 8 },
    ],
  },
}

const paint = (id: string, palette: MatrixFinish['palette'], weight: number): MatrixFinish => ({ id: `paint-${id}`, palette, weight })
const stain = (id: string, weight: number): MatrixFinish => ({ id: `stain-${id}`, palette: 'wood', weight })

export const FINISH_POOLS: Record<StyleMood, MatrixFinish[]> = {
  timeless: [paint('white', 'light', 8), paint('eggshell', 'light', 8), paint('black', 'dark', 8), paint('navy', 'dark', 8), paint('iron-ore', 'dark', 7), stain('black-cherry', 7), stain('tobacco-road', 6)],
  warm: [paint('cozy-cottage', 'light', 8), paint('eggshell', 'light', 7), paint('white', 'light', 6), paint('forest', 'dark', 7), paint('coastal-plain', 'dark', 6), stain('nutmeg', 10), stain('cinnamon', 8), stain('toasted-caramel', 7)],
  bold: [paint('white', 'light', 7), paint('pewter', 'light', 6), paint('navy', 'dark', 9), paint('black', 'dark', 9), paint('forest', 'dark', 7), paint('iron-ore', 'dark', 6), stain('black-cherry', 7), stain('french-roast', 6)],
  modern: [paint('white', 'light', 9), paint('pewter', 'light', 7), paint('eggshell', 'light', 7), paint('black', 'dark', 9), paint('iron-ore', 'dark', 8), paint('navy', 'dark', 7), stain('french-roast', 5), stain('tobacco-road', 5)],
  rustic: [paint('white', 'light', 7), paint('cozy-cottage', 'light', 7), paint('forest', 'dark', 8), paint('black', 'dark', 7), paint('iron-ore', 'dark', 6), stain('nutmeg', 10), stain('cinnamon', 8), stain('natural-gold', 7)],
  coastal: [paint('white', 'light', 9), paint('eggshell', 'light', 8), paint('pewter', 'light', 6), paint('coastal-plain', 'dark', 8), paint('navy', 'dark', 7), stain('natural-gold', 6), stain('toasted-caramel', 5)],
}

export const HARDWARE_POOLS: Record<StyleMood, MatrixHardware[]> = {
  timeless: [
    { manufacturer: 'Schlage', style: 'Georgian Knob with Deadbolt', finishes: ['Satin Nickel', 'Matte Black'] },
    { manufacturer: 'Schlage', style: 'Plymouth Handleset', finishes: ['Satin Nickel', 'Matte Black'] },
    { manufacturer: 'Schlage', style: 'Camelot Handleset', finishes: ['Satin Nickel', 'Matte Black'] },
    { manufacturer: 'Baldwin', style: 'Adirondack', finishes: ['Dark Bronze'] },
    { manufacturer: 'Baldwin', style: 'Napa', finishes: ['Venetian Bronze', 'Satin Nickel'] },
  ],
  warm: [
    { manufacturer: 'Schlage', style: 'Camelot Handleset', finishes: ['Satin Nickel', 'Matte Black'] },
    { manufacturer: 'Schlage', style: 'Georgian Knob with Deadbolt', finishes: ['Satin Nickel', 'Matte Black'] },
    { manufacturer: 'Schlage', style: 'Plymouth Handleset', finishes: ['Satin Nickel'] },
    { manufacturer: 'Baldwin', style: 'Napa', finishes: ['Venetian Bronze', 'Satin Nickel'] },
    { manufacturer: 'Baldwin', style: 'La Jolla', finishes: ['Venetian Bronze', 'Satin Nickel'] },
    { manufacturer: 'Baldwin', style: 'Adirondack', finishes: ['Dark Bronze'] },
  ],
  bold: [
    { manufacturer: 'Schlage', style: 'Camelot Handleset', finishes: ['Matte Black', 'Satin Nickel'] },
    { manufacturer: 'Schlage', style: 'Century Handleset', finishes: ['Matte Black', 'Satin Nickel'] },
    { manufacturer: 'Baldwin', style: 'Santa Cruz', finishes: ['Matte Black', 'Venetian Bronze'] },
    { manufacturer: 'Baldwin', style: 'Longview', finishes: ['Dark Bronze'] },
  ],
  modern: [
    { manufacturer: 'Schlage', style: 'Century Handleset', finishes: ['Matte Black', 'Satin Nickel'] },
    { manufacturer: 'Schlage', style: 'Latitude Lever with Deadbolt', finishes: ['Matte Black', 'Satin Nickel'] },
    { manufacturer: 'Baldwin', style: 'Santa Cruz', finishes: ['Matte Black', 'Satin Nickel'] },
    { manufacturer: 'Baldwin', style: 'La Jolla', finishes: ['Satin Nickel', 'Matte Black'] },
  ],
  rustic: [
    { manufacturer: 'Schlage', style: 'Plymouth Handleset', finishes: ['Matte Black', 'Satin Nickel'] },
    { manufacturer: 'Schlage', style: 'Camelot Handleset', finishes: ['Matte Black'] },
    { manufacturer: 'Schlage', style: 'Georgian Knob with Deadbolt', finishes: ['Matte Black'] },
    { manufacturer: 'Baldwin', style: 'Longview', finishes: ['Dark Bronze'] },
    { manufacturer: 'Baldwin', style: 'Adirondack', finishes: ['Dark Bronze'] },
    { manufacturer: 'Baldwin', style: 'Napa', finishes: ['Venetian Bronze'] },
  ],
  coastal: [
    { manufacturer: 'Schlage', style: 'Latitude Lever with Deadbolt', finishes: ['Satin Nickel', 'Matte Black'] },
    { manufacturer: 'Schlage', style: 'Century Handleset', finishes: ['Satin Nickel', 'Matte Black'] },
    { manufacturer: 'Schlage', style: 'Plymouth Handleset', finishes: ['Satin Nickel'] },
    { manufacturer: 'Baldwin', style: 'La Jolla', finishes: ['Satin Nickel', 'Matte Black'] },
    { manufacturer: 'Baldwin', style: 'Santa Cruz', finishes: ['Satin Nickel', 'Matte Black'] },
  ],
}

export const GRID_BY_MOOD: Record<StyleMood, string> = {
  timeless: '6 Lite', warm: '4 Lite', bold: '8 Lite', modern: '4 Lite', rustic: '4 Lite', coastal: '4 Lite',
}

/** Workbook diversity weights. They sum to 100. */
export const DIVERSITY_WEIGHTS = { design: 30, color: 25, glass: 15, sidelite: 15, hardware: 10, material: 5 } as const
