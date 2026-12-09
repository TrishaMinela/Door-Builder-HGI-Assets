/**
 * Server-only opt-in for Find My Door testing.
 * A request cannot turn this on: the check reads the process environment only.
 * Production ignores the flag even if the variable is copied onto that environment.
 */
export function findMyDoorSafeModeEnabled(env: { VERCEL_ENV?: string; FIND_MY_DOOR_SAFE_MODE?: string } = process.env) {
  if (env.VERCEL_ENV === 'production') return false
  return env.FIND_MY_DOOR_SAFE_MODE === '1'
}

/** Extra wait only for the safe-mode placeholder, so a preview can show pictures finishing out of order. Production never waits. */
export function safeImageDelayMs(env: { VERCEL_ENV?: string; FIND_MY_DOOR_SAFE_MODE?: string; FIND_MY_DOOR_SAFE_IMAGE_DELAY_MS?: string } = process.env) {
  if (!findMyDoorSafeModeEnabled(env)) return 0
  const value = Number(env.FIND_MY_DOOR_SAFE_IMAGE_DELAY_MS)
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.min(10_000, Math.round(value))
}

/**
 * Blocks Supabase lead rows, Zapier, Personify, and the dealer CRM.
 * Safe mode blocks them. A preview can also block them while real photo and image calls stay on.
 * Production ignores both flags. A request cannot turn this on.
 */
export function findMyDoorLeadDeliveryBlocked(env: { VERCEL_ENV?: string; FIND_MY_DOOR_SAFE_MODE?: string; FIND_MY_DOOR_BLOCK_LEADS?: string } = process.env) {
  if (env.VERCEL_ENV === 'production') return false
  if (findMyDoorSafeModeEnabled(env)) return true
  return env.FIND_MY_DOOR_BLOCK_LEADS === '1'
}

export const SAFE_MODE_BLOCKED_DESTINATIONS = {
  supabase: 'blocked',
  zapier: 'blocked',
  personify: 'blocked',
  dealerWebhook: 'blocked',
  crm: 'blocked',
} as const

export function safeEntranceDetection() {
  return {
    safeMode: true as const,
    workflow_completion_token: 'safe-mode',
    detection: {
      doorStructure: 'single' as const,
      sidelites: 'none' as const,
      transom: false,
      widthClass: 'standard' as const,
      approximateWidthRatio: 0.36,
      structurallyWide: false,
      confidence: 0.96,
      summary: 'Single door centered on a colonial entry, with no sidelites or transom.',
    },
  }
}
