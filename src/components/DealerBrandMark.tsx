import { useState, type ReactNode } from 'react'
import type { PublicDealerBrand } from '../types/dealerBranding'
import { dealerInitials, dealerLogo, type DealerLogoAnchor } from '../utils/dealerBranding'
import { logoWidthAttributes, type LogoWidthArea, type LogoWidthAttributes } from '../utils/logoWidth'
import type { LogoSlotName } from '../utils/logoLocations'

type Props = {
  brand: PublicDealerBrand
  onDarkBackground?: boolean
  logoUrl?: string | null
  secondaryLogoUrl?: string | null
  contrastContainer?: boolean
  primaryLink?: DealerLogoAnchor | null
  secondaryLink?: DealerLogoAnchor | null
  /** Homepage header, homepage hero, inner-page header, or footer. Each has its own saved width. */
  area?: LogoWidthArea
  innerHeader?: boolean
  /** Which logo is in the first and second position (Logo 2 can be shown on its own). Defaults to Logo 1, then Logo 2. */
  slots?: LogoSlotName[]
}

function LogoLink({ link, children }: { link?: DealerLogoAnchor | null; children: ReactNode }) {
  if (!link) return children
  return <a className="dealer-logo-link logo-pair__link" href={link.href} target="_blank" rel="noopener noreferrer" aria-label={link.label}>{children}</a>
}

/** A saved width past the file's pixel width only blurs. Keep the saved attribute; draw the file's own width. */
function capFrameToFile(image: HTMLImageElement) {
  const saved = Number(image.dataset.logoWidth)
  if (!Number.isFinite(saved) || image.naturalWidth <= 0 || image.naturalWidth >= saved) return
  const frame = image.closest('.dealer-logo-frame')
  if (frame instanceof HTMLElement) frame.style.setProperty('--logo-w', `${image.naturalWidth}px`)
}

function LogoImage({ src, alt, attrs, priority, onError }: { src: string; alt: string; attrs: LogoWidthAttributes | Record<string, never>; priority: boolean; onError: () => void }) {
  return <img src={src} alt={alt} decoding="async" loading="eager" {...{ fetchpriority: priority ? 'high' : 'auto' }} {...attrs} onError={onError} onLoad={(event) => capFrameToFile(event.currentTarget)} />
}

function withFrame(attrs: LogoWidthAttributes | Record<string, never>, node: ReactNode) {
  if (!('data-logo-width' in attrs)) return node
  return <span className="dealer-logo-frame" style={attrs.style}>{node}</span>
}

export function DealerBrandMark({ brand, onDarkBackground = false, logoUrl, secondaryLogoUrl = null, contrastContainer = false, primaryLink = null, secondaryLink = null, area = 'header', innerHeader = false, slots }: Props) {
  const [failedLogo, setFailedLogo] = useState<string | null>(null)
  const [failedSecondary, setFailedSecondary] = useState<string | null>(null)
  const logo = logoUrl === undefined ? dealerLogo(brand, onDarkBackground) : logoUrl
  const showFallback = !logo || failedLogo === logo
  const showSecondary = Boolean(secondaryLogoUrl) && failedSecondary !== secondaryLogoUrl && !showFallback
  const primaryAnchor = showFallback ? null : primaryLink
  const secondaryAnchor = showSecondary ? secondaryLink : null
  // Same attributes and CSS (styles/logoWidth.css) as the Portal draft preview. Null widths add nothing.
  const firstSlot = slots?.[0] ?? 'primary'
  const secondSlot = slots?.[1] ?? 'secondary'
  const widthFor = (slot: LogoSlotName) => {
    const secondary = slot === 'secondary'
    const width = area === 'hero'
      ? (secondary ? brand.logoSecondaryHeroWidth : brand.logoHeroWidth)
      : innerHeader
        ? (secondary ? brand.logoSecondaryInnerWidth ?? brand.logoSecondaryHeaderWidth : brand.logoInnerWidth ?? brand.logoHeaderWidth)
        : area === 'footer'
          ? (secondary ? brand.logoSecondaryFooterWidth : brand.logoFooterWidth)
          : (secondary ? brand.logoSecondaryHomeWidth ?? brand.logoSecondaryHeaderWidth : brand.logoHomeWidth ?? brand.logoHeaderWidth)
    return logoWidthAttributes(area, width)
  }
  const altFor = (slot: LogoSlotName) => (slot === 'secondary' ? `${brand.companyName} partner logo` : `${brand.companyName} logo`)
  const primaryWidth = widthFor(firstSlot)
  const secondaryWidth = widthFor(secondSlot)
  const priority = area !== 'footer'
  const image = logo ? <LogoImage src={logo} alt={primaryAnchor ? '' : altFor(firstSlot)} attrs={primaryWidth} priority={priority} onError={() => setFailedLogo(logo)} /> : null

  return <div className={`dealer-brand-mark${showSecondary ? ' dealer-brand-mark--pair logo-pair' : ''}`} aria-label={`${brand.companyName} dealer branding`}>
    {showFallback
      ? <span className="dealer-brand-fallback" aria-hidden="true">{dealerInitials(brand.companyName)}</span>
      : showSecondary && secondaryLogoUrl
        ? <>
            {withFrame(primaryWidth, <LogoLink link={primaryAnchor}><LogoImage src={logo ?? ''} alt={primaryAnchor ? '' : altFor(firstSlot)} attrs={primaryWidth} priority={priority} onError={() => setFailedLogo(logo ?? '')} /></LogoLink>)}
            <span className="dealer-logo-divider logo-pair__rule" aria-hidden="true" />
            {withFrame(secondaryWidth, <LogoLink link={secondaryAnchor}><LogoImage src={secondaryLogoUrl} alt={secondaryAnchor ? '' : altFor(secondSlot)} attrs={secondaryWidth} priority={priority} onError={() => setFailedSecondary(secondaryLogoUrl)} /></LogoLink>)}
          </>
        : withFrame(primaryWidth, <LogoLink link={primaryAnchor}>{contrastContainer ? <span className="dealer-logo-contrast">{image}</span> : image}</LogoLink>)}
    {showFallback && <strong className="dealer-brand-fallback-name">{brand.companyName}</strong>}
  </div>
}
