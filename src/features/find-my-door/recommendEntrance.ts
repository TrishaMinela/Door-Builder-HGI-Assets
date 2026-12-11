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
  GRID_PATTERNS,
  SIDELITE_FOR_DOOR,
  finishWeight,
  glassFit,
  lineWeight,
  styleWeight,
} from './aestheticWeights.js'
import { DOOR_POOLS, FINISH_POOLS, HARDWARE_POOLS, SIDELITE_CHOICES } from './findMyDoorDesignMatrix.v1.js'
import { createRng, defaultRecommendationSeed, isOpaqueGlass, sampleDiverse, varietyOf } from './recommendationVariety.js'
import { configurationMatchesStructure, type KnownStructure } from './entranceStructure.js'
import { explainDoor } from './recommendationExplanation.js'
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
  const listed = FINISH_POOLS[mood].find((item) => item.id === finishId)
  let score = listed?.weight ?? finishWeight(mood, finishId)
  const dark = DARK_FINISH.test(finishId)
  const light = LIGHT_FINISH.test(finishId)
  const stain = finishId.startsWith('stain-')
  if (signals.lightSiding && !signals.brick) {
    if (dark || stain) score += 16
    if (/white|eggshell|cozy/.test(finishId)) score -= 8
  }
  if (signals.darkSiding && !signals.brick) {
    if (light) score += 16
    if (stain) score += 6
    if (dark) score -= 6
  }
  if (signals.brick) {
    if (/black|navy|forest/.test(finishId) || stain) score += 16
    if (/white|eggshell/.test(finishId)) score -= 6
  }
  if (signals.wood && stain) score += 18
  if (/blue/.test(house.siding) && light) score += 12
  return score
}

function rankedFinishes(mood: StyleMood, house: HouseReading, allowed: Set<string>) {
  const weighted = FINISH_POOLS[mood].map((item) => item.id).filter((id) => allowed.has(id))
  return weighted.sort((a, b) => finishScore(mood, b, house) - finishScore(mood, a, house) || a.localeCompare(b))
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

function hardwareChoices(mood: StyleMood, finishId: string): string[] {
  const lightDoor = LIGHT_FINISH.test(finishId) && !DARK_FINISH.test(finishId) && !finishId.startsWith('stain-')
  const ids: string[] = []
  for (const model of HARDWARE_POOLS[mood]) {
    const finishes = [...model.finishes].sort((a, b) => Number(lightHardware(b) === lightDoor) - Number(lightHardware(a) === lightDoor))
    for (const finish of finishes) {
      const option = resolveHardwareOption(model.manufacturer, model.style, finish, model.manufacturer === 'Baldwin' ? 'Right' : 'Left')
      if (option && !ids.includes(option.id)) {
        ids.push(option.id)
        break
      }
    }
    if (ids.length >= 4) return ids
  }
  return ids
}

function lightHardware(finish: string) {
  return /nickel|brass/i.test(finish)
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
    id: `entrance-${mood}-${code}-${draft.selectedDoorConfigurationType}-${draft.doorLineId}-${finishId}-${draft.glassId || 'none'}-${draft.sidelites}-${draft.hardwareId}-${draft.gridPattern || 'none'}`,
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

function onePerPalette(mood: StyleMood, ordered: string[]) {
  const picked: string[] = []
  const seen = new Map<string, number>()
  for (const id of ordered) {
    const palette = FINISH_POOLS[mood].find((item) => item.id === id)?.palette ?? 'other'
    const count = seen.get(palette) ?? 0
    if (count >= 2) continue
    seen.set(palette, count + 1)
    picked.push(id)
  }
  return picked
}

function glassTreatmentKey(glassId: string) {
  if (!glassId) return 'none'
  if (/rain|chinchilla|vapor|cumulus|blanca|micro/i.test(glassId)) return 'privacy'
  if (/grid/i.test(glassId) && !/no-grid/i.test(glassId)) return 'grids'
  if (/clear/i.test(glassId)) return 'clear'
  return 'decorative'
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
  const slabs = SIDELITE_CHOICES[code] ?? (SIDELITE_FOR_DOOR[code] ? [SIDELITE_FOR_DOOR[code]] : [])
  const sideliteMode = structure.sidelites === 'both'
    ? 'both-sides'
    : structure.sidelites === 'none'
      ? 'none'
      : structure.doorStructure === 'double'
        ? (structure.sidelites === 'left' ? 'hinge-side' : 'lock-side')
        : structure.sidelites
  const rankedLines = [...LINES].sort((a, b) => lineWeight(mood, b) - lineWeight(mood, a))
  const lineFits = (lineId: string) => style.variants.some((variant) => (lineId === 'signature-series' ? variant.lineId.startsWith('signature-') : variant.lineId === lineId) && variant.code === code)
  const paintLine = rankedLines.find((lineId) => lineId !== 'signature-series' && lineFits(lineId))
  const stainWanted = FINISH_POOLS[mood].some((item) => item.palette === 'wood')
  const stainLine = stainWanted ? rankedLines.find((lineId) => lineId === 'signature-series' && lineFits(lineId)) : undefined
  for (const lineId of [...new Set([paintLine, stainLine].filter((lineId): lineId is string => Boolean(lineId)))]) {
    for (const grain of grainsFor(code, lineId, style.id).slice(0, 1)) {
      const allowed = new Set(finishesForStyle(style, finishes, lineId, grain || null).map((finish) => finish.id))
      const orderedFinishes = rankedFinishes(mood, house, allowed).filter((id) => finishIds.includes(id) || finishIds.length === 0)
      const finishList = onePerPalette(mood, finishIds.length ? orderedFinishes.filter((id) => finishIds.includes(id)) : orderedFinishes)
      const savedTreatments = new Set<string>()
      for (const finishId of finishList) {
        if (!allowed.has(finishId)) continue
        const handles = hardwareChoices(mood, finishId).slice(0, 3)
        if (!handles.length) continue
        for (const handle of handles) {
        let savedThisFinish = false
        for (const glassId of glassIds) {
          const treatment = glassTreatmentKey(glassId)
          const treatmentKey = `${finishId}|${handle}|${treatment}`
          if (savedTreatments.has(treatmentKey)) continue
          if (light === 'privacy' && glassId && !isOpaqueGlass(glassId)) continue
          const privacy = light === 'privacy' || /rain|chinchilla/i.test(glassId)
          const slab = structure.sidelites === 'none' ? undefined : slabs.find((candidate) => {
            const trial = sideliteGlassId(candidate, glassId, privacy)
            return Boolean(trial.id) && (light !== 'privacy' || isOpaqueGlass(trial.id))
          })
          const side = slab ? sideliteGlassId(slab, glassId, privacy) : null
          if (structure.sidelites !== 'none' && (!side?.id || (light === 'privacy' && !isOpaqueGlass(side.id)))) continue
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
          const identity = `${code}|${door.configuration.style.id}|${lineId}|${finishId}|${glassId}|${handle}|${structure.sidelites}`
          if (seen.has(identity)) continue
          seen.add(identity)
          const points = glassFit(light, code)
          const poolWeight = DOOR_POOLS[mood][light].find((item) => item.code === code)?.weight ?? styleWeight(mood, code)
          const score = poolWeight * 4 + points * 8 + lineWeight(mood, lineId) + finishScore(mood, finishId, house) * 4
          built.push({ door, code, score, glassPoints: points })
          savedTreatments.add(treatmentKey)
          savedThisFinish = true
          if ([...savedTreatments].filter((item) => item.startsWith(`${finishId}|${handle}|`)).length >= 2) break
        }
        if (savedThisFinish) continue
        }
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
    ? [...privacy]
    : preferGrids
      ? [...grids, ...open, ...decorative]
      : [...open, ...grids, ...decorative]
  return [...new Set(ordered)]
}

function codesFor(mood: StyleMood, light: LightPreference) {
  return [...new Set(DOOR_POOLS[mood][light].map((item) => item.code))]
}

/** A door must score at least this fraction of the best door in the pool. */
export const SUITABILITY_FLOOR = 0.5

export type EntranceDraw = {
  doors: RankedRecommendation[]
  /** Diversity targets that had to be relaxed. `family` means two doors share a silhouette. */
  relaxations: string[]
}

export function drawEntrances(input: {
  mood: StyleMood
  light: LightPreference
  house: HouseReading
  structure: KnownStructure
  seed?: string
  /** Exact doors already shown. They are skipped when another suitable door exists. */
  avoidCacheKeys?: readonly string[]
  /** Return these doors, in this order, when every one is still valid. */
  lockOrder?: readonly string[]
  picks?: readonly { id?: string; recipeId?: string; finishId?: string; reason?: string }[]
}): EntranceDraw {
  const { mood, light, house, structure } = input
  const built: Built[] = []
  const seen = new Set<string>()
  for (const code of codesFor(mood, light)) consider(built, seen, mood, light, house, structure, code, [])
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
  const relaxations: string[] = []
  const locked = (input.lockOrder ?? []).map((key) => built.find((item) => item.door.cacheKey === key)).filter((item): item is Built => Boolean(item))
  if (input.lockOrder?.length && locked.length === input.lockOrder.length) {
    return { doors: rankDoors(locked, input), relaxations }
  }
  const paletteOf = (finishId: string) => FINISH_POOLS[mood].find((finish) => finish.id === finishId)?.palette ?? 'other'
  const bestByGroup = new Map<string, number>()
  for (const item of built) {
    const group = `${item.code}|${paletteOf(item.door.finish.id)}`
    bestByGroup.set(group, Math.max(bestByGroup.get(group) ?? 0, item.score))
  }
  const eligible = built.filter((item) => {
    const group = `${item.code}|${paletteOf(item.door.finish.id)}`
    return item.score >= (bestByGroup.get(group) ?? 0) * SUITABILITY_FLOOR
  })
  const avoided = new Set(input.avoidCacheKeys ?? [])
  const reserved = eligible.filter((item) => avoided.has(item.door.cacheKey))
  let open = eligible.filter((item) => !avoided.has(item.door.cacheKey))
  if (open.length < Math.min(3, eligible.length)) {
    relaxations.push('repeated-current')
    open = eligible
  }
  const rng = createRng(input.seed || defaultRecommendationSeed({ mood, light, house, structure }))
  const paletteCount = new Map<string, number>()
  for (const item of open) paletteCount.set(paletteOf(item.door.finish.id), (paletteCount.get(paletteOf(item.door.finish.id)) ?? 0) + 1)
  const withVariety = (item: Built) => {
    const palette = paletteOf(item.door.finish.id)
    const variety = varietyOf(item, palette)
    variety.weight = Math.max(item.score, 1) / (paletteCount.get(palette) || 1)
    return { ...item, variety }
  }
  const sampled = sampleDiverse(open.map(withVariety), 3, rng, reserved.map(withVariety))
  return { doors: rankDoors(sampled.picked, input), relaxations: [...relaxations, ...sampled.relaxations] }
}

function rankDoors(items: Built[], input: { house: HouseReading; mood: StyleMood; light: LightPreference }): RankedRecommendation[] {
  const seenStyles = new Set<string>()
  return items.map((item, index) => {
    const styleId = item.door.configuration.style.id
    const finishOnlyFallback = seenStyles.has(styleId)
    seenStyles.add(styleId)
    return {
      ...item.door,
      reason: explainDoor(item.door, input.house, input.mood, input.light),
      matchRole: ROLES[index] ?? 'complementary',
      finishOnlyFallback,
    }
  })
}

export function recommendEntrances(input: {
  mood: StyleMood
  light: LightPreference
  house: HouseReading
  structure: KnownStructure
  seed?: string
  avoidCacheKeys?: readonly string[]
  lockOrder?: readonly string[]
  picks?: readonly { id?: string; recipeId?: string; finishId?: string; reason?: string }[]
}): RankedRecommendation[] {
  return drawEntrances(input).doors
}
