import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { embeddedDealer } from '../embed/route'
import { dealerSlugFromPath } from '../utils/dealerSlug'
import { DealerLinkState } from './DealerLinkState'
import type { PublicDealerBrand } from '../types/dealerBranding'

type Props = { children: (dealerSlug: string | null, dealerBrand: PublicDealerBrand | null, mainBrand: PublicDealerBrand | null) => ReactNode }
type DealerState = 'checking' | 'checking-main' | 'available' | 'unavailable' | 'error'

/** Show "taking longer than usual" after this long. */
export const DEALER_LINK_SLOW_MS = 4000
/** Stop waiting for the dealer lookup after this long and offer Retry instead of loading forever. */
export const DEALER_LINK_TIMEOUT_MS = 15000
/** The root waits at most this long for its saved Main HGI branding, then opens with the built-in look. */
export const MAIN_BRAND_TIMEOUT_MS = 2500
/** Show the loading card on the root only if the branding lookup is slower than this (usually it is not seen). */
export const MAIN_BRAND_LOADING_DELAY_MS = 600

function isUnsupportedBuilderPath(pathname: string) {
  const segments = pathname.split('/').filter(Boolean)
  return segments.length > 0 && dealerSlugFromPath(pathname) === null
}

/** The lookup answered "this link is not a dealer" (400/403/404). Anything else (5xx, 429, 408) is a temporary failure. */
function isInvalidLinkStatus(status: number) {
  return status >= 400 && status < 500 && status !== 408 && status !== 429
}

export function DealerContextGate({ children }: Props) {
  const [dealerSlug] = useState(() => embeddedDealer ?? dealerSlugFromPath(window.location.pathname))
  const [state, setState] = useState<DealerState>(() => {
    if (!embeddedDealer && isUnsupportedBuilderPath(window.location.pathname)) return 'unavailable'
    return dealerSlug ? 'checking' : 'checking-main'
  })
  const [dealerBrand, setDealerBrand] = useState<PublicDealerBrand | null>(null)
  const [mainBrand, setMainBrand] = useState<PublicDealerBrand | null>(null)
  const [mainSlow, setMainSlow] = useState(false)
  const [slow, setSlow] = useState(false)
  const [attempt, setAttempt] = useState(0)

  // Root only (no dealer slug): the Main HGI branding. Any failure or timeout opens the built-in root look; the root
  // never shows an error screen. A dealer link never runs this, so a dealer never gets the main branding.
  useEffect(() => {
    if (dealerSlug || state !== 'checking-main') return
    const controller = new AbortController()
    let cancelled = false
    const slowTimer = window.setTimeout(() => setMainSlow(true), MAIN_BRAND_LOADING_DELAY_MS)
    const timeoutTimer = window.setTimeout(() => controller.abort(), MAIN_BRAND_TIMEOUT_MS)
    void fetch('/api/dealer-context?main=1', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return
        const result = await response.json() as { dealer?: PublicDealerBrand | null }
        if (!cancelled && result.dealer && result.dealer.mainHgi === true) setMainBrand(result.dealer)
      })
      .catch(() => { /* built-in look */ })
      .finally(() => { window.clearTimeout(slowTimer); window.clearTimeout(timeoutTimer); if (!cancelled) setState('available') })
    return () => { cancelled = true; window.clearTimeout(slowTimer); window.clearTimeout(timeoutTimer); controller.abort() }
  }, [dealerSlug, state])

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

  if (state === 'checking-main') return mainSlow ? <DealerLinkState view="loading" /> : null
  if (state === 'checking') return <DealerLinkState view="loading" slow={slow} />
  if (state === 'error') return <DealerLinkState view="error" onRetry={retry} />
  if (state === 'unavailable') return <DealerLinkState view="invalid" />

  return children(dealerSlug, dealerBrand, dealerSlug ? null : mainBrand)
}
