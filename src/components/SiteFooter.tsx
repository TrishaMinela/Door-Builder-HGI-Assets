import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Globe, Mail, MapPin, Phone } from 'lucide-react'
import { BetaFeedback } from './BetaFeedback'
import { HgiAttribution } from './HgiAttribution'
import { DealerBrandMark } from './DealerBrandMark'
import type { PublicDealerBrand } from '../types/dealerBranding'
import { dealerFooterContrast, dealerFooterLogo } from '../utils/dealerBranding'
import { footerPhone, footerWebsite, quoteRecipientName } from '../utils/dealerCopy'

/** mainBrand: the root's saved Main HGI branding. The footer keeps the Home Guard logo and contact details, on its colors. */
type Props = { currentStep: string; configuration: Record<string, string>; dealerAccess?: ReactNode; dealerBrand?: PublicDealerBrand | null; mainBrand?: PublicDealerBrand | null }

export function SiteFooter({ currentStep, configuration, dealerAccess, dealerBrand, mainBrand = null }: Props) {
  const dealerSurfaceIsDark = dealerBrand ? dealerFooterContrast(dealerBrand).onDark : false
  // Dealer footer logo fields (logo_footer_width, logo_footer_variant, and the
  // secondary copies) stay on the record and are not drawn. The footer keeps
  // the Home Guard mark. Main HGI, which is not a dealer, is unchanged.
  const footerBrand = dealerBrand ? null : mainBrand
  const savedFooterLogo = footerBrand ? dealerFooterLogo(footerBrand) : null
  const secondFooterLogo = footerBrand ? dealerFooterLogo(footerBrand, true) : null
  const firstFooterUrl = savedFooterLogo?.logoUrl ?? secondFooterLogo?.logoUrl
  const phone = footerPhone(dealerBrand?.phone, dealerBrand?.companyName)
  const website = footerWebsite(dealerBrand?.websiteUrl)
  const footerRef = useRef<HTMLElement>(null)
  // Layout effect in the browser so the phone header offset is set before paint.
  // useEffect on the server: this app is not server-rendered, and the markup test renders the footer there.
  const useHeaderMeasure = typeof window === 'undefined' ? useEffect : useLayoutEffect
  useHeaderMeasure(() => {
    const footer = footerRef.current
    const app = footer?.parentElement
    if (!footer || !app) return
    let frame = 0
    const measure = () => {
      frame = 0
      // Fixed phone navigation stops at the footer, just as sticky navigation
      // would stop at its containing block. No footer-height guess is needed.
      app.style.setProperty('--footer-viewport-overlap', `${Math.max(0, window.innerHeight - footer.getBoundingClientRect().top)}px`)
      app.style.setProperty('--site-footer-height', `${footer.getBoundingClientRect().height}px`)
      const chrome = [...app.children].filter(el => el.matches('header,.builder-toolbar,.editing-bar,.dealer-mode-banner-slot'))
      app.style.setProperty('--builder-shell-top', `${chrome.reduce((sum, el) => sum + el.getBoundingClientRect().height, 0)}px`)
      // A saved logo can make the fixed phone header taller than 72px. The stepper,
      // preview, and option list use this variable, so they start below the artwork.
      const header = app.querySelector(':scope > header')
      const sized = header instanceof HTMLElement && getComputedStyle(header).display !== 'none' && header.querySelector('.dealer-logo-frame')
      if (sized && header instanceof HTMLElement) {
        const next = `${Math.ceil(header.getBoundingClientRect().height)}px`
        if (document.documentElement.style.getPropertyValue('--mobile-header-height') !== next) document.documentElement.style.setProperty('--mobile-header-height', next)
      } else if (document.documentElement.style.getPropertyValue('--mobile-header-height')) {
        document.documentElement.style.removeProperty('--mobile-header-height')
      }
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure) }
    const observer = new ResizeObserver(schedule)
    observer.observe(footer)
    for (const child of app.children) if (child.matches('header,.builder-toolbar,.editing-bar,.dealer-mode-banner-slot,main')) observer.observe(child)
    measure()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      observer.disconnect(); cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule)
      app.style.removeProperty('--footer-viewport-overlap'); app.style.removeProperty('--builder-shell-top'); app.style.removeProperty('--site-footer-height')
      document.documentElement.style.removeProperty('--mobile-header-height')
    }
  }, [currentStep])

  return <footer className="site-footer shared-site-footer" ref={footerRef}>
    <div className="site-footer-branding">
      {footerBrand && firstFooterUrl && <DealerBrandMark brand={footerBrand} logoUrl={firstFooterUrl} area="footer"
        secondaryLogoUrl={savedFooterLogo ? secondFooterLogo?.logoUrl : null}
        slots={savedFooterLogo ? ['primary', 'secondary'] : ['secondary']} />}
      {dealerBrand
        ? <HgiAttribution onDarkBackground={dealerSurfaceIsDark} compact={Boolean(firstFooterUrl)} />
        : savedFooterLogo?.logoUrl
        ? null
        : mainBrand
        ? <div className="hgi-attribution hgi-attribution--main"><a href="https://homeguardindustries.com" target="_blank" rel="noreferrer" aria-label="Home Guard Industries website"><img src={dealerFooterContrast(mainBrand).onDark ? '/assets/branding/hgi-logo-white.png' : '/assets/branding/hgi-logo-black.webp'} alt="Home Guard Industries" /></a></div>
        : <a className="site-footer-logo" href="https://homeguardindustries.com" target="_blank" rel="noreferrer" aria-label="Home Guard Industries website"><img src="/assets/branding/hgi-logo-white.png" alt="Home Guard Industries" /></a>}
    </div>
    <div className="site-footer-contact">
      <div className="site-footer-direct">
        <a href={phone.href} aria-label={phone.label}><Phone size={17}/><span>{phone.display}</span></a>
        {!dealerBrand && <a href="mailto:getintouch@homeguardindustries.com" aria-label="Email Home Guard Industries"><Mail size={17}/><span>getintouch@homeguardindustries.com</span></a>}
      </div>
      <div className="site-footer-location">
        {!dealerBrand && <a href="https://www.google.com/maps/place/13101+Main+St,+Grabill,+IN+46741/@41.20679,-84.9711317,17z/data=!3m1!4b1!4m5!3m4!1s0x8816004dd3ac2ac5:0x8788f6dae643c569!8m2!3d41.20679!4d-84.968943" target="_blank" rel="noreferrer" aria-label="View Home Guard Industries on Google Maps"><MapPin size={17}/><span>13101 Main Street, Grabill, IN 46741</span></a>}
        <a href={website.href} target="_blank" rel="noreferrer" aria-label={dealerBrand?.websiteUrl ? `Visit the ${quoteRecipientName(dealerBrand.companyName)} website` : 'Visit the Home Guard Industries website'}><Globe size={17}/><span>{website.label}</span></a>
      </div>
    </div>
    <div className="site-footer-feedback">
      <div className="site-footer-actions">
        <BetaFeedback currentStep={currentStep} configuration={configuration}/>
        {dealerAccess}
      </div>
      <small>Built with <span aria-hidden="true">♥</span> by <a href="https://schoolradius.co/" target="_blank" rel="noreferrer">School Radius</a></small>
    </div>
  </footer>
}
