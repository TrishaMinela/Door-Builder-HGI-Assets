import type { DoorBuilderAppearance } from '../utils/doorBuilderAppearance'
import type { LogoLocationChoice } from '../utils/logoLocations'

export type DealerLogoVariant = 'original' | 'black' | 'white'

export type PublicDealerBrand = {
  slug: string
  companyName: string
  /** The root Door Builder's own saved branding (Main HGI Branding Studio). Never set for a dealer. */
  mainHgi?: true
  logoUrl: string | null
  logoLightUrl: string | null
  logoGeneratedLightUrl: string | null
  logoGeneratedLightUsable: boolean | null
  logoBlackUrl: string | null
  logoGeneratedBlackUrl: string | null
  logoGeneratedBlackUsable: boolean | null
  logoHeaderVariant: DealerLogoVariant | null
  logoPagesVariant: DealerLogoVariant | null
  /** Homepage override. Null keeps the hero on logoHeaderVariant and the homepage header on logoPagesVariant. */
  logoHomeVariant?: DealerLogoVariant | null
  /** Inner-page header stays on logoPagesVariant. Footer is null until an admin saves one, which keeps today's footer. */
  logoFooterVariant?: DealerLogoVariant | null
  logoPlacement: 'header' | 'hero'
  logoDisplay?: 'single' | 'dual'
  logoSecondaryUrl?: string | null
  logoSecondaryLightUrl?: string | null
  logoSecondaryGeneratedLightUrl?: string | null
  logoSecondaryGeneratedLightUsable?: boolean | null
  logoSecondaryBlackUrl?: string | null
  logoSecondaryGeneratedBlackUrl?: string | null
  logoSecondaryGeneratedBlackUsable?: boolean | null
  logoSecondaryHeaderVariant?: DealerLogoVariant | null
  logoSecondaryPagesVariant?: DealerLogoVariant | null
  logoSecondaryHomeVariant?: DealerLogoVariant | null
  logoSecondaryFooterVariant?: DealerLogoVariant | null
  logoWebsiteUrl?: string | null
  logoSecondaryWebsiteUrl?: string | null
  /** Optional saved desktop widths in px. Missing or null keeps the automatic size. See utils/logoWidth.ts. */
  logoHeaderWidth?: number | null
  logoHeroWidth?: number | null
  /** Inner-page header width. Null keeps logoHeaderWidth, so existing headers stay the size they are today. */
  logoPagesWidth?: number | null
  /** Footer logo width. Null keeps the footer's automatic size. */
  logoFooterWidth?: number | null
  logoSecondaryHeaderWidth?: number | null
  logoSecondaryHeroWidth?: number | null
  logoSecondaryPagesWidth?: number | null
  logoSecondaryFooterWidth?: number | null
  /** Optional saved logo per location. Null on both keeps logoPlacement + logoDisplay. See utils/logoLocations.ts. */
  logoHeaderChoice?: LogoLocationChoice | null
  logoHeroChoice?: LogoLocationChoice | null
  primaryColor: string | null
  secondaryColor: string | null
  websiteUrl: string | null
  /** Dealer profile phone. Null or missing falls back to Home Guard's phone in the footer. */
  phone?: string | null
  /** Dealer profile ZIP. Used only as a form placeholder, never as the customer's ZIP. */
  zip?: string | null
  headingFontFamily: string | null
  headingFontWeight: number | null
  headingFontSize: number | null
  bodyFontFamily: string | null
  bodyFontWeight: number | null
  bodyFontSize: number | null
  customHeadingFontUrl: string | null
  customHeadingFontName: string | null
  customHeadingFontWeight: number | null
  customBodyFontUrl: string | null
  customBodyFontName: string | null
  customBodyFontWeight: number | null
  appearance?: DoorBuilderAppearance | null
}
