import { next } from '@vercel/functions'
import { embedSlug } from './src/embed/route.js'

// Standalone routes stay out of this matcher. The current visualizer sends no
// Content-Security-Policy and no X-Frame-Options on /, /:slug, or /findmydoor,
// and existing dealer iframes depend on that.
export const config = { matcher: ['/embed/:path*'] }

// The browser checks every ancestor, including intermediate frames. Never
// derive permissions from Origin, Referer, a dealer website field or a query.
// Null means "do not add a framing header" (standalone visualizer behavior).
export function framePolicy(path: string, mapping?: string) {
  if (path !== '/embed' && !path.startsWith('/embed/')) return null
  const slug = embedSlug(path)
  const deny = "frame-ancestors 'none'"
  if (!slug || !mapping) return deny
  try {
    const entries = JSON.parse(mapping)
    const origins: unknown = Object.hasOwn(entries, slug) && entries[slug]
    if (!Array.isArray(origins) || !origins.length || origins.length > 32) return deny
    for (const value of origins) {
      const url = typeof value === 'string' ? new URL(value) : null
      if (!url || !/^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/.test(value) || url.origin !== value || url.port === '0') return deny
    }
    return 'frame-ancestors ' + origins.join(' ')
  } catch { return deny }
}

export default function middleware(request: Request) {
  const path = new URL(request.url).pathname
  const policy = framePolicy(path, process.env.HGI_EMBED_ORIGINS)
  if (!policy) return next()
  return next({ headers: { 'Content-Security-Policy': policy } })
}
