import type { PublicDealerBrand } from '../src/types/dealerBranding.js'
import { appearanceFromStorage, resolveAppearanceValue } from '../src/utils/doorBuilderAppearance.js'
import { normalizeLogoWidth } from '../src/utils/logoWidth.js'
import { MAIN_HGI_BRAND_SLUG, MAIN_HGI_DEFAULT_LOGOS } from '../src/utils/mainHgiBrand.js'

declare const process: { env: Record<string, string | undefined> }

/**
 * Main HGI branding for the root Door Builder (no dealer slug). Saved by Super Admins in the Portal's Main HGI Branding
 * Studio on the single home_guard_settings row, in columns named like the dealer ones. Dealers are never read here,
 * and a dealer slug never reads this: /api/dealer-context?main=1 is the only caller.
 *
 * Returns null (today's built-in root look) when nothing is saved, the columns do not exist yet, or anything fails.
 */
type MainRow = {
  logo_url?: string | null
  logo_light_url?: string | null
  logo_black_url?: string | null
  logo_generated_light_url?: string | null
  logo_generated_light_usable?: boolean | null
  logo_generated_black_url?: string | null
  logo_generated_black_usable?: boolean | null
  logo_header_variant?: string | null
  logo_pages_variant?: string | null
  logo_home_variant?: string | null
  logo_footer_variant?: string | null
  logo_placement?: string | null
  logo_header_width?: number | null
  logo_hero_width?: number | null
  logo_pages_width?: number | null
  logo_footer_width?: number | null
  logo_header_choice?: string | null
  logo_hero_choice?: string | null
  primary_color?: string | null
  secondary_color?: string | null
  door_builder_appearance?: unknown
}

export const MAIN_HGI_COLUMNS = 'logo_url,logo_light_url,logo_black_url,logo_generated_light_url,logo_generated_light_usable,logo_generated_black_url,logo_generated_black_usable,logo_header_variant,logo_pages_variant,logo_placement,logo_header_width,logo_hero_width,logo_header_choice,logo_hero_choice,primary_color,secondary_color,door_builder_appearance'
const MAIN_HGI_PLACEMENT_COLUMNS = 'logo_home_variant,logo_footer_variant,logo_pages_width,logo_footer_width'

const HEX = /^#[0-9a-f]{6}$/i

/** Today's built-in root look for any color not saved yet (same values as the Portal's MAIN_HGI_DEFAULT_COLORS). */
export const MAIN_HGI_DEFAULT_COLORS = { button: '#05040b', footer: '#05040b', header: '#ffffff' } as const

function variant(value: string | null | undefined): 'original' | 'black' | 'white' | null {
  return value === 'original' || value === 'black' || value === 'white' ? value : null
}

function flag(value: boolean | null | undefined): boolean | null {
  return value === true || value === false ? value : null
}

function choice(value: string | null | undefined): 'primary' | 'none' | null {
  return value === 'primary' || value === 'none' ? value : null
}

/** Only this project's public dealer-logos/main-hgi/ files. Anything else is dropped (the built-in logo shows). */
export function mainHgiLogoUrl(value: string | null | undefined, supabaseUrl: string): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    const origin = new URL(supabaseUrl).origin
    const okPath = /^\/storage\/v1\/object\/public\/dealer-logos\/main-hgi\/[A-Za-z0-9._-]+$/.test(url.pathname)
    const okQuery = url.search === '' || /^\?v=[0-9]+$/.test(url.search)
    return url.protocol === 'https:' && url.origin === origin && okPath && okQuery && !url.username && !url.password && !url.hash ? url.toString() : null
  } catch {
    return null
  }
}

/** True when a Super Admin saved anything. An all-empty row keeps today's root exactly. */
export function mainHgiHasBranding(row: MainRow): boolean {
  const appearance = appearanceFromStorage(row.door_builder_appearance)
  return Boolean(
    row.logo_url || row.primary_color || row.secondary_color || row.logo_placement || row.logo_header_choice || row.logo_hero_choice
    || row.logo_header_variant || row.logo_pages_variant || row.logo_home_variant || row.logo_footer_variant
    || row.logo_header_width || row.logo_hero_width || row.logo_pages_width || row.logo_footer_width
    || (appearance && Object.keys(appearance).length),
  )
}

/**
 * Header and Footer are always explicit (saved, or today's white header / near-black footer), and secondaryColor is the
 * Header color, because the shared dealer code picks the automatic logo color (black on light, white on dark) from it.
 * Same rule as the Portal's mainHgiColors, so the Studio preview and this site choose the same logo file.
 */
function mainHgiColors(row: MainRow) {
  const appearance = appearanceFromStorage(row.door_builder_appearance) ?? {}
  const primary = row.primary_color && HEX.test(row.primary_color) ? row.primary_color : MAIN_HGI_DEFAULT_COLORS.button
  const savedSecondary = row.secondary_color && HEX.test(row.secondary_color) ? row.secondary_color : MAIN_HGI_DEFAULT_COLORS.header
  const brand = { primary, secondary: savedSecondary }
  const header = resolveAppearanceValue(appearance.headerBackground, brand) ?? MAIN_HGI_DEFAULT_COLORS.header
  const footer = resolveAppearanceValue(appearance.footerBackground, brand) ?? MAIN_HGI_DEFAULT_COLORS.footer
  return { primaryColor: primary, secondaryColor: header, appearance: { ...appearance, headerBackground: header, footerBackground: footer } }
}

export function mainHgiBrandFromRow(row: MainRow, supabaseUrl: string): PublicDealerBrand | null {
  if (!mainHgiHasBranding(row)) return null
  const logo = (value: string | null | undefined) => mainHgiLogoUrl(value, supabaseUrl)
  const uploaded = logo(row.logo_url)
  // No uploaded logo: the built-in HGI logo files the root uses today (original = black art, white for dark surfaces).
  const files = uploaded
    ? {
        logoUrl: uploaded,
        logoLightUrl: logo(row.logo_light_url),
        logoGeneratedLightUrl: logo(row.logo_generated_light_url),
        logoGeneratedLightUsable: flag(row.logo_generated_light_usable),
        logoBlackUrl: logo(row.logo_black_url),
        logoGeneratedBlackUrl: logo(row.logo_generated_black_url),
        logoGeneratedBlackUsable: flag(row.logo_generated_black_usable),
        logoHeaderVariant: variant(row.logo_header_variant),
        logoPagesVariant: variant(row.logo_pages_variant),
        logoHomeVariant: variant(row.logo_home_variant),
        logoFooterVariant: variant(row.logo_footer_variant),
      }
    : {
        logoUrl: MAIN_HGI_DEFAULT_LOGOS.original,
        logoLightUrl: MAIN_HGI_DEFAULT_LOGOS.white,
        logoGeneratedLightUrl: null,
        logoGeneratedLightUsable: true,
        logoBlackUrl: MAIN_HGI_DEFAULT_LOGOS.black,
        logoGeneratedBlackUrl: null,
        logoGeneratedBlackUsable: null,
        logoHeaderVariant: null,
        logoPagesVariant: null,
      }
  return {
    slug: MAIN_HGI_BRAND_SLUG,
    companyName: 'Home Guard Industries',
    mainHgi: true,
    ...files,
    // Today's root shows its logo in the header, so an unsaved placement stays Header.
    logoPlacement: row.logo_placement === 'hero' ? 'hero' : 'header',
    logoDisplay: 'single',
    logoSecondaryUrl: null,
    logoWebsiteUrl: null,
    logoSecondaryWebsiteUrl: null,
    logoHeaderWidth: normalizeLogoWidth(row.logo_header_width),
    logoHeroWidth: normalizeLogoWidth(row.logo_hero_width),
    logoPagesWidth: normalizeLogoWidth(row.logo_pages_width),
    logoFooterWidth: normalizeLogoWidth(row.logo_footer_width),
    logoSecondaryHeaderWidth: null,
    logoSecondaryHeroWidth: null,
    logoHeaderChoice: choice(row.logo_header_choice),
    logoHeroChoice: choice(row.logo_hero_choice),
    ...mainHgiColors(row),
    websiteUrl: null,
    headingFontFamily: null, headingFontWeight: null, headingFontSize: null,
    bodyFontFamily: null, bodyFontWeight: null, bodyFontSize: null,
    customHeadingFontUrl: null, customHeadingFontName: null, customHeadingFontWeight: null,
    customBodyFontUrl: null, customBodyFontName: null, customBodyFontWeight: null,
  }
}

/** Saved main branding, or null for the built-in look. Never throws: the root must always load. */
export async function resolveMainHgiBrand(): Promise<PublicDealerBrand | null> {
  const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '')
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) return null
  try {
    const headers = { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` }
    const load = (select: string) => {
      const query = new URLSearchParams({ select, limit: '2' })
      return fetch(`${supabaseUrl}/rest/v1/home_guard_settings?${query}`, { headers, signal: AbortSignal.timeout(4000) })
    }
    let response = await load(`${MAIN_HGI_COLUMNS},${MAIN_HGI_PLACEMENT_COLUMNS}`)
    if (!response.ok) {
      const body = await response.text()
      // Placement columns are optional. Any other failure keeps the built-in root look.
      if (response.status !== 400 || !/logo_home_variant|logo_footer_variant|logo_pages_width|logo_footer_width/.test(body)) return null
      response = await load(MAIN_HGI_COLUMNS)
    }
    if (!response.ok) return null
    const rows = await response.json() as MainRow[]
    return rows.length === 1 ? mainHgiBrandFromRow(rows[0], supabaseUrl) : null
  } catch {
    return null
  }
}
