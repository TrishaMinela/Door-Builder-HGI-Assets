import { configurationMatchesStructure, type KnownStructure } from './entranceStructure.js'
import { recommendEntrances } from './recommendEntrance.js'
import { RECIPES, recipeById, type Recipe } from './recipes.js'
import { chooseFinish, finishContrast } from './selectRecipes.js'
import { explainDoor } from './recommendationExplanation.js'
import { recommendationSubtitle, resolveRecommendation, type ResolvedRecommendation } from './resolveRecommendation.js'
import type { HouseReading, LightPreference, StyleMood } from './types.js'

export const RECOMMENDATION_COUNT = 3

export type RawDoorPick = {
  id?: string
  recipeId?: string
  finishId?: string
  reason?: string
}

type Candidate = {
  recipe: Recipe
  finishId: string
  resolved: ResolvedRecommendation
  score: number
}

function clean(value: unknown, max: number) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''
}

/**
 * Visual door identity after catalog normalization.
 * Hardware finish and swing are intentionally omitted: they do not make a second door.
 */
export function visualDoorKey(item: ResolvedRecommendation) {
  const door = item.configuration
  const grid = door.grid
  const sidelite = door.sideliteGlass
  return [
    door.style.id,
    door.doorConfigurationType ?? 'single',
    door.sidelites,
    door.finish.id,
    door.glass?.id ?? 'none',
    grid?.gridLocation ?? '',
    grid?.gridPattern ?? '',
    sidelite?.glass ?? '',
    sidelite?.gridLocation ?? '',
    sidelite?.gridPattern ?? '',
  ].join('|')
}

/** Title plus the subtitle rendered on the option card. */
export function cardTitleSubtitleKey(item: Pick<ResolvedRecommendation, 'title' | 'finishName' | 'glassName'>) {
  return `${item.title}\n${recommendationSubtitle(item.finishName, item.glassName)}`
}

export function styleFinishPairKey(item: ResolvedRecommendation) {
  return `${item.configuration.style.id}|${item.finish.id}`
}

function doorScore(recipe: Recipe, finishId: string, mood: StyleMood, light: LightPreference, opening: HouseReading['opening'], siding: string) {
  let score = 0
  if (recipe.light === light) score += 100
  if (recipe.moods.includes(mood)) score += 40
  if (opening !== 'unknown' && recipe.opening === opening) score += 30
  score += finishContrast(finishId, siding) * 10
  if (finishId === chooseFinish(recipe, siding)) score += 5
  return score
}

function compareScore(a: Candidate, b: Candidate) {
  return b.score - a.score || a.recipe.id.localeCompare(b.recipe.id) || a.finishId.localeCompare(b.finishId)
}

export function assembleRecommendations(input: {
  mood: StyleMood
  light: LightPreference
  house: HouseReading
  picks?: readonly RawDoorPick[]
  /** When set, only doors that fit this entrance are eligible. Fewer than three is allowed. */
  structure?: KnownStructure
  /** Same seed and inputs always return the same three doors. */
  seed?: string
}) {
  const { mood, light, house } = input
  if (input.structure) {
    return recommendEntrances({ mood, light, house, structure: input.structure, picks: input.picks, seed: input.seed })
  }
  const cache = new Map<string, ResolvedRecommendation | null>()
  const resolveDoor = (recipe: Recipe, finishId: string, reason: string) => {
    void reason
    const key = `${recipe.id}\n${finishId}`
    let base = cache.get(key)
    if (base === undefined) {
      base = resolveRecommendation(recipe, finishId, '', house, mood)
      cache.set(key, base)
    }
    if (!base) return null
    return { ...base, reason: explainDoor(base, house, mood, light) }
  }
  const candidateFor = (recipe: Recipe, finishId: string, reason: string): Candidate | null => {
    const resolved = resolveDoor(recipe, finishId, reason)
    if (!resolved) return null
    return {
      recipe,
      finishId: resolved.finish.id,
      resolved,
      score: doorScore(recipe, resolved.finish.id, mood, light, house.opening, house.siding),
    }
  }
  const clampPick = (recipe: Recipe, requested: string, reason: string) => {
    const ordered = [
      chooseFinish(recipe, house.siding, requested || undefined),
      chooseFinish(recipe, house.siding),
      ...[...recipe.allowedFinishIds].sort((a, b) => finishContrast(b, house.siding) - finishContrast(a, house.siding) || a.localeCompare(b)),
    ]
    const seen = new Set<string>()
    for (const finishId of ordered) {
      if (seen.has(finishId)) continue
      seen.add(finishId)
      const candidate = candidateFor(recipe, finishId, reason)
      if (candidate) return candidate
    }
    return null
  }

  const catalog: Candidate[] = []
  for (const recipe of RECIPES) {
    for (const finishId of recipe.allowedFinishIds) {
      const candidate = candidateFor(recipe, finishId, '')
      if (!candidate) continue
      if (input.structure && !configurationMatchesStructure(candidate.resolved.configuration, input.structure)) continue
      catalog.push(candidate)
    }
  }
  if (input.structure && catalog.length === 0) return []
  const inLight = catalog.filter((item) => item.recipe.light === light)
  const pool = input.structure ? catalog : new Set(inLight.map((item) => visualDoorKey(item.resolved))).size >= RECOMMENDATION_COUNT ? inLight : catalog
  const lightCanFill = !input.structure && pool === inLight

  const primary: Candidate[] = []
  for (const pick of (input.picks ?? []).slice(0, 8)) {
    const recipe = recipeById(clean(pick?.id || pick?.recipeId, 80))
    if (!recipe || (lightCanFill && recipe.light !== light)) continue
    const candidate = clampPick(recipe, clean(pick?.finishId, 80), clean(pick?.reason, 280))
    if (candidate && (!input.structure || configurationMatchesStructure(candidate.resolved.configuration, input.structure))) primary.push(candidate)
  }

  const ranked = [...pool].sort(compareScore)
  const picked: Candidate[] = []
  const visuals = new Set<string>()
  const cards = new Set<string>()
  const pairs = new Set<string>()
  const styles = new Set<string>()
  const take = (candidates: readonly Candidate[], allowRepeatedPair: boolean, allowRepeatedStyle: boolean) => {
    for (const candidate of candidates) {
      if (picked.length >= RECOMMENDATION_COUNT) return
      const visual = visualDoorKey(candidate.resolved)
      const card = cardTitleSubtitleKey(candidate.resolved)
      const pair = styleFinishPairKey(candidate.resolved)
      const styleId = candidate.resolved.configuration.style.id
      if (visuals.has(visual) || cards.has(card)) continue
      if (!allowRepeatedPair && pairs.has(pair)) continue
      if (!allowRepeatedStyle && styles.has(styleId)) continue
      visuals.add(visual)
      cards.add(card)
      pairs.add(pair)
      styles.add(styleId)
      picked.push(candidate)
    }
  }
  // Keep photo-based picks that are already distinct, then fill from the highest-scoring catalog doors.
  // A repeated style is used only when the compatible catalog cannot supply three different door styles.
  // A repeated style-and-finish pair is used only when even that cannot fill the list.
  if (input.structure) {
    take(primary, false, false)
    take(ranked, false, false)
  }
  take(primary, false, true)
  take(ranked, false, true)
  take(primary, true, true)
  take(ranked, true, true)
  return picked
    .map((item) => item.resolved)
    .filter((item) => !input.structure || configurationMatchesStructure(item.configuration, input.structure))
}
