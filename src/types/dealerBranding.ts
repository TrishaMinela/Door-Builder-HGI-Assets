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
  logoWebsiteUrl?: string | null
  logoSecondaryWebsiteUrl?: string | null
  /** Optional saved desktop widths in px. Missing or null keeps the automatic size. See utils/logoWidth.ts. */
  logoHeaderWidth?: number | null
  logoHeroWidth?: number | null
  logoSecondaryHeaderWidth?: number | null
  logoSecondaryHeroWidth?: number | null
  /** Optional saved logo per location. Null on both keeps logoPlacement + logoDisplay. See utils/logoLocations.ts. */
  logoHeaderChoice?: LogoLocationChoice | null
  logoHeroChoice?: LogoLocationChoice | null
  primaryColor: string | null
  secondaryColor: string | null
  websiteUrl: string | null
  phone?: string | null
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
