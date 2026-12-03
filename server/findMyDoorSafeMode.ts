import { assembleRecommendations } from '../src/features/find-my-door/assembleRecommendations.js'
import { decideStructure, type EntranceAnalysis } from '../src/features/find-my-door/entranceStructure.js'
import type { LightPreference, StyleMood } from '../src/features/find-my-door/types.js'

export { findMyDoorSafeModeEnabled, SAFE_MODE_BLOCKED_DESTINATIONS, safeEntranceDetection } from './findMyDoorSafeModeFlag.js'

/** A colonial reading the catalog can match. Not an OpenAI response. */
export const SAFE_HOUSE_READING = {
  architecture: 'Colonial',
  siding: 'white clapboard',
  trim: 'white',
  opening: 'single' as const,
}

export function safeEntranceAnalysis(): EntranceAnalysis {
  return {
    photoUsable: true,
    confidence: 0.96,
    doorStructure: 'single',
    sidelites: 'none',
    transom: false,
    shape: 'rectangular',
    architecture: SAFE_HOUSE_READING.architecture,
    siding: SAFE_HOUSE_READING.siding,
    trim: SAFE_HOUSE_READING.trim,
    existingDoor: 'a single door',
    summary: 'Single door centered on a colonial entry, with no sidelites or transom.',
  }
}

export function safeRecommendations(mood: StyleMood, light: LightPreference) {
  const decision = decideStructure(safeEntranceAnalysis())
  const house = decision.status === 'ready' ? decision.house : SAFE_HOUSE_READING
  const doors = decision.status === 'ready' ? assembleRecommendations({ mood, light, house, structure: decision.structure }) : []
  return {
    photoRead: true as const,
    safeMode: true as const,
    house,
    recommendations: doors.map((door) => ({ id: door.id, finishId: door.finish.id, reason: door.reason })),
  }
}

