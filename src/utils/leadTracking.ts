import { dealerSlugFromPath, isValidDealerSlug } from './dealerSlug.js'
import { browserSourceBrandStorage, type SourceBrandStorage } from './sourceBrand.js'

/**
 * Real visit tracking for Euro-Tech only.
 * Values come from the page URL, including an embed URL, and are remembered
 * for this visit. Blank values are never stored. Other dealers are ignored.
 */
export const EUROTECH_SLUG = 'euro-tech'
export const LEAD_TRACKING_FIELDS = ['utm_content', 'utm_term'] as const
export type LeadTrackingField = typeof LEAD_TRACKING_FIELDS[number]
export type LeadTracking = Partial<Record<LeadTrackingField, string>>

const STORAGE_LIMIT = 1000

function dealerSlugFromLocation(pathname: string, search: string): string | null {
  const fromPath = dealerSlugFromPath(pathname)
  if (fromPath) return fromPath
  if (pathname.replace(/\/+$/, '') === '/findmydoor') {
    const dealer = new URLSearchParams(search).get('dealer') ?? ''
    return isValidDealerSlug(dealer) ? dealer : null
  }
  return null
}

function storageKey(dealerSlug: string) {
  return `hgi:lead-tracking:${dealerSlug}`
}

function readStored(storage: SourceBrandStorage, dealerSlug: string): LeadTracking {
  try {
    const raw = storage.getItem(storageKey(dealerSlug))
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const tracking: LeadTracking = {}
    for (const field of LEAD_TRACKING_FIELDS) {
      const value = (parsed as Record<string, unknown>)[field]
      if (typeof value === 'string' && value.trim()) tracking[field] = value.trim()
    }
    return tracking
  } catch {
    return {}
  }
}

function writeStored(storage: SourceBrandStorage, dealerSlug: string, tracking: LeadTracking) {
  try {
    if (!LEAD_TRACKING_FIELDS.some(field => tracking[field])) storage.removeItem(storageKey(dealerSlug))
    else storage.setItem(storageKey(dealerSlug), JSON.stringify(tracking))
  } catch {
    // Storage can be blocked inside some embeds. The value then lasts for this page only.
  }
}

/** Remembers utm_content and utm_term when the Euro-Tech URL actually has them. */
export function captureLeadTracking(location: { pathname: string; search: string }, storage: SourceBrandStorage = browserSourceBrandStorage()) {
  const dealerSlug = dealerSlugFromLocation(location.pathname, location.search)
  if (dealerSlug !== EUROTECH_SLUG) return {}
  const current = readStored(storage, dealerSlug)
  const params = new URLSearchParams(location.search)
  let changed = false
  for (const field of LEAD_TRACKING_FIELDS) {
    if (!params.has(field)) continue
    const value = params.get(field)?.trim() ?? ''
    if (!value || value.length > STORAGE_LIMIT || current[field] === value) continue
    current[field] = value
    changed = true
  }
  if (changed) writeStored(storage, dealerSlug, current)
  return current
}

/** Tracking remembered for this Euro-Tech visit. Empty for every other dealer. */
export function storedLeadTracking(dealerSlug: string | null | undefined, storage: SourceBrandStorage = browserSourceBrandStorage()): LeadTracking {
  if (dealerSlug !== EUROTECH_SLUG) return {}
  return readStored(storage, dealerSlug)
}

/** Fields to add to a Euro-Tech submission. Other dealers get an empty object. */
export function leadTrackingFields(dealerSlug: string | null | undefined, tracking: LeadTracking = storedLeadTracking(dealerSlug)): LeadTracking {
  if (dealerSlug !== EUROTECH_SLUG) return {}
  const fields: LeadTracking = {}
  for (const field of LEAD_TRACKING_FIELDS) {
    const value = tracking[field]?.trim()
    if (value) fields[field] = value
  }
  return fields
}
