import type { CSSProperties } from 'react'
import type { PublicDealerBrand } from '../types/dealerBranding'
import { appearanceCssVars, appearanceMode, dealerAccent, resolveAppearanceValue, resolvedBrandColors } from './doorBuilderAppearance'
import { BRAND_TEXT_SURFACES, WCAG_AA_NORMAL_TEXT, brandContrastVars, contrastRatio, parseHexColor, readableTextOn } from './contrast'
import { logoLocations, surfaceLogoSlots, type LogoLocations, type LogoSlotName } from './logoLocations'

const HEX_COLOR = /^#[0-9a-f]{6}$/i
const FONT_STACKS: Record<string,string>={system:'-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',arial:'Arial,sans-serif',helvetica:'Helvetica,Arial,sans-serif',verdana:'Verdana,Geneva,sans-serif',tahoma:'Tahoma,Verdana,sans-serif',trebuchet:'"Trebuchet MS",Arial,sans-serif',georgia:'Georgia,"Times New Roman",serif',times:'"Times New Roman",Times,serif',courier:'"Courier New",Courier,monospace',montserrat:'Montserrat,Arial,sans-serif',caladea:'Caladea,Georgia,serif'}

function safeColor(value: string | null, fallback: string) {
  return value && HEX_COLOR.test(value) ? value : fallback
}

/**
 * Footer colors that stay readable on the footer's own background (not on the brand secondary color).
 * The background is the saved Footer Background when there is one, else the secondary color the footer already uses.
 * A saved Footer Text/Link/Icon color is kept when it reaches 4.5:1 on that background; otherwise it becomes
 * #000000 or #ffffff, whichever contrasts more. Without a saved color the footer uses that same readable color
 * (`--dealer-footer-foreground`, set only when it differs from the secondary-based color the CSS falls back to).
 */
export function dealerFooterContrast(brand: PublicDealerBrand) {
  const brandColors = resolvedBrandColors({ primaryColor: brand.primaryColor, secondaryColor: brand.secondaryColor })
  const saved = appearanceCssVars(brand.appearance, brandColors)
  const background = parseHexColor(saved['--db-footer-background']) ?? brandColors.secondary
  const readable = readableTextOn(background)
  const vars: Record<string, string> = {}
  // Only when it differs from the secondary-based color the footer already uses, so other brands render untouched.
  if (readable !== readableTextOn(brandColors.secondary)) vars['--dealer-footer-foreground'] = readable
  for (const name of ['--db-footer-text', '--db-footer-link', '--db-footer-icon']) {
    const color = parseHexColor(saved[name])
    if (color) vars[name] = contrastRatio(color, background) >= WCAG_AA_NORMAL_TEXT ? color : readable
  }
  return { background, text: readable, onDark: readable === '#ffffff', vars }
}

export function dealerBrandStyle(brand: PublicDealerBrand): CSSProperties {
  const brandColors = resolvedBrandColors({ primaryColor: brand.primaryColor, secondaryColor: brand.secondaryColor })
  const primary = brandColors.primary
  const secondary = brandColors.secondary
  // Selection highlights use the dealer's Accent Color: the Button color unless a custom accent is saved.
  const accent = dealerAccent(brand.appearance, brandColors)
  const headingCustom=`DealerHeading-${brand.slug}`
  const bodyCustom=`DealerBody-${brand.slug}`
  const headingFont=brand.headingFontFamily==='custom'&&brand.customHeadingFontUrl?`"${headingCustom}",var(--font-heading)`:FONT_STACKS[brand.headingFontFamily||'']
  const bodyFont=brand.bodyFontFamily==='custom'&&brand.customBodyFontUrl?`"${bodyCustom}",var(--font-body)`:FONT_STACKS[brand.bodyFontFamily||'']
  // Readable text everywhere the Button or Accent color is used (see utils/contrast.ts). A custom main background
  // from the simplified appearance settings is one more surface that brand-colored text must read on.
  const bodyBackground = appearanceMode(brand.appearance) === 'simple' ? resolveAppearanceValue(brand.appearance?.bodyBackground, brandColors) : null
  const contrast = brandContrastVars({ button: primary, accent: accent.visible, surfaces: bodyBackground ? [...BRAND_TEXT_SURFACES, bodyBackground] : BRAND_TEXT_SURFACES })
  return {
    '--dealer-primary': primary,
    '--dealer-primary-foreground': readableTextOn(primary),
    '--dealer-secondary': secondary,
    '--dealer-secondary-foreground': readableTextOn(secondary),
    '--peacock': primary,
    '--green': primary,
    '--dealer-accent': accent.visible,
    '--dealer-accent-foreground': contrast['--accent-ink'],
    ...contrast,
    // A very light accent was darkened to stay visible; selected cards also get a dark ring.
    ...(accent.adjusted ? { '--dealer-accent-ring': accent.foreground } : {}),
    ...(headingFont?{'--dealer-heading-font':headingFont}:{}),
    ...(bodyFont?{'--dealer-body-font':bodyFont}:{}),
    ...(brand.headingFontWeight?{'--dealer-heading-weight':String(brand.headingFontWeight)}:{}),
    ...(brand.bodyFontWeight?{'--dealer-body-weight':String(brand.bodyFontWeight)}:{}),
    ...(brand.headingFontSize?{'--dealer-heading-size':`${brand.headingFontSize}px`}:{}),
    ...(brand.bodyFontSize?{'--dealer-body-size':`${brand.bodyFontSize}px`}:{}),
    ...appearanceCssVars(brand.appearance, brandColors),
    ...dealerFooterContrast(brand).vars,
  } as CSSProperties
}

export function dealerCustomFontCss(brand:PublicDealerBrand){
  const rules:string[]=[]
  if(brand.headingFontFamily==='custom'&&brand.customHeadingFontUrl) rules.push(`@font-face{font-family:"DealerHeading-${brand.slug}";src:url(${JSON.stringify(brand.customHeadingFontUrl)}) format("${brand.customHeadingFontUrl.includes('.woff2')?'woff2':'woff'}");font-weight:${brand.customHeadingFontWeight||brand.headingFontWeight||400};font-display:swap}`)
  if(brand.bodyFontFamily==='custom'&&brand.customBodyFontUrl) rules.push(`@font-face{font-family:"DealerBody-${brand.slug}";src:url(${JSON.stringify(brand.customBodyFontUrl)}) format("${brand.customBodyFontUrl.includes('.woff2')?'woff2':'woff'}");font-weight:${brand.customBodyFontWeight||brand.bodyFontWeight||400};font-display:swap}`)
  return rules.join('')
}

export function dealerInitials(companyName: string) {
  const words = companyName.trim().split(/\s+/).filter(Boolean)
  return words.slice(0, 2).map((word) => word[0]?.toUpperCase()).join('') || 'D'
}

function cleanLogoUrl(value: string | null | undefined) {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

/** Null-variant logo choice only. A null usable flag keeps today's custom-or-generated light merge. */
export function resolvedDealerLightLogo(brand: PublicDealerBrand) {
  const custom = cleanLogoUrl(brand.logoLightUrl)
  if (custom) return custom
  if (brand.logoGeneratedLightUsable === false) return null
  return cleanLogoUrl(brand.logoGeneratedLightUrl)
}

/** Explicit white: custom upload, otherwise the generated file only when it is marked usable. */
export function explicitWhiteLogoUrl(brand: PublicDealerBrand) {
  const custom = cleanLogoUrl(brand.logoLightUrl)
  if (custom) return custom
  if (brand.logoGeneratedLightUsable === true) return cleanLogoUrl(brand.logoGeneratedLightUrl)
  return null
}

/** Explicit black: custom upload, otherwise the generated file only when it is marked usable. */
export function explicitBlackLogoUrl(brand: PublicDealerBrand) {
  const custom = cleanLogoUrl(brand.logoBlackUrl)
  if (custom) return custom
  if (brand.logoGeneratedBlackUsable === true) return cleanLogoUrl(brand.logoGeneratedBlackUrl)
  return null
}

export function dealerLogo(brand: PublicDealerBrand, onDarkBackground = false) {
  const light = resolvedDealerLightLogo(brand)
  return onDarkBackground ? light || brand.logoUrl : brand.logoUrl || light
}

export type DealerLogoPlacement = {
  placement: 'header' | 'hero'
  headerIsDark: boolean
  logoUrl: string | null
  heroUsesDarkSurface: boolean
}

function relativeLuminance(value: string) {
  const channel = (start: number) => {
    const srgb = Number.parseInt(value.slice(start, start + 2), 16) / 255
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

export function brandColorContrast(first: string | null, second: string | null) {
  const firstColor = safeColor(first, '#0d666c')
  const secondColor = safeColor(second, '#05040b')
  const lighter = Math.max(relativeLuminance(firstColor), relativeLuminance(secondColor))
  const darker = Math.min(relativeLuminance(firstColor), relativeLuminance(secondColor))
  return (lighter + 0.05) / (darker + 0.05)
}

export function dealerLogoPlacement(brand: PublicDealerBrand): DealerLogoPlacement {
  const headerIsDark = !isLightBrandColor(safeColor(brand.secondaryColor, '#05040b'))
  const placement = brand.logoPlacement === 'header' ? 'header' : 'hero'
  const light = resolvedDealerLightLogo(brand)
  if (placement === 'header') {
    return {
      placement,
      headerIsDark,
      logoUrl: headerIsDark ? light || brand.logoUrl : brand.logoUrl || light,
      heroUsesDarkSurface: false,
    }
  }
  return {
    placement,
    headerIsDark,
    logoUrl: brand.logoUrl || light,
    heroUsesDarkSurface: !brand.logoUrl && Boolean(light),
  }
}

export type DealerLogoSurface = 'home-header' | 'home-hero' | 'page-header'

/** Homepage surfaces can share one saved choice. Null keeps hero and homepage header independent, as they are today. */
function savedSurfaceVariant(brand: PublicDealerBrand, surface: DealerLogoSurface) {
  const home = explicitLogoVariant(brand.logoHomeVariant)
  if (home && (surface === 'home-hero' || surface === 'home-header')) return home
  return explicitLogoVariant(surface === 'home-hero' ? brand.logoHeaderVariant : brand.logoPagesVariant)
}

export type DealerSurfaceLogo = {
  logoUrl: string | null
  needsContrastContainer: boolean
  usesDarkSurface: boolean
}

function explicitLogoVariant(value: PublicDealerBrand['logoHeaderVariant'] | undefined) {
  return value === 'original' || value === 'black' || value === 'white' ? value : null
}

export function dealerSurfaceLogo(brand: PublicDealerBrand, surface: DealerLogoSurface): DealerSurfaceLogo | null {
  const placement = brand.logoPlacement === 'header' ? 'header' : 'hero'
  if (surface === 'home-header' && placement !== 'header') return null
  if (surface === 'home-hero' && placement !== 'hero') return null
  return surfaceLogo(brand, surface)
}

/** Logo 1 on one surface, whatever the homepage spot. dealerSurfaceLogo adds the legacy spot rule on top. */
function surfaceLogo(brand: PublicDealerBrand, surface: DealerLogoSurface): DealerSurfaceLogo {
  const headerIsDark = !isLightBrandColor(safeColor(brand.secondaryColor, '#05040b'))
  const legacyLight = resolvedDealerLightLogo(brand)
  // Header and Hero have independent choices. The hero uses logo_header_variant; every header (the homepage header
  // and the top bar of other pages) uses logo_pages_variant. With no saved choice the legacy fallback below is kept,
  // so dealers who never chose a variation look exactly as before.
  // An explicit Original, White, or Black choice is used as saved. A dark header does not
  // replace it with the white file. Null still uses the legacy light-on-dark fallback below.
  const variant = savedSurfaceVariant(brand, surface)
  const legacy = surface === 'home-hero'
    ? { logoUrl: brand.logoUrl || legacyLight, needsContrastContainer: false, usesDarkSurface: false }
    : { logoUrl: headerIsDark ? legacyLight || brand.logoUrl : brand.logoUrl || legacyLight, needsContrastContainer: false, usesDarkSurface: false }
  if (!variant) return legacy

  const selected = variant === 'white'
    ? explicitWhiteLogoUrl(brand)
    : variant === 'black'
      ? explicitBlackLogoUrl(brand)
      : cleanLogoUrl(brand.logoUrl)
  if (selected) {
    return {
      logoUrl: selected,
      needsContrastContainer: false,
      usesDarkSurface: false,
    }
  }
  const original = cleanLogoUrl(brand.logoUrl)
  if (original && variant !== 'original') {
    return { logoUrl: original, needsContrastContainer: false, usesDarkSurface: false }
  }
  return { logoUrl: null, needsContrastContainer: false, usesDarkSurface: false }
}

export type DealerSurfaceLogos = {
  primary: DealerSurfaceLogo | null
  secondary: DealerSurfaceLogo | null
  showPair: boolean
}

function secondaryBrand(brand: PublicDealerBrand): PublicDealerBrand {
  return {
    ...brand,
    logoUrl: brand.logoSecondaryUrl ?? null,
    logoLightUrl: brand.logoSecondaryLightUrl ?? null,
    logoGeneratedLightUrl: brand.logoSecondaryGeneratedLightUrl ?? null,
    logoGeneratedLightUsable: brand.logoSecondaryGeneratedLightUsable ?? null,
    logoBlackUrl: brand.logoSecondaryBlackUrl ?? null,
    logoGeneratedBlackUrl: brand.logoSecondaryGeneratedBlackUrl ?? null,
    logoGeneratedBlackUsable: brand.logoSecondaryGeneratedBlackUsable ?? null,
  }
}

/** NULL follows Logo 1. A missing selected file does not switch to another color. */
export function secondaryVariantForSurface(brand: PublicDealerBrand, surface: DealerLogoSurface) {
  const primary = savedSurfaceVariant(brand, surface)
  const homepage = explicitLogoVariant(brand.logoHomeVariant) && (surface === 'home-hero' || surface === 'home-header')
  const own = explicitLogoVariant(homepage
    ? brand.logoSecondaryHomeVariant ?? (surface === 'home-hero' ? brand.logoSecondaryHeaderVariant : brand.logoSecondaryPagesVariant)
    : surface === 'home-hero' ? brand.logoSecondaryHeaderVariant : brand.logoSecondaryPagesVariant)
  return own ?? primary
}

/**
 * Footer logo only after an admin saves Original, White, or Black. Null keeps the footer
 * that is live today. A missing white or black file falls back to the original, never to the other color.
 */
export function dealerFooterLogo(brand: PublicDealerBrand): DealerSurfaceLogo | null {
  const variant = explicitLogoVariant(brand.logoFooterVariant)
  if (!variant) return null
  const selected = variant === 'white'
    ? explicitWhiteLogoUrl(brand)
    : variant === 'black'
      ? explicitBlackLogoUrl(brand)
      : cleanLogoUrl(brand.logoUrl)
  if (selected) return { logoUrl: selected, needsContrastContainer: false, usesDarkSurface: false }
  const original = cleanLogoUrl(brand.logoUrl)
  if (original && variant !== 'original') return { logoUrl: original, needsContrastContainer: false, usesDarkSurface: false }
  return null
}

/** Selected file only. A missing white or black file does not switch to another color. */
export function selectedSecondaryLogoUrl(brand: PublicDealerBrand, surface: DealerLogoSurface): string | null {
  const second = secondaryBrand(brand)
  const variant = secondaryVariantForSurface(brand, surface)
  if (variant === 'white') return explicitWhiteLogoUrl(second)
  if (variant === 'black') return explicitBlackLogoUrl(second)
  if (variant === 'original') return cleanLogoUrl(second.logoUrl)
  return surfaceLogo(second, surface).logoUrl
}

/** Two logos when the second file exists. A missing second file leaves the first logo alone. */
export function dealerSurfaceLogos(brand: PublicDealerBrand, surface: DealerLogoSurface): DealerSurfaceLogos {
  const primary = dealerSurfaceLogo(brand, surface)
  if (brand.logoDisplay !== 'dual' || !primary?.logoUrl) return { primary, secondary: null, showPair: false }
  const logoUrl = selectedSecondaryLogoUrl(brand, surface)
  if (!logoUrl) return { primary, secondary: null, showPair: false }
  return {
    primary,
    secondary: { logoUrl, needsContrastContainer: false, usesDarkSurface: false },
    showPair: true,
  }
}

/** Header and Hero logo choices, from the location picker or, until one is saved, from logo_placement + logo_display. */
export function dealerLogoLocations(brand: PublicDealerBrand): LogoLocations {
  return logoLocations({ headerChoice: brand.logoHeaderChoice, heroChoice: brand.logoHeroChoice, placement: brand.logoPlacement, display: brand.logoDisplay })
}

export type DealerLocationLogos = DealerSurfaceLogos & {
  /** Which logo sits in the first and second position, for its link and its saved width. */
  slots: LogoSlotName[]
}

/**
 * The logos one surface shows. Dealers who never used the location picker get exactly dealerSurfaceLogos, as
 * before. Saved choices show the chosen logos in that location, each with its own saved variation for that
 * location; a logo whose chosen file is missing is left out rather than swapped for another logo or color.
 */
export function dealerLocationLogos(brand: PublicDealerBrand, surface: DealerLogoSurface): DealerLocationLogos {
  const locations = dealerLogoLocations(brand)
  if (!locations.explicit) {
    const legacy = dealerSurfaceLogos(brand, surface)
    return { ...legacy, slots: legacy.showPair ? ['primary', 'secondary'] : ['primary'] }
  }
  const shown = surfaceLogoSlots(locations, surface)
    .map((slot) => ({ slot, logo: slot === 'primary' ? surfaceLogo(brand, surface) : secondarySurfaceLogo(brand, surface) }))
    .filter((item): item is { slot: LogoSlotName; logo: DealerSurfaceLogo } => Boolean(item.logo?.logoUrl))
  return {
    primary: shown[0]?.logo ?? null,
    secondary: shown[1]?.logo ?? null,
    showPair: shown.length > 1,
    slots: shown.map((item) => item.slot),
  }
}

function secondarySurfaceLogo(brand: PublicDealerBrand, surface: DealerLogoSurface): DealerSurfaceLogo | null {
  const logoUrl = selectedSecondaryLogoUrl(brand, surface)
  return logoUrl ? { logoUrl, needsContrastContainer: false, usesDarkSurface: false } : null
}

/** True when the homepage hero shows a dealer logo (the legacy Hero spot, or a saved hero choice other than None). */
export function dealerHeroShowsLogo(brand: PublicDealerBrand): boolean {
  const locations = dealerLogoLocations(brand)
  if (!locations.explicit) return brand.logoPlacement !== 'header'
  return dealerLocationLogos(brand, 'home-hero').primary != null
}

export type DealerLogoAnchor = { href: string; label: string }

/** Accept only http(s). Reject javascript:, data:, and other schemes before a logo becomes a link. */
function hasControlCharacter(value: string) {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code <= 31 || code === 127) return true
  }
  return false
}

export function safeLogoWebsite(value: string | null | undefined): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 2000 || hasControlCharacter(trimmed) || /\s/.test(trimmed) || !/^https?:\/\//i.test(trimmed)) return null
  try {
    const url = new URL(trimmed)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

/** Logo 1 uses its address, then the company website. Logo 2 never borrows either address. */
export function dealerLogoAnchor(brand: PublicDealerBrand, slot: 'primary' | 'secondary'): DealerLogoAnchor | null {
  const href = slot === 'secondary'
    ? safeLogoWebsite(brand.logoSecondaryWebsiteUrl)
    : safeLogoWebsite(brand.logoWebsiteUrl) ?? safeLogoWebsite(brand.websiteUrl)
  if (!href) return null
  return {
    href,
    label: slot === 'secondary'
      ? `${brand.companyName} partner website (opens in new tab)`
      : `${brand.companyName} website (opens in new tab)`,
  }
}

export function isLightBrandColor(value: string | null) {
  if (!value || !HEX_COLOR.test(value)) return false
  const channel = (start: number) => {
    const srgb = Number.parseInt(value.slice(start, start + 2), 16) / 255
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  }
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
  const contrastWithBlack = (luminance + 0.05) / 0.05
  const contrastWithWhite = 1.05 / (luminance + 0.05)
  return contrastWithBlack >= contrastWithWhite
}
