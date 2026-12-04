import type { KnownStructure } from './entranceStructure.js'
import { DIVERSITY_WEIGHTS, VISUAL_FAMILY } from './findMyDoorDesignMatrix.v1.js'
import type { HouseReading, LightPreference, StyleMood } from './types.js'

export function visualFamily(code: string) {
  return VISUAL_FAMILY[code] ?? `other:${code}`
}

export function hashSeed(text: string) {
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/** Deterministic 0..1 stream. The same seed always yields the same sequence. */
export function createRng(seed: string) {
  let state = hashSeed(seed) || 1
  return () => {
    state = Math.imul(state ^ (state >>> 15), state | 1)
    state ^= state + Math.imul(state ^ (state >>> 7), state | 61)
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296
  }
}

export function defaultRecommendationSeed(parts: { mood: StyleMood; light: LightPreference; house: HouseReading; structure: KnownStructure }) {
  const { structure } = parts
  return [
    'v1', parts.mood, parts.light, parts.house.architecture, parts.house.siding, parts.house.trim,
    structure.doorStructure, structure.sidelites, structure.shape,
  ].join('|')
}

export type VarietyDoor = {
  code: string
  family: string
  finishId: string
  palette: string
  glassId: string
  hardwareModel: string
  sidelite: string
  material: string
  weight: number
}

export function varietyOf(door: { code: string; door: { finish: { id: string }; hardwareName: string; configuration: { glass?: { id: string } | null; doorLine?: string; grain: string | null; sideliteSlab?: string } }; score: number }, palette: string): VarietyDoor {
  return {
    code: door.code,
    family: visualFamily(door.code),
    finishId: door.door.finish.id,
    palette,
    glassId: door.door.configuration.glass?.id ?? 'none',
    hardwareModel: door.door.hardwareName.split(' - ')[0] ?? door.door.hardwareName,
    sidelite: door.door.configuration.sideliteSlab ?? 'none',
    material: `${door.door.configuration.doorLine ?? ''}|${door.door.configuration.grain ?? ''}`,
    weight: Math.max(door.score, 1),
  }
}

function pairPenalty(left: VarietyDoor, right: VarietyDoor) {
  let penalty = 0
  if (left.family === right.family) penalty += DIVERSITY_WEIGHTS.design
  if (left.finishId === right.finishId) penalty += DIVERSITY_WEIGHTS.color
  else if (left.palette === right.palette) penalty += DIVERSITY_WEIGHTS.color / 2
  if (glassTreatment(left.glassId) === glassTreatment(right.glassId)) penalty += DIVERSITY_WEIGHTS.glass
  if (left.sidelite === right.sidelite) penalty += DIVERSITY_WEIGHTS.sidelite
  if (left.hardwareModel === right.hardwareModel) penalty += DIVERSITY_WEIGHTS.hardware
  if (left.material === right.material) penalty += DIVERSITY_WEIGHTS.material
  return penalty / 100
}

function glassTreatment(id: string) {
  if (!id || id === 'none') return 'none'
  if (/rain|chinchilla|vapor|cumulus|blanca|micro/i.test(id)) return 'privacy'
  if (/grid/i.test(id) && !/no-grid/i.test(id)) return 'grids'
  if (/clear/i.test(id)) return 'clear'
  return 'decorative'
}

/** 1 means every compared dimension differs. 0 means the set is identical. */
export function diversityScore(items: VarietyDoor[]) {
  if (items.length < 2) return 1
  let total = 0
  let pairs = 0
  for (let left = 0; left < items.length; left += 1) {
    for (let right = left + 1; right < items.length; right += 1) {
      total += 1 - pairPenalty(items[left], items[right])
      pairs += 1
    }
  }
  return total / pairs
}

export function sampleDiverse<T extends { variety: VarietyDoor }>(pool: T[], count: number, rng: () => number, reserved: T[] = []) {
  const reservedIds = new Set(reserved)
  const remaining = pool.filter((item) => !reservedIds.has(item))
  const picked: T[] = [...reserved]
  const chosen: T[] = []
  const relaxations: string[] = []
  while (chosen.length < count && remaining.length) {
    const weights = remaining.map((item) => {
      const penalty = picked.reduce((sum, prior) => sum + pairPenalty(item.variety, prior.variety), 0)
      const floor = picked.length === 0 ? 0 : 0.2
      const scaled = item.variety.weight * Math.max(floor, 1 - penalty)
      return scaled
    })
    const pool = restrict(remaining, weights, picked, relaxations)
    const choice = weightedPick(pool.items, pool.weights, rng)
    if (!choice) break
    picked.push(choice)
    chosen.push(choice)
    const index = remaining.indexOf(choice)
    if (index >= 0) remaining.splice(index, 1)
  }
  return { picked: chosen, relaxations }
}

function restrict<T extends { variety: VarietyDoor }>(remaining: T[], weights: number[], picked: T[], relaxations: string[]) {
  let items = remaining
  let scaled = weights
  const narrow = (label: string, same: (item: T, prior: T) => boolean, factor: number) => {
    if (!picked.length) return
    const open = items.some((item) => picked.every((prior) => !same(item, prior)))
    if (!open) {
      if (!relaxations.includes(label)) relaxations.push(label)
      return
    }
    const nextItems: T[] = []
    const nextWeights: number[] = []
    for (let index = 0; index < items.length; index += 1) {
      if (picked.some((prior) => same(items[index], prior))) {
        if (factor <= 0) continue
        nextItems.push(items[index])
        nextWeights.push(scaled[index] * factor)
      } else {
        nextItems.push(items[index])
        nextWeights.push(scaled[index])
      }
    }
    items = nextItems
    scaled = nextWeights
  }
  narrow('family', (item, prior) => item.variety.family === prior.variety.family, 0)
  narrow('color', (item, prior) => item.variety.palette === prior.variety.palette, 0)
  narrow('finish', (item, prior) => item.variety.finishId === prior.variety.finishId, 0)
  narrow('hardware', (item, prior) => item.variety.hardwareModel === prior.variety.hardwareModel, 0)
  narrow('glass', (item, prior) => glassTreatment(item.variety.glassId) === glassTreatment(prior.variety.glassId), 0)
  narrow('sidelite', (item, prior) => item.variety.sidelite !== 'none' && item.variety.sidelite === prior.variety.sidelite, 0.2)
  narrow('material', (item, prior) => item.variety.material === prior.variety.material, 0.35)
  return { items, weights: scaled }
}

function weightedPick<T>(items: T[], weights: number[], rng: () => number) {
  const total = weights.reduce((sum, weight) => sum + Math.max(weight, 0), 0)
  if (total <= 0) return items[0] ?? null
  let roll = rng() * total
  for (let index = 0; index < items.length; index += 1) {
    roll -= Math.max(weights[index], 0)
    if (roll <= 0) return items[index]
  }
  return items[items.length - 1] ?? null
}

export function isOpaqueGlass(id: string | undefined) {
  if (!id) return true
  if (/rain|chinchilla|vapor|cumulus|blanca|micro|linen/i.test(id)) return true
  return !/clear/i.test(id)
}
