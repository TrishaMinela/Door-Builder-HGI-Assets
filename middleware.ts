import { next } from '@vercel/functions'
import { embedSlug } from './src/embed/route.js'

export const config = { matcher: ['/', '/:slug', '/embed/:path*'] }

// The browser checks every ancestor, including intermediate frames. Never
// derive permissions from Origin, Referer, a dealer website field or a query.
export function framePolicy(path: string, mapping?: string) {
  const slug = embedSlug(path)
  const deny = "frame-ancestors 'none'"
  if (!slug || !mapping) return deny
  try {
    const entries = JSON.parse(mapping)
    const origins: unknown = Object.hasOwn(entries, slug) && entries[slug]
    if (!Array.isArray(origins) || !origins.length || origins.length > 32) return deny
    for (const value of origins) {
      if (typeof value !== 'string' || !/^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/.test(value)
        || new URL(value).origin !== value) return deny
    }
    return 'frame-ancestors ' + origins.join(' ')
  } catch { return deny }
}

export default function middleware(request: Request) {
  const path = new URL(request.url).pathname
  return next({ headers: { 'Content-Security-Policy': framePolicy(path, process.env.HGI_EMBED_ORIGINS) } })
}
