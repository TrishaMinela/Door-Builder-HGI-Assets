import { isValidDealerSlug } from '../utils/dealerSlug.js'

export function embedSlug(path: string) {
  const slug = /^\/embed\/([^/]+)\/?$/.exec(path)?.[1]
  return slug && isValidDealerSlug(slug) ? slug : null
}

export const embeddedDealer = typeof window === 'undefined' ? null : embedSlug(window.location.pathname)
export const scopedKey = (key: string) => embeddedDealer ? `embed:${embeddedDealer}:${key}` : key

// A same-document handoff must work even when third-party storage is denied.
const values = new Map<string, string>()
export const handoff = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => { values.set(key, value) },
  removeItem: (key: string) => { values.delete(key) },
}
