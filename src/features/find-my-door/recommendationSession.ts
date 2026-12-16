import { finderStorage } from '../../embed/session.js'
import { scopedKey } from '../../embed/route.js'
import type { KnownStructure } from './entranceStructure.js'
import { currentFinderSessionMode, type FinderSessionMode } from './finderSessionMode.js'
import { drawEntrances, type RankedRecommendation } from './recommendEntrance.js'
import { hashSeed } from './recommendationVariety.js'
import type { HouseReading, LightPreference, StyleMood } from './types.js'

const STORAGE_KEY = scopedKey('hgi-find-my-door-recommendation-seeds')
export const RECOMMENDATION_SET_VERSION = 1

export type RecommendationRequest = {
  photoKey: string
  mood: StyleMood
  light: LightPreference
  structure: KnownStructure
  house: HouseReading
}

type SavedSet = { seed: string; order: string[]; generation: number; relaxations: string[] }
type StoreFile = { version: 1; mode: FinderSessionMode; sets: Record<string, SavedSet | string> }

export function recommendationInputKey(photoKey: string, mood: StyleMood, light: LightPreference, structure: KnownStructure) {
  return [
    String(RECOMMENDATION_SET_VERSION), photoKey, mood, light,
    structure.doorStructure, structure.sidelites, structure.shape,
  ].join('|')
}

function readStore(): Record<string, SavedSet | string> {
  try {
    const raw = finderStorage().getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as StoreFile
    if (parsed?.version === 1 && parsed.mode === currentFinderSessionMode() && parsed.sets && typeof parsed.sets === 'object') return parsed.sets
    finderStorage().removeItem(STORAGE_KEY)
    return {}
  } catch {
    return {}
  }
}

function writeStore(store: Record<string, SavedSet | string>) {
  const file: StoreFile = { version: 1, mode: currentFinderSessionMode(), sets: store }
  try { finderStorage().setItem(STORAGE_KEY, JSON.stringify(file)) } catch { /* private browsing */ }
}

function savedSet(store: Record<string, SavedSet | string>, inputKey: string): SavedSet | null {
  const value = store[inputKey]
  if (!value) return null
  if (typeof value === 'string') return { seed: value, order: [], generation: 0, relaxations: [] }
  return value
}

function drawSaved(input: RecommendationRequest, saved: SavedSet) {
  return drawEntrances({
    mood: input.mood,
    light: input.light,
    house: input.house,
    structure: input.structure,
    seed: saved.seed,
    lockOrder: saved.order,
  })
}

/** The seed saved for this photo and these preferences, or a new stable seed on first use. */
export function recommendationSeedFor(inputKey: string) {
  const store = readStore()
  const existing = savedSet(store, inputKey)
  if (existing) return existing.seed
  const seed = `set-${hashSeed(inputKey).toString(16)}`
  store[inputKey] = { seed, order: [], generation: 0, relaxations: [] }
  writeStore(store)
  return seed
}

/**
 * Replace the saved seed. There is no button for this.
 * Prefer requestMoreRecommendations, which also keeps the previous doors out of the new set.
 */
export function regenerateRecommendationSeed(inputKey: string) {
  const store = readStore()
  const existing = savedSet(store, inputKey)
  const generation = (existing?.generation ?? 0) + 1
  const seed = `more-${hashSeed(`${inputKey}|${generation}|${existing?.seed ?? ''}`).toString(16)}`
  store[inputKey] = { seed, order: [], generation, relaxations: existing?.relaxations ?? [] }
  writeStore(store)
  return seed
}

/**
 * The three doors for this photo and these preferences, in the saved order.
 * The first visit draws them. A refresh, a tab change, or Back loads the same doors in the same order.
 */
export function loadRecommendationDraw(input: RecommendationRequest): RankedRecommendation[] {
  const key = recommendationInputKey(input.photoKey, input.mood, input.light, input.structure)
  const store = readStore()
  const existing = savedSet(store, key)
  if (existing?.order.length) {
    const restored = drawSaved(input, existing)
    if (restored.doors.map((door) => door.cacheKey).join('|') === existing.order.join('|')) return restored.doors
  }
  const seed = existing?.seed || recommendationSeedFor(key)
  const draw = drawEntrances({ mood: input.mood, light: input.light, house: input.house, structure: input.structure, seed })
  store[key] = { seed, order: draw.doors.map((door) => door.cacheKey), generation: existing?.generation ?? 0, relaxations: draw.relaxations }
  writeStore(store)
  return draw.doors
}

export type MoreRecommendations = {
  doors: RankedRecommendation[]
  seed: string
  /** Empty when every diversity target held. `family` means two silhouettes had to match. */
  relaxations: string[]
}

/**
 * Another set for the same photo and preferences.
 * A future "Show me more doors" button calls this and replaces the cards with `doors`.
 * It does not read the photo again, does not submit a lead, and does not clear house images.
 *
 *   const next = requestMoreRecommendations({ photoKey, mood, light, structure, house })
 *   setRecommendations(next.doors)
 *   setSelected(0)
 */
export function requestMoreRecommendations(input: RecommendationRequest): MoreRecommendations {
  const key = recommendationInputKey(input.photoKey, input.mood, input.light, input.structure)
  const store = readStore()
  const existing = savedSet(store, key)
  const generation = (existing?.generation ?? 0) + 1
  const seed = `more-${hashSeed(`${key}|${generation}|${existing?.seed ?? ''}`).toString(16)}`
  const draw = drawEntrances({
    mood: input.mood,
    light: input.light,
    house: input.house,
    structure: input.structure,
    seed,
    avoidCacheKeys: existing?.order ?? [],
  })
  const saved: SavedSet = { seed, order: draw.doors.map((door) => door.cacheKey), generation, relaxations: draw.relaxations }
  store[key] = saved
  writeStore(store)
  return { doors: draw.doors, seed, relaxations: draw.relaxations }
}
