import { DealerResolutionError, resolveDealerBrand } from '../server/dealerResolution.js'
import { resolveMainHgiBrand } from '../server/mainHgiBranding.js'

type ApiRequest = { method?: string; query?: Record<string, string | string[] | undefined> }
type ApiResponse = { status: (code: number) => ApiResponse; json: (body: unknown) => void; setHeader: (name: string, value: string) => void }

export default async function handler(request: ApiRequest, response: ApiResponse) {
  response.setHeader('Content-Type', 'application/json')
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET')
    response.status(405).json({ error: 'Method not allowed.' })
    return
  }

  // The root Door Builder (no slug) asks for the Main HGI branding. Saved values only; null = the built-in look.
  // Short shared cache: the same answer for every visitor, and a Super Admin's save shows within about a minute.
  if (request.query?.main === '1' && request.query?.slug === undefined) {
    const dealer = await resolveMainHgiBrand()
    response.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=30')
    response.status(200).json({ available: true, dealer })
    return
  }

  const slug = Array.isArray(request.query?.slug) ? request.query?.slug[0] : request.query?.slug
  try {
    const dealer = await resolveDealerBrand(slug)
    response.setHeader('Cache-Control', 'private, no-store')
    response.status(200).json({ available: true, dealer })
  } catch (error) {
    const status = error instanceof DealerResolutionError ? error.status : 502
    response.status(status).json({ error: status === 502 ? 'Dealer lookup is unavailable.' : 'This dealer link is unavailable.' })
  }
}
