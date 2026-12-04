import { glassOptions } from '../../data/options.js'
import { doorStyles, finishes } from '../../data/options.js'
import { autoGrainForDoorLine, finishesForStyle } from '../../data/productCatalog.js'
import { resolveHardwareOption } from '../../data/hardware.js'
import { isCustomerSelectableGlass } from '../../data/customerGlassAvailability.js'
import type { DoorBuilderDraftConfiguration } from '../../utils/doorBuilderDraft.js'
import type { GridPattern } from '../../types.js'
import type { SideliteStyleId } from '../../data/sideliteAssets.js'
import { cr14slGlassOptions } from '../../data/cr14slGlass.js'
import { f48slGlassOptions } from '../../data/f48slGlass.js'
import { fslGlassOptions } from '../../data/fslGlass.js'
import { s2slGlassOptions } from '../../data/s2slGlass.js'
import { sslGlassOptions } from '../../data/sslGlass.js'
import {
  AESTHETIC_STYLES,
  FINISH_WEIGHTS,
  GRID_PATTERNS,
  HARDWARE_WEIGHTS,
  SIDELITE_FOR_DOOR,
  finishWeight,
  glassFit,
  lineWeight,
  styleWeight,
  type HardwarePreference,
} from './aestheticWeights.js'
import { configurationMatchesStructure, type KnownStructure } from './entranceStructure.js'
import type { Recipe } from './recipes.js'
import { recipeById } from './recipes.js'
import { resolveRecommendation, type ResolvedRecommendation } from './resolveRecommendation.js'
import type { HouseReading, LightPreference, StyleMood } from './types.js'

const LINES = ['20-gauge-smooth-steel', '22-gauge-steel', 'brushed-smooth-fiberglass', 'textured-fiberglass', 'signature-series']
const ROLES = ['best', 'alternative', 'complementary'] as const
const DARK_FINISH = /black|navy|forest|iron|mocha|brown|wine|musket|cherry|tobacco|auburn/
const LIGHT_FINISH = /white|eggshell|cozy|coastal|pewter|wicker|daffodil|gold/
const sideliteGlass = {
  fsl: fslGlassOptions,
  f48sl: f48slGlassOptions,
  ssl: sslGlassOptions,
  s2sl: s2slGlassOptions,
  cr14sl: cr14slGlassOptions,
}

export type RankedRecommendation = ResolvedRecommendation & {
  matchRole: (typeof ROLES)[number]
  finishOnlyFallback: boolean
}

type Built = {
  door: ResolvedRecommendation
  code: string
  score: number
  glassPoints: number
}

const resolvedCache = new Map<string, ResolvedRecommendation | null>()

function houseSignals(house: HouseReading) {
  const siding = house.siding.toLowerCase()
  const text = `${siding} ${house.trim} ${house.architecture}`.toLowerCase()
  return {
    lightSiding: /white|cream|beige|ivory|pale|yellow|clapboard/.test(siding) && !/brick/.test(siding),
    darkSiding: /black|charcoal|dark|navy|brown|green|blue|brick/.test(text),
    brick: /brick|\bred\b/.test(text),
    wood: /wood|stone|cedar|timber|\blog\b|natural/.test(text),
  }
}

/** House color moves the finish score. The photo's siding, trim, and architecture text are enough. */
export function finishScore(mood: StyleMood, finishId: string, house: HouseReading) {
  const signals = houseSignals(house)
  let score = finishWeight(mood, finishId)
  const dark = DARK_FINISH.test(finishId)
  const light = LIGHT_FINISH.test(finishId)
  const stain = finishId.startsWith('stain-')
  if (signals.lightSiding && dark) score += 12
  if (signals.lightSiding && light) score -= 6
  if ((signals.darkSiding || signals.brick) && light) score += 12
  if ((signals.darkSiding || signals.brick) && dark && !signals.lightSiding) score -= 4
  if (signals.wood && stain) score += mood === 'warm' || mood === 'rustic' ? 14 : 4
  if (signals.lightSiding && /white|eggshell|cozy/.test(finishId)) score -= 4
  return score
}

function rankedFinishes(mood: StyleMood, house: HouseReading, allowed: Set<string>) {
  const weighted = FINISH_WEIGHTS[mood].map((item) => item.id).filter((id) => allowed.has(id))
  const rest = [...allowed].filter((id) => !weighted.includes(id))
  return [...weighted, ...rest.sort()].sort((a, b) => finishScore(mood, b, house) - finishScore(mood, a, house) || a.localeCompare(b))
}

function glassChoices(code: string) {
  const overlaid = glassOptions.filter((glass) => glass.overlaysByDoorStyle[code] && isCustomerSelectableGlass(glass))
  const clear = overlaid.filter((glass) => /clear/i.test(`${glass.id} ${glass.name}`))
  const privacy = overlaid.filter((glass) => glass.id === 'rain' || /rain|chinchilla/i.test(glass.name))
  const decorative = overlaid.filter((glass) => !clear.includes(glass) && !privacy.includes(glass))
  const picked = [
    clear.find((glass) => /no-grid|no grid/i.test(`${glass.id} ${glass.name}`)) ?? clear[0],
    clear.find((glass) => /grid/i.test(glass.id) && !/no-grid/i.test(glass.id)),
    privacy[0],
    decorative[0],
  ]
  return [...new Set(picked.filter((glass): glass is NonNullable<typeof glass> => Boolean(glass)).map((glass) => glass.id))]
}

function sideliteGlassId(slab: SideliteStyleId, mainGlassId: string, privacy: boolean) {
  const options = sideliteGlass[slab].filter((item) => isCustomerSelectableGlass(item))
  if (privacy) {
    const match = options.find((item) => item.category === 'privacy')
    if (match) return { id: match.id, grids: false }
  }
  const wantsGrids = /grid/i.test(mainGlassId) && !/no-grid/i.test(mainGlassId)
  if (wantsGrids) {
    const grids = options.find((item) => item.id === 'clear-grids')
    if (grids) return { id: grids.id, grids: true }
  }
  const clear = options.find((item) => item.id === 'clear-no-grids' || item.id === 'clear')
  return { id: clear?.id ?? options[0]?.id ?? '', grids: false }
}

function hardwareId(mood: StyleMood, finishId: string) {
  const door = DARK_FINISH.test(finishId) && !LIGHT_FINISH.test(finishId) ? 'dark' : 'light'
  const ranked = [...HARDWARE_WEIGHTS[mood]].sort((a, b) => {
    const family = (item: HardwarePreference) => item.door === door ? 20 : 0
    return family(b) + b.weight - (family(a) + a.weight)
  })
  for (const choice of ranked) {
    const option = resolveHardwareOption(choice.manufacturer, choice.style, choice.finish, choice.handing)
    if (option) return option.id
  }
  return ''
}

function grainsFor(styleCode: string, lineId: string, styleId: string) {
  const style = doorStyles.find((item) => item.id === styleId)
  if (!style) return []
  if (lineId !== 'signature-series') {
    const grain = autoGrainForDoorLine(style, lineId)
    return [grain ?? '']
  }
  const grains = new Set<string>()
  for (const variant of style.variants) {
    if (variant.code !== styleCode || !variant.lineId.startsWith('signature-')) continue
    for (const grain of variant.grains) grains.add(grain)
  }
  return [...grains]
}

function blankDraft(patch: Partial<DoorBuilderDraftConfiguration>): DoorBuilderDraftConfiguration {
  return {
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
    ...patch,
  }
}

function buildRecipe(code: string, finishId: string, light: LightPreference, mood: StyleMood, draft: DoorBuilderDraftConfiguration): Recipe {
  return {
    id: `entrance-${mood}-${code}-${draft.doorLineId}-${finishId}-${draft.glassId || 'none'}-${draft.sidelites}-${draft.hardwareId}-${draft.gridPattern || 'none'}`,
    title: code,
    moods: [mood],
    light,
    opening: draft.selectedDoorConfigurationType === 'french' ? 'double' : draft.sidelites === 'none' ? 'single' : 'sidelites',
    styleCode: code,
    defaultFinishId: finishId,
    allowedFinishIds: [finishId],
    draft,
  }
}

function resolveDraft(recipe: Recipe, finishId: string, house: HouseReading, mood: StyleMood) {
  const key = JSON.stringify({ id: recipe.id, finishId, code: recipe.styleCode })
  if (resolvedCache.has(key)) return resolvedCache.get(key) ?? null
  const door = resolveRecommendation(recipe, finishId, '', house, mood)
  resolvedCache.set(key, door)
  return door
}

function styleRecord(code: string) {
  return doorStyles.find((style) => style.variants.some((variant) => variant.code === code)) ?? null
}

function consider(
  built: Built[],
  seen: Set<string>,
  mood: StyleMood,
  light: LightPreference,
  house: HouseReading,
  structure: KnownStructure,
  code: string,
  finishIds: string[],
) {
  const style = styleRecord(code)
  if (!style) return
  const needsGlass = style.variants.some((variant) => variant.code === code) && glassChoices(code).length > 0 && !PANEL_CODES.has(code)
  const glassIds = needsGlass ? orderedGlass(code, light, mood) : ['']
  if (needsGlass && glassIds.length === 0) return
  const slab = SIDELITE_FOR_DOOR[code]
  const sideliteMode = structure.sidelites === 'both'
    ? 'both-sides'
    : structure.sidelites === 'none'
      ? 'none'
      : structure.doorStructure === 'double'
        ? (structure.sidelites === 'left' ? 'hinge-side' : 'lock-side')
        : structure.sidelites
  for (const lineId of [...LINES].sort((a, b) => lineWeight(mood, b) - lineWeight(mood, a))) {
    if (!style.variants.some((variant) => (lineId === 'signature-series' ? variant.lineId.startsWith('signature-') : variant.lineId === lineId) && variant.code === code)) continue
    for (const grain of grainsFor(code, lineId, style.id)) {
      const allowed = new Set(finishesForStyle(style, finishes, lineId, grain || null).map((finish) => finish.id))
      const orderedFinishes = rankedFinishes(mood, house, allowed).filter((id) => finishIds.includes(id) || finishIds.length === 0)
      const finishList = (finishIds.length ? orderedFinishes.filter((id) => finishIds.includes(id)) : orderedFinishes).slice(0, 2)
      let savedFinishes = 0
      for (const [finishIndex, finishId] of finishList.entries()) {
        if (!allowed.has(finishId)) continue
        const handle = hardwareId(mood, finishId)
        if (!handle) continue
        let savedThisFinish = false
        for (const glassId of glassIds) {
          const privacy = light === 'privacy' && !/clear/i.test(glassId) && glassId !== ''
          const side = structure.sidelites === 'none' || !slab ? null : sideliteGlassId(slab, glassId, privacy || /rain|chinchilla/i.test(glassId))
          if (structure.sidelites !== 'none' && (!side || !side.id)) continue
          const grids = /grid/i.test(glassId) && !/no-grid/i.test(glassId)
          const draft = blankDraft({
            selectedDoorConfigurationType: structure.doorStructure === 'double' ? 'french' : 'single',
            doorLineId: lineId,
            grainId: grain,
            selectedGlassCategory: glassId ? (privacy ? 'privacy' : /grid|clear/i.test(glassId) ? 'clear' : 'decorative') : '',
            glassId,
            glassVariantConfirmed: Boolean(glassId),
            gridPathId: grids ? 'sdl' : '',
            gridPattern: grids ? GRID_PATTERNS[mood] as GridPattern : '',
            hardwareId: handle,
            doubleDoorLockPrep: structure.doorStructure === 'double' ? 'DDLLBO' : '',
            sidelites: sideliteMode,
            ...(side ? {
              sideliteStyleId: slab,
              sideliteGlassCategory: side.grids ? 'clear' : privacy ? 'privacy' : 'clear',
              sideliteGlassId: side.id,
              sideliteGlassGroupKey: side.id,
              sideliteGlassVariantConfirmed: true,
              sideliteGridLocation: side.grids ? 'sdl' : '',
              sideliteGridPattern: side.grids ? GRID_PATTERNS[mood] as GridPattern : '',
            } : {}),
          })
          const recipe = buildRecipe(code, finishId, light, mood, draft)
          const door = resolveDraft(recipe, finishId, house, mood)
          if (!door || !configurationMatchesStructure(door.configuration, structure)) continue
          const identity = `${code}|${door.configuration.style.id}|${lineId}|${finishId}|${glassId}|${structure.sidelites}`
          if (seen.has(identity)) continue
          seen.add(identity)
          const points = glassFit(light, code)
          const score = styleWeight(mood, code) * 4 + points * 8 + lineWeight(mood, lineId) + finishScore(mood, finishId, house) - finishIndex * 30
          built.push({ door, code, score, glassPoints: points })
          savedThisFinish = true
          break
        }
        if (savedThisFinish) savedFinishes += 1
        if (savedFinishes >= 2) return
      }
    }
  }
}

const PANEL_CODES = new Set(['F1', 'S1', 'E1', 'N1', 'SHAK1', 'SHAK2', 'SHAK3', '2PPLSS', '2PNGSS', '3PNG'])

function orderedGlass(code: string, light: LightPreference, mood: StyleMood) {
  const ids = glassChoices(code)
  const privacy = ids.filter((id) => /rain|chinchilla/i.test(id))
  const clear = ids.filter((id) => /clear/i.test(id))
  const decorative = ids.filter((id) => !privacy.includes(id) && !clear.includes(id))
  const grids = clear.filter((id) => /grid/i.test(id) && !/no-grid/i.test(id))
  const open = clear.filter((id) => !grids.includes(id))
  const preferGrids = light !== 'privacy' && (mood === 'timeless' || mood === 'rustic' || mood === 'warm')
  const ordered = light === 'privacy'
    ? [...privacy, ...open, ...grids, ...decorative]
    : preferGrids
      ? [...grids, ...open, ...decorative, ...privacy]
      : [...open, ...grids, ...decorative, ...privacy]
  return [...new Set(ordered)]
}

function codesFor(mood: StyleMood) {
  const own = AESTHETIC_STYLES[mood].map((item) => item.code)
  const others = Object.values(AESTHETIC_STYLES).flatMap((list) => list.map((item) => item.code))
  return [...new Set([...own, ...others])]
}

export function recommendEntrances(input: {
  mood: StyleMood
  light: LightPreference
  house: HouseReading
  structure: KnownStructure
  picks?: readonly { id?: string; recipeId?: string; finishId?: string; reason?: string }[]
}): RankedRecommendation[] {
  const { mood, light, house, structure } = input
  const built: Built[] = []
  const seen = new Set<string>()
  for (const code of codesFor(mood)) consider(built, seen, mood, light, house, structure, code, [])
  for (const pick of input.picks ?? []) {
    const recipe = recipeById(String(pick.id || pick.recipeId || ''))
    const finishId = String(pick.finishId || recipe?.defaultFinishId || '')
    if (!recipe || !finishId) continue
    const door = resolveRecommendation(recipe, finishId, String(pick.reason || ''), house, mood)
    if (!door || !configurationMatchesStructure(door.configuration, structure)) continue
    const code = door.configuration.product.styleCodes[0] || recipe.styleCode
    built.push({
      door,
      code,
      score: styleWeight(mood, code) * 4 + glassFit(light, code) * 8 + finishScore(mood, door.finish.id, house),
      glassPoints: glassFit(light, code),
    })
  }
  const inMood = new Set(AESTHETIC_STYLES[mood].map((item) => item.code))
  const ranked = [...built].sort((a, b) => {
    const moodBias = (item: Built) => inMood.has(item.code) ? 50 : 0
    return (moodBias(b) + b.score) - (moodBias(a) + a.score) || b.glassPoints - a.glassPoints || a.code.localeCompare(b.code)
  })
  const picked: Built[] = []
  const styles = new Set<string>()
  const take = (allowRepeat: boolean) => {
    for (const candidate of ranked) {
      if (picked.length >= 3) return
      const styleId = candidate.door.configuration.style.id
      if (!allowRepeat && styles.has(styleId)) continue
      if (allowRepeat && !styles.has(styleId)) continue
      if (picked.some((item) => item.door.configuration.style.id === styleId && item.door.finish.id === candidate.door.finish.id && item.door.configuration.glass?.id === candidate.door.configuration.glass?.id)) continue
      styles.add(styleId)
      picked.push(candidate)
    }
  }
  take(false)
  take(true)
  const seenStyles = new Set<string>()
  return picked.map((item, index) => {
    const styleId = item.door.configuration.style.id
    const finishOnlyFallback = seenStyles.has(styleId)
    seenStyles.add(styleId)
    return {
      ...item.door,
      matchRole: ROLES[index] ?? 'complementary',
      finishOnlyFallback,
    }
  })
}
