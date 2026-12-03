import { assembleRecommendations } from '../src/features/find-my-door/assembleRecommendations.js'
import type { LightPreference, StyleMood } from '../src/features/find-my-door/types.js'

export { findMyDoorSafeModeEnabled, SAFE_MODE_BLOCKED_DESTINATIONS, safeEntranceDetection } from './findMyDoorSafeModeFlag.js'

/** A colonial reading the catalog can match. Not an OpenAI response. */
export const SAFE_HOUSE_READING = {
  architecture: 'Colonial',
  siding: 'white clapboard',
  trim: 'white',
  opening: 'single' as const,
}

export function safeRecommendations(mood: StyleMood, light: LightPreference) {
  const house = SAFE_HOUSE_READING
  const doors = assembleRecommendations({ mood, light, house })
  return {
    photoRead: true as const,
    safeMode: true as const,
    house,
    recommendations: doors.map((door) => ({ id: door.id, finishId: door.finish.id, reason: door.reason })),
  }
}

