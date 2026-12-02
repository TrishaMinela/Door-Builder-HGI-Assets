import type { CSSProperties } from 'react'
import type { PublicDealerBrand } from '../types/dealerBranding'
import { dealerBrandStyle, dealerLocationLogos } from '../utils/dealerBranding'
import { SiteFooter } from './SiteFooter'

export type DealerLinkView = 'loading' | 'invalid' | 'error'

type Props = {
  view: DealerLinkView
  /** Loading only: show the "taking longer than usual" note. */
  slow?: boolean
  onRetry?: () => void
  /**
   * Dealer branding that has already resolved. Absent while the dealer is still unknown, which keeps the screen
   * neutral. The logo is whichever variation the dealer selected (never swapped for contrast); the indicator uses
   * the dealer's configured primary button color.
   */
  brand?: PublicDealerBrand | null
}

const HEX = /^#[0-9a-f]{6}$/i

function brandAccent(brand: PublicDealerBrand) {
  const style = dealerBrandStyle(brand) as Record<string, string | undefined>
  const button = style['--db-primary-button-background']
  const accent = button && HEX.test(button) ? button : style['--dealer-primary']
  return accent && HEX.test(accent) ? accent : null
}

export const SLOW_MESSAGE = 'This is taking a little longer than usual. Thanks for your patience.'
export const ERROR_TITLE = 'We couldn’t load your Door Builder.'
export const ERROR_MESSAGE = 'Check your connection and try again.'

export function DealerLinkState({ view, slow = false, onRetry, brand = null }: Props) {
  const logo = brand ? dealerLocationLogos(brand, 'page-header').primary?.logoUrl ?? null : null
  const accent = brand ? brandAccent(brand) : null
  const style = accent ? { '--link-accent': accent } as CSSProperties : undefined

  return <div className="shared-footer-shell builder-typography dealer-link-shell">
    <main className="dealer-link-state" aria-busy={view === 'loading'}>
      <section className={`dealer-link-card dealer-link-card--${view}`} style={style}>
        {view === 'loading' && <>
          {brand && logo && <img className="dealer-link-logo" src={logo} alt={brand.companyName} />}
          <span className="dealer-link-indicator" aria-hidden="true"><i/></span>
          <h1 className="dealer-link-title">Preparing your Door Builder…</h1>
          <p className="dealer-link-note" role="status">{slow ? SLOW_MESSAGE : ''}</p>
        </>}
        {view === 'error' && <div role="alert">
          <h1 className="dealer-link-title">{ERROR_TITLE}</h1>
          <p className="dealer-link-note">{ERROR_MESSAGE}</p>
          <button type="button" className="dealer-link-action" onClick={onRetry}>Retry</button>
        </div>}
        {view === 'invalid' && <>
          <span className="dealer-link-eyebrow">Home Guard Door Builder</span>
          <h1 className="dealer-link-title">This dealer link is unavailable.</h1>
          <p className="dealer-link-note">Please check the link or visit the main Door Builder.</p>
          <a className="dealer-link-action" href="/">Open the Door Builder</a>
        </>}
      </section>
    </main>
    <SiteFooter currentStep={view === 'loading' ? 'dealer-link-check' : view === 'error' ? 'dealer-link-error' : 'dealer-link-unavailable'} configuration={{}}/>
  </div>
}
