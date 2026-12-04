import type { PublicDealerBrand } from '../types/dealerBranding'

/** Not a dealer slug (dealer slugs never contain this pattern's double dash). Used only for font-face names and keys. */
export const MAIN_HGI_BRAND_SLUG = 'main--hgi'

/** The HGI logo files the root header and footer already use. */
export const MAIN_HGI_DEFAULT_LOGOS = {
  original: '/assets/branding/hgi-logo-black.webp',
  black: '/assets/branding/hgi-logo-black.webp',
  white: '/assets/branding/hgi-logo-white.png',
} as const

export function isMainHgiBrand(brand: PublicDealerBrand | null | undefined): boolean {
  return brand?.mainHgi === true
}
