import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { dealerSlugFromPath } from '../utils/dealerSlug'
import { DealerLinkState } from './DealerLinkState'
import type { PublicDealerBrand } from '../types/dealerBranding'

type Props = { children: (dealerSlug: string | null, dealerBrand: PublicDealerBrand | null) => ReactNode }
type DealerState = 'checking' | 'available' | 'unavailable' | 'error'

/** Show "taking longer than usual" after this long. */
export const DEALER_LINK_SLOW_MS = 4000
/** Stop waiting for the dealer lookup after this long and offer Retry instead of loading forever. */
export const DEALER_LINK_TIMEOUT_MS = 15000

function isUnsupportedBuilderPath(pathname: string) {
  const segments = pathname.split('/').filter(Boolean)
  return segments.length > 0 && dealerSlugFromPath(pathname) === null
}

/** The lookup answered "this link is not a dealer" (400/403/404). Anything else (5xx, 429, 408) is a temporary failure. */
function isInvalidLinkStatus(status: number) {
  return status >= 400 && status < 500 && status !== 408 && status !== 429
}

export function DealerContextGate({ children }: Props) {
  const [dealerSlug] = useState(() => dealerSlugFromPath(window.location.pathname))
  const [state, setState] = useState<DealerState>(() => {
    if (isUnsupportedBuilderPath(window.location.pathname)) return 'unavailable'
    return dealerSlug ? 'checking' : 'available'
  })
  const [dealerBrand, setDealerBrand] = useState<PublicDealerBrand | null>(null)
  const [slow, setSlow] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!dealerSlug) return
    const controller = new AbortController()
    let timedOut = false
    const slowTimer = window.setTimeout(() => setSlow(true), DEALER_LINK_SLOW_MS)
    const timeoutTimer = window.setTimeout(() => { timedOut = true; controller.abort() }, DEALER_LINK_TIMEOUT_MS)

    void fetch(`/api/dealer-context?slug=${encodeURIComponent(dealerSlug)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          setState(isInvalidLinkStatus(response.status) ? 'unavailable' : 'error')
          return
        }
        const result = await response.json() as { dealer?: PublicDealerBrand }
        if (!result.dealer || result.dealer.slug !== dealerSlug) {
          setState('unavailable')
          return
        }
        setDealerBrand(result.dealer)
        setState('available')
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError' && !timedOut) return
        setState('error')
      })
      .finally(() => { window.clearTimeout(slowTimer); window.clearTimeout(timeoutTimer) })

    return () => { window.clearTimeout(slowTimer); window.clearTimeout(timeoutTimer); controller.abort() }
  }, [dealerSlug, attempt])

  const retry = useCallback(() => { setSlow(false); setState('checking'); setAttempt((count) => count + 1) }, [])

  if (state === 'checking') return <DealerLinkState view="loading" slow={slow} />
  if (state === 'error') return <DealerLinkState view="error" onRetry={retry} />
  if (state === 'unavailable') return <DealerLinkState view="invalid" />

  return children(dealerSlug, dealerBrand)
}
