import { embeddedDealer } from '../embed/route.js'
import { dealerSlugFromPath, isValidDealerSlug } from './dealerSlug.js'

/**
 * Website source tracking for Prairie Home Alliance (dealer slug `psw`).
 *
 * One PHA dealer account and one branded visualizer serve six websites. Each
 * website links or embeds the visualizer with an approved `?source=` value,
 * for example https://www.hgidoorbuilder.com/psw?source=cramersiding.
 *
 * Rules:
 * - Only the six values below are accepted, exactly as written. Anything else
 *   is ignored and treated as "no source" (an empty string).
 * - The value is kept in sessionStorage for the visit, so it survives step
 *   changes, Find My Door hand-offs and reloads in the same tab.
 * - A visit that arrives with a valid `?source=` replaces the stored value. A
 *   visit that arrives with an invalid `?source=` clears it, because the
 *   newest entry point cannot be verified.
 * - Other dealers never read, store or send a source value.
 * - The server checks the value again; the browser value is never trusted.
 */
export const PHA_SOURCE_BRANDS = [
  'peoriasiding',
  'cramersiding',
  'jbdsiding',
  'americansidingandwindow',
  'stjoesiding',
  'prairiehomealliance',
] as const

export type PhaSourceBrand = typeof PHA_SOURCE_BRANDS[number]

/** Dealer slugs that use website source tracking. Only Prairie Home Alliance / PSW. */
export const SOURCE_BRAND_DEALER_SLUGS: ReadonlySet<string> = new Set(['psw'])

export const SOURCE_BRAND_QUERY_PARAM = 'source'

/** The documented fallback when the source is missing or not approved. */
export const SOURCE_BRAND_FALLBACK = '' as const

const ALLOWED: ReadonlySet<string> = new Set(PHA_SOURCE_BRANDS)

export function validSourceBrand(value: unknown): PhaSourceBrand | typeof SOURCE_BRAND_FALLBACK {
  return typeof value === 'string' && ALLOWED.has(value) ? value as PhaSourceBrand : SOURCE_BRAND_FALLBACK
}

export function dealerUsesSourceBrand(dealerSlug: string | null | undefined): boolean {
  return typeof dealerSlug === 'string' && SOURCE_BRAND_DEALER_SLUGS.has(dealerSlug)
}

export type SourceBrandStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const memory = new Map<string, string>()
const memoryStorage: SourceBrandStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => { memory.set(key, value) },
  removeItem: (key) => { memory.delete(key) },
}

/** sessionStorage when the browser allows it (some embedded iframes do not), otherwise memory for this page. */
export function browserSourceBrandStorage(): SourceBrandStorage {
  try {
    const storage = window.sessionStorage
    const probe = '__hgi_source_brand_probe__'
    storage.setItem(probe, '1')
    storage.removeItem(probe)
    return storage
  } catch {
    return memoryStorage
  }
}

export function sourceBrandStorageKey(dealerSlug: string) {
  return `hgi:source-brand:${dealerSlug}`
}

function dealerSlugFromLocation(pathname: string, search: string): string | null {
  const fromPath = dealerSlugFromPath(pathname)
  if (fromPath) return fromPath
  if (pathname.replace(/\/+$/, '') === '/findmydoor') {
    const dealer = new URLSearchParams(search).get('dealer') ?? ''
    return isValidDealerSlug(dealer) ? dealer : null
  }
  return null
}

function safeGet(storage: SourceBrandStorage, key: string) {
  try { return storage.getItem(key) } catch { return null }
}

function safeSet(storage: SourceBrandStorage, key: string, value: string | null) {
  try {
    if (value) storage.setItem(key, value)
    else storage.removeItem(key)
  } catch {
    // Storage can be blocked inside some embeds. The value then lasts for this page only.
  }
}

/** Reads `?source=` on page load and remembers it for this visit. Returns the source in effect. */
export function captureSourceBrand(location: { pathname: string; search: string }, storage: SourceBrandStorage = browserSourceBrandStorage()) {
  const dealerSlug = dealerSlugFromLocation(location.pathname, location.search)
  if (!dealerUsesSourceBrand(dealerSlug)) return SOURCE_BRAND_FALLBACK
  const key = sourceBrandStorageKey(dealerSlug!)
  const params = new URLSearchParams(location.search)
  if (params.has(SOURCE_BRAND_QUERY_PARAM)) {
    const brand = validSourceBrand(params.get(SOURCE_BRAND_QUERY_PARAM))
    safeSet(storage, key, brand || null)
    return brand
  }
  return validSourceBrand(safeGet(storage, key))
}

/** The remembered source for this dealer, or the empty-string fallback. */
export function storedSourceBrand(dealerSlug: string | null | undefined, storage: SourceBrandStorage = browserSourceBrandStorage()) {
  if (!dealerUsesSourceBrand(dealerSlug)) return SOURCE_BRAND_FALLBACK
  if (embeddedDealer) {
    const sources = new URLSearchParams(window.location.search).getAll(SOURCE_BRAND_QUERY_PARAM)
    return dealerSlug === embeddedDealer && sources.length === 1 ? validSourceBrand(sources[0]) : ''
  }
  return validSourceBrand(safeGet(storage, sourceBrandStorageKey(dealerSlug!)))
}
