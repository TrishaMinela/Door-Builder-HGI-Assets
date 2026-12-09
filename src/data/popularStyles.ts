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
 * Every preset is one door, with no sidelites. Forest is the paint named "Forest".
 * Swing is Left Hand Inswing on every preset.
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
    'stacked-3-lite',
    'Stacked 3 Lite',
    'Black, clear low-E',
    '/popular-styles/03-stacked-3-lite.png',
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
    'brushed-majestic',
    'Majestic Full Lite',
    'Navy, Majestic nickel',
    '/popular-styles/04-brushed-majestic.png',
    {
      styleId: 'f-full-lite',
      doorLineId: 'brushed-smooth-fiberglass',
      selectedPaint: 'paint-navy',
      selectedGlassCategory: 'decorative',
      glassId: 'majestic-nickel',
      selectedGlassGroupKey: 'majestic',
      glassVariantConfirmed: true,
      hardwareId: 'schlage-century-handleset-satin-nickel-left',
    },
  ),
  style(
    'cherry-plank',
    'Cherry Plank',
    'Nutmeg, no glass',
    '/popular-styles/05-cherry-plank.png',
    {
      styleId: '2pplss-2-panel-plank-no-glass',
      doorLineId: 'signature-series',
      grainId: 'Cherry',
      selectedFinishType: 'stain',
      selectedStain: 'stain-nutmeg',
      hardwareId: 'schlage-latitude-lever-with-deadbolt-satin-nickel-left',
    },
  ),
  style(
    'shaker-eggshell',
    'Shaker',
    'Eggshell, three panels',
    '/popular-styles/06-shaker-eggshell.png',
    {
      styleId: 'shak3-3-panel-shaker',
      doorLineId: '22-gauge-steel',
      selectedPaint: 'paint-eggshell',
      hardwareId: centuryMatteBlack,
    },
  ),
  style(
    'colonial-white',
    'Colonial Six Panel',
    'White, no glass',
    '/popular-styles/07-colonial-white.png',
    {
      styleId: 's1-six-panel-no-glass',
      doorLineId: smoothSteel,
      selectedPaint: 'paint-white',
      hardwareId: 'schlage-latitude-lever-with-deadbolt-matte-black-left',
    },
  ),
  style(
    'textured-half-chinchilla',
    'Textured Half Lite',
    'Black, chinchilla glass',
    '/popular-styles/08-textured-half-chinchilla.png',
    {
      styleId: 's-half-lite',
      doorLineId: 'textured-fiberglass',
      selectedPaint: blackPaint,
      selectedGlassCategory: 'privacy',
      glassId: 'chinchilla',
      selectedGlassGroupKey: 'chinchilla',
      glassVariantConfirmed: true,
      hardwareId: 'schlage-century-handleset-satin-nickel-left',
    },
  ),
  style(
    'mahogany-three-panel',
    'Mahogany Three Panel',
    'Tobacco Road, no glass',
    '/popular-styles/09-mahogany-three-panel.png',
    {
      styleId: '3png-3-panel-no-glass',
      doorLineId: 'signature-series',
      grainId: 'Mahogany',
      selectedFinishType: 'stain',
      selectedStain: 'stain-tobacco-road',
      hardwareId: 'baldwin-napa-venetian-bronze-right',
    },
  ),
  style(
    'oak-full-lite',
    'Oak Full Lite',
    'Harvest wheat, clear glass',
    '/popular-styles/10-oak-full-lite.png',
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
      hardwareId: 'baldwin-napa-satin-nickel-right',
    },
  ),
  style(
    'diamond-lite',
    'Diamond Lite',
    'Forest, clear glass',
    '/popular-styles/11-diamond-lite.png',
    {
      styleId: 'f2-diamond',
      doorLineId: smoothSteel,
      selectedPaint: 'paint-forest',
      selectedGlassCategory: 'clear',
      glassId: 'clear',
      selectedGlassGroupKey: 'clear-glass',
      glassVariantConfirmed: true,
      hardwareId: 'baldwin-longview-dark-bronze-right',
    },
  ),
  style(
    'twin-lite',
    'Twin Lite',
    'Iron ore, rain glass',
    '/popular-styles/12-twin-lite.png',
    {
      styleId: 'f764-full-twin-lite',
      doorLineId: 'brushed-smooth-fiberglass',
      selectedPaint: 'paint-iron-ore',
      selectedGlassCategory: 'privacy',
      glassId: 'rain',
      selectedGlassGroupKey: 'rain',
      glassVariantConfirmed: true,
      hardwareId: 'schlage-century-trim-with-latitude-lever-satin-nickel-left',
    },
  ),
  style(
    'eight-panel',
    'Eight Panel',
    'Wicker, no glass',
    '/popular-styles/13-eight-panel.png',
    {
      styleId: 'e1-eight-panel-no-glass',
      doorLineId: '22-gauge-steel',
      selectedPaint: 'paint-wicker',
      hardwareId: 'schlage-century-trim-with-latitude-lever-matte-black-left',
    },
  ),
  style(
    'craftsman-cottage',
    'Craftsman Cottage',
    'Clay, Bay Point glass',
    '/popular-styles/14-craftsman-cottage.png',
    {
      styleId: 'cr14pl-craftsman-1-4-cottage',
      doorLineId: smoothSteel,
      selectedPaint: 'paint-clay',
      selectedGlassCategory: 'decorative',
      glassId: 'bay-point',
      selectedGlassGroupKey: 'bay-point',
      glassVariantConfirmed: true,
      hardwareId: 'baldwin-adirondack-dark-bronze-right',
    },
  ),
  style(
    'colonial-toplights',
    'Colonial Toplights',
    'Eldridge gray, clear glass',
    '/popular-styles/15-colonial-toplights.png',
    {
      styleId: 's2-two-lights-top-of-6-panel-door',
      doorLineId: smoothSteel,
      selectedPaint: 'paint-eldridge-gray',
      selectedGlassCategory: 'clear',
      glassId: 'clear',
      selectedGlassGroupKey: 'clear-glass',
      glassVariantConfirmed: true,
      hardwareId: 'schlage-latitude-lever-with-deadbolt-satin-nickel-left',
    },
  ),

]

export function popularStyleIdMatching(configuration: DoorBuilderDraftConfiguration) {
  const keys = Object.keys(baseConfiguration) as (keyof DoorBuilderDraftConfiguration)[]
  return POPULAR_STYLES.find((style) => keys.every((key) => style.configuration[key] === configuration[key]))?.id ?? null
}
