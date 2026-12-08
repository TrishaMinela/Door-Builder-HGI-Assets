import type { DoorBuilderDraftConfiguration } from '../utils/doorBuilderDraft'

export type PopularStyle = {
  id: string
  name: string
  detail: string
  thumbnail: string
  configuration: DoorBuilderDraftConfiguration
}

const baseConfiguration: DoorBuilderDraftConfiguration = {
  selectedDoorConfigurationType: 'single',
  styleId: '',
  doorLineId: '',
  grainId: '',
  sidelites: 'none',
  sideliteStyleId: '',
  sideliteGlassCategory: '',
  sideliteGlassId: '',
  sideliteGlassGroupKey: '',
  sideliteGlassVariantConfirmed: false,
  sideliteGridLocation: '',
  sideliteGridStyle: '',
  sideliteGridPattern: '',
  sideliteGridColor: '',
  sideliteGridWidth: '',
  selectedFinishType: 'paint',
  selectedPaint: '',
  selectedStain: '',
  jambType: 'timber',
  jambFinishType: 'paint',
  jambFinishColor: '',
  jambFinishOverridden: false,
  selectedGlassCategory: '',
  glassId: '',
  selectedGlassGroupKey: '',
  glassVariantConfirmed: false,
  glassFrameColorMode: 'match-door',
  glassFrameFinishId: '',
  glassFrameFinishType: 'paint',
  gridPathId: '',
  gridStyle: '',
  gridPattern: '',
  gridColor: '',
  gridWidth: '',
  hardwareId: '',
  doubleDoorLockPrep: '',
  doorSwingId: 'LHI',
}

const smoothSteel = '20-gauge-smooth-steel'
const centuryMatteBlack = 'schlage-century-handleset-matte-black-left'
const blackPaint = 'paint-black'

function style(
  id: string,
  name: string,
  detail: string,
  thumbnail: string,
  configuration: Partial<DoorBuilderDraftConfiguration>,
): PopularStyle {
  const next = { ...baseConfiguration, ...configuration }
  const finishId = next.selectedFinishType === 'stain' ? next.selectedStain : next.selectedPaint
  return {
    id,
    name,
    detail,
    thumbnail,
    configuration: {
      ...next,
      jambFinishType: next.selectedFinishType || 'paint',
      jambFinishColor: finishId,
      glassFrameFinishId: finishId,
      glassFrameFinishType: next.selectedFinishType === 'stain' ? 'stain' : 'paint',
    },
  }
}

/**
 * Customer-facing quick starts. Every id is a real catalog value.
 * Forest is the paint named "Forest" (there is no separate "Forest green").
 * Swing is Left Hand Inswing on every preset; only the farmhouse build named it,
 * and the others use that same exterior handing.
 * Retro Stepped Lites uses Chinchilla. Frosted artwork exists, but Frosted is
 * not in the customer glass list, so the preset uses the privacy glass that is.
 */
export const POPULAR_STYLES: PopularStyle[] = [
  style(
    'modern-farmhouse',
    'Modern Farmhouse',
    'Black 3/4 lite',
    '/popular-styles/01-modern-farmhouse.png',
    {
      styleId: 'f48-3-4-lite',
      doorLineId: smoothSteel,
      selectedPaint: blackPaint,
      selectedGlassCategory: 'clear',
      glassId: 'f48-clear-grids',
      selectedGlassGroupKey: 'clear-glass-with-grids',
      glassVariantConfirmed: true,
      gridPathId: 'sdl',
      gridPattern: '4 Lite',
      hardwareId: centuryMatteBlack,
    },
  ),
  style(
    'craftsman',
    'Craftsman',
    'Fir with nutmeg stain',
    '/popular-styles/02-craftsman.png',
    {
      styleId: 'cr14-craftsman-1-4-rectangle',
      doorLineId: 'signature-series',
      grainId: 'Fir',
      selectedFinishType: 'stain',
      selectedStain: 'stain-nutmeg',
      selectedGlassCategory: 'clear',
      glassId: 'cr14-divided-lites',
      selectedGlassGroupKey: 'craftsman-divided-lites',
      glassVariantConfirmed: true,
      hardwareId: 'baldwin-adirondack-dark-bronze-right',
    },
  ),
  style(
    'farmhouse-sidelites',
    'Farmhouse with Sidelites',
    'Forest, two sidelites',
    '/popular-styles/03-farmhouse-sidelites.png',
    {
      styleId: 'f48-3-4-lite',
      doorLineId: smoothSteel,
      sidelites: 'both-sides',
      sideliteStyleId: 'f48sl',
      sideliteGlassCategory: 'clear',
      sideliteGlassId: 'clear-grids',
      sideliteGlassGroupKey: 'clear glass with grids',
      sideliteGlassVariantConfirmed: true,
      sideliteGridLocation: 'sdl',
      sideliteGridPattern: '4 Lite',
      selectedPaint: 'paint-forest',
      selectedGlassCategory: 'clear',
      glassId: 'f48-clear-grids',
      selectedGlassGroupKey: 'clear-glass-with-grids',
      glassVariantConfirmed: true,
      gridPathId: 'sdl',
      gridPattern: '4 Lite',
      hardwareId: centuryMatteBlack,
    },
  ),
  style(
    'french-double',
    'French Double Door',
    'Black, locks on both doors',
    '/popular-styles/04-french-double.png',
    {
      selectedDoorConfigurationType: 'french',
      styleId: 'f-full-lite',
      doorLineId: smoothSteel,
      selectedPaint: blackPaint,
      selectedGlassCategory: 'clear',
      glassId: 'f-clear-grids',
      selectedGlassGroupKey: 'clear-glass-with-grids',
      glassVariantConfirmed: true,
      gridPathId: 'sdl',
      gridPattern: '8 Lite',
      hardwareId: centuryMatteBlack,
      doubleDoorLockPrep: 'DDLLBO',
    },
  ),
  style(
    'stacked-3-lite',
    'Stacked 3 Lite',
    'Black, clear low-E',
    '/popular-styles/05-stacked-3-lite.png',
    {
      styleId: '3lt-stacked-3-lite',
      doorLineId: smoothSteel,
      selectedPaint: blackPaint,
      selectedGlassCategory: 'retro',
      glassId: 'clear-low-e',
      selectedGlassGroupKey: 'clear-glass',
      glassVariantConfirmed: true,
      hardwareId: centuryMatteBlack,
    },
  ),
  style(
    'retro-red-stacked-4-lite',
    'Retro Red Stacked 4 Lite',
    'Positive Red, stacked lites',
    '/popular-styles/06-retro-red-stacked-4-lite.png',
    {
      styleId: '4lt-stacked-4-lite',
      doorLineId: smoothSteel,
      selectedPaint: 'paint-positive-red',
      selectedGlassCategory: 'retro',
      glassId: 'clear-low-e',
      selectedGlassGroupKey: 'clear-glass',
      glassVariantConfirmed: true,
      hardwareId: 'schlage-accent-lever-with-deadbolt-satin-nickel-left',
    },
  ),
  style(
    'retro-stepped-lites',
    'Retro Stepped Lites',
    'Orange Krate, chinchilla glass',
    '/popular-styles/07-retro-stepped-lites.png',
    {
      styleId: '3step-three-lite-stepping-down-from-lock-side',
      doorLineId: smoothSteel,
      selectedPaint: 'paint-orange-krate',
      selectedGlassCategory: 'retro',
      glassId: 'chinchilla',
      selectedGlassGroupKey: 'chinchilla',
      glassVariantConfirmed: true,
      hardwareId: 'schlage-accent-lever-with-deadbolt-matte-black-left',
    },
  ),
  style(
    'navy-sidelites',
    'Navy with Sidelites',
    'Navy, full lite, two sidelites',
    '/popular-styles/08-navy-sidelites.png',
    {
      styleId: 'f-full-lite',
      doorLineId: smoothSteel,
      sidelites: 'both-sides',
      sideliteStyleId: 'fsl',
      sideliteGlassCategory: 'clear',
      sideliteGlassId: 'clear-grids',
      sideliteGlassGroupKey: 'clear glass with grids',
      sideliteGlassVariantConfirmed: true,
      sideliteGridLocation: 'sdl',
      sideliteGridPattern: '5 Lite',
      selectedPaint: 'paint-navy',
      selectedGlassCategory: 'clear',
      glassId: 'f-clear-grids',
      selectedGlassGroupKey: 'clear-glass-with-grids',
      glassVariantConfirmed: true,
      gridPathId: 'sdl',
      gridPattern: '15 Lite',
      hardwareId: 'schlage-camelot-handleset-bright-brass-left',
    },
  ),
  style(
    'mahogany-half-lite',
    'Mahogany Half Lite',
    'French Roast stain',
    '/popular-styles/09-mahogany-half-lite.png',
    {
      styleId: 's-half-lite',
      doorLineId: 'signature-series',
      grainId: 'Mahogany',
      selectedFinishType: 'stain',
      selectedStain: 'stain-french-roast',
      selectedGlassCategory: 'clear',
      glassId: 's-clear-grids',
      selectedGlassGroupKey: 'clear-glass-with-grids',
      glassVariantConfirmed: true,
      gridPathId: 'sdl',
      gridPattern: '9 Lite',
      hardwareId: 'baldwin-santa-cruz-venetian-bronze-right',
    },
  ),
  style(
    'light-oak-full-lite',
    'Light Oak Full Lite',
    'Harvest Wheat stain',
    '/popular-styles/10-light-oak-full-lite.png',
    {
      styleId: 'f-full-lite',
      doorLineId: 'signature-series',
      grainId: 'Oak',
      selectedFinishType: 'stain',
      selectedStain: 'stain-harvest-wheat',
      selectedGlassCategory: 'clear',
      glassId: 'f-clear-no-grids',
      selectedGlassGroupKey: 'clear-glass-with-no-grids',
      glassVariantConfirmed: true,
      hardwareId: centuryMatteBlack,
    },
  ),
  style(
    'cottage-craftsman',
    'Cottage Craftsman',
    'Sage green, divided lites',
    '/popular-styles/11-cottage-craftsman.png',
    {
      styleId: 'cr14pl-craftsman-1-4-cottage',
      doorLineId: smoothSteel,
      selectedPaint: 'paint-coastal-plain',
      selectedGlassCategory: 'clear',
      glassId: 'cr14-divided-lites',
      selectedGlassGroupKey: 'craftsman-divided-lites',
      glassVariantConfirmed: true,
      hardwareId: 'baldwin-adirondack-dark-bronze-right',
    },
  ),
  style(
    'savannah-door',
    'Savannah Door',
    'Iron Ore, full lite',
    '/popular-styles/12-savannah-door.png',
    {
      selectedDoorConfigurationType: 'savannah',
      styleId: 'f-full-lite',
      doorLineId: smoothSteel,
      selectedPaint: 'paint-iron-ore',
      selectedGlassCategory: 'clear',
      glassId: 'f-clear-no-grids',
      selectedGlassGroupKey: 'clear-glass-with-no-grids',
      glassVariantConfirmed: true,
      hardwareId: 'schlage-plymouth-handleset-satin-nickel-left',
      // Savannah always uses the operating-leaf lock. The builder sets this
      // itself, so the preset stores the same value.
      doubleDoorLockPrep: 'DDLLAC',
    },
  ),
  style(
    'classic-six-panel',
    'Classic Six Panel',
    'Wineberry, no glass',
    '/popular-styles/13-classic-six-panel.png',
    {
      styleId: 's1-six-panel-no-glass',
      doorLineId: smoothSteel,
      selectedPaint: 'paint-wineberry',
      hardwareId: 'schlage-georgian-knob-with-deadbolt-bright-brass-left',
    },
  ),
  style(
    'flat-panel-slab',
    'Flat Panel Slab',
    'Iron Ore, no glass',
    '/popular-styles/14-flat-panel-slab.png',
    {
      styleId: 'f1-flush-no-glass',
      doorLineId: smoothSteel,
      selectedPaint: 'paint-iron-ore',
      hardwareId: 'schlage-latitude-lever-with-deadbolt-satin-nickel-left',
    },
  ),
  style(
    'retro-twin-lite',
    'Retro Twin Lite',
    'Blue Bayou, full twin lite',
    '/popular-styles/15-retro-twin-lite.png',
    {
      styleId: 'f764-full-twin-lite',
      doorLineId: smoothSteel,
      selectedPaint: 'paint-blue-bayou',
      selectedGlassCategory: 'retro',
      glassId: 'clear-low-e',
      selectedGlassGroupKey: 'clear-glass',
      glassVariantConfirmed: true,
      hardwareId: 'schlage-century-trim-with-latitude-lever-satin-nickel-left',
    },
  ),
]

export function popularStyleIdMatching(configuration: DoorBuilderDraftConfiguration) {
  const keys = Object.keys(baseConfiguration) as (keyof DoorBuilderDraftConfiguration)[]
  return POPULAR_STYLES.find((style) => keys.every((key) => style.configuration[key] === configuration[key]))?.id ?? null
}
