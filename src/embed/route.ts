import { isValidDealerSlug } from '../utils/dealerSlug.js'

export function embedSlug(path: string) {
  const slug = /^\/embed\/([^/]+)\/?$/.exec(path)?.[1]
  return slug && isValidDealerSlug(slug) ? slug : null
}

export const embeddedDealer = typeof window === 'undefined' ? null : embedSlug(window.location.pathname)
export const scopedKey = (key: string) => embeddedDealer ? `embed:${embeddedDealer}:${key}` : key
