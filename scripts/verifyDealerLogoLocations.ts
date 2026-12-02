// Header/Hero logo picker: public lookup, missing-column fallback, the legacy mapping, and independence.
// Synthetic dealers only. No network: fetch is answered in-process.
import assert from 'node:assert/strict'
import dealerContext from '../api/dealer-context'
import type { PublicDealerBrand } from '../src/types/dealerBranding'
import { dealerHeroShowsLogo, dealerLocationLogos, dealerLogoLocations, dealerSurfaceLogos, type DealerLogoSurface } from '../src/utils/dealerBranding'
import { legacyColumnsForLocations, legacyLogoLocations, logoLocations, normalizeLogoLocationChoice, surfaceLogoSlots, type LogoLocationChoice } from '../src/utils/logoLocations'

process.env.SUPABASE_URL = 'https://hgi-portal-dev.supabase.invalid'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'server-only-test-key'

const row = {
  id: '5d7f1e1a-2c4b-4b8e-9a51-0c0b6f3a1d22',
  is_active: true,
  slug: 'synthetic-logo-locations-test',
  company_name: 'Synthetic Logo Locations (TEST ONLY)',
  logo_url: 'https://cdn.example.invalid/one.png',
  logo_light_url: null,
  logo_generated_light_url: null,
  logo_placement: 'hero',
  primary_color: '#1d4e89',
  secondary_color: '#12233d',
  website: null,
  heading_font_family: null, heading_font_weight: null, heading_font_size: null,
  body_font_family: null, body_font_weight: null, body_font_size: null,
  custom_heading_font_url: null, custom_heading_font_name: null, custom_heading_font_weight: null,
  custom_body_font_url: null, custom_body_font_name: null, custom_body_font_weight: null,
}

const selects: string[] = []
async function lookup(dealer: Record<string, unknown>, { columnsExist = true } = {}) {
  selects.length = 0
  globalThis.fetch = async (url) => {
    const select = new URL(String(url)).searchParams.get('select') ?? ''
    selects.push(select)
    if (!columnsExist && /logo_header_choice/.test(select)) {
      return Response.json({ code: '42703', message: 'column dealers.logo_header_choice does not exist' }, { status: 400 })
    }
    return Response.json([dealer])
  }
  const result: { status: number; body: { dealer?: Record<string, unknown> } | null } = { status: 0, body: null }
  await dealerContext(
    { method: 'GET', query: { slug: row.slug } },
    { setHeader() {}, status(code: number) { result.status = code; return this }, json(body: { dealer?: Record<string, unknown> }) { result.body = body } },
  )
  assert.equal(result.status, 200)
  assert.ok(result.body?.dealer)
  return result.body.dealer
}

// 1. Saved choices reach the page; bad values are dropped; before the migration the lookup repeats without them.
const saved = await lookup({ ...row, logo_header_choice: 'secondary', logo_hero_choice: 'primary' })
assert.deepEqual([saved.logoHeaderChoice, saved.logoHeroChoice], ['secondary', 'primary'])
assert.match(selects[0], /logo_header_choice,logo_hero_choice/)
const bad = await lookup({ ...row, logo_header_choice: 'logo3', logo_hero_choice: 7 })
assert.deepEqual([bad.logoHeaderChoice, bad.logoHeroChoice], [null, null])
const before = await lookup(row, { columnsExist: false })
assert.equal(selects.length, 2)
assert.doesNotMatch(selects[1], /logo_header_choice|logo_header_width/)
assert.deepEqual([before.logoHeaderChoice, before.logoHeroChoice], [null, null])
assert.deepEqual(before, await lookup(row))

// 2. The location model.
assert.equal(normalizeLogoLocationChoice('both'), 'both')
assert.equal(normalizeLogoLocationChoice('Both'), null)
assert.deepEqual(legacyLogoLocations('header', 'single'), { header: 'primary', hero: 'none' })
assert.deepEqual(legacyLogoLocations('header', 'dual'), { header: 'both', hero: 'none' })
assert.deepEqual(legacyLogoLocations('hero', 'single'), { header: 'primary', hero: 'primary' })
assert.deepEqual(legacyLogoLocations(null, 'dual'), { header: 'both', hero: 'both' })
assert.deepEqual(logoLocations({ placement: 'hero', display: 'single' }), { header: 'primary', hero: 'primary', explicit: false })
assert.deepEqual(logoLocations({ headerChoice: 'none', placement: 'hero', display: 'single' }), { header: 'none', hero: 'primary', explicit: true })
assert.deepEqual(surfaceLogoSlots({ header: 'primary', hero: 'primary' }, 'home-header'), [])
assert.deepEqual(surfaceLogoSlots({ header: 'primary', hero: 'primary' }, 'page-header'), ['primary'])
assert.deepEqual(surfaceLogoSlots({ header: 'both', hero: 'primary' }, 'home-header'), ['secondary'])
assert.deepEqual(surfaceLogoSlots({ header: 'secondary', hero: 'primary' }, 'home-header'), ['secondary'])
assert.deepEqual(legacyColumnsForLocations({ header: 'secondary', hero: 'primary' }), { logo_placement: 'hero', logo_display: 'dual' })
assert.deepEqual(legacyColumnsForLocations({ header: 'primary', hero: 'none' }), { logo_placement: 'header', logo_display: 'single' })

// 3. Every legacy combination renders exactly as before, with or without the equivalent explicit choices.
const files = {
  one: 'https://cdn.example.invalid/one.png', oneWhite: 'https://cdn.example.invalid/one-white.png', oneBlack: 'https://cdn.example.invalid/one-black.png',
  two: 'https://cdn.example.invalid/two.png', twoWhite: 'https://cdn.example.invalid/two-white.png', twoBlack: 'https://cdn.example.invalid/two-black.png',
}
function brand(overrides: Partial<PublicDealerBrand> = {}): PublicDealerBrand {
  return {
    slug: 'synthetic', companyName: 'Synthetic (TEST ONLY)',
    logoUrl: files.one, logoLightUrl: null, logoGeneratedLightUrl: files.oneWhite, logoGeneratedLightUsable: true,
    logoBlackUrl: files.oneBlack, logoGeneratedBlackUrl: null, logoGeneratedBlackUsable: null,
    logoHeaderVariant: null, logoPagesVariant: null, logoPlacement: 'hero', logoDisplay: 'single',
    logoSecondaryUrl: files.two, logoSecondaryLightUrl: files.twoWhite, logoSecondaryGeneratedLightUrl: null, logoSecondaryGeneratedLightUsable: null,
    logoSecondaryBlackUrl: null, logoSecondaryGeneratedBlackUrl: null, logoSecondaryGeneratedBlackUsable: null,
    logoSecondaryHeaderVariant: null, logoSecondaryPagesVariant: null,
    primaryColor: '#1d4e89', secondaryColor: '#12233d', websiteUrl: null,
    headingFontFamily: null, headingFontWeight: null, headingFontSize: null, bodyFontFamily: null, bodyFontWeight: null, bodyFontSize: null,
    customHeadingFontUrl: null, customHeadingFontName: null, customHeadingFontWeight: null, customBodyFontUrl: null, customBodyFontName: null, customBodyFontWeight: null,
    ...overrides,
  }
}
const surfaces: DealerLogoSurface[] = ['home-header', 'home-hero', 'page-header']
const variants = [null, 'original', 'white', 'black'] as const
const shape = (logos: { primary: { logoUrl: string | null } | null; secondary: { logoUrl: string | null } | null; showPair: boolean }) =>
  JSON.stringify([logos.primary?.logoUrl ?? null, logos.showPair ? logos.secondary?.logoUrl ?? null : null])
let legacyChecks = 0
for (const placement of ['header', 'hero'] as const) {
  for (const display of ['single', 'dual'] as const) {
    for (const secondaryColor of ['#12233d', '#f7f8f9', null]) {
      for (const hero1 of variants) for (const header1 of variants) for (const hero2 of variants) for (const header2 of variants) {
        for (const second of [files.two, null]) {
          const legacy = brand({ logoPlacement: placement, logoDisplay: display, secondaryColor, logoHeaderVariant: hero1, logoPagesVariant: header1, logoSecondaryHeaderVariant: hero2, logoSecondaryPagesVariant: header2, logoSecondaryUrl: second })
          const mapped = legacyLogoLocations(placement, display)
          const explicit = { ...legacy, logoHeaderChoice: mapped.header, logoHeroChoice: mapped.hero }
          assert.equal(dealerLogoLocations(legacy).explicit, false)
          assert.equal(dealerHeroShowsLogo(explicit), dealerHeroShowsLogo(legacy))
          for (const surface of surfaces) {
            const today = dealerSurfaceLogos(legacy, surface)
            const unchanged = dealerLocationLogos(legacy, surface)
            assert.deepEqual({ primary: unchanged.primary, secondary: unchanged.secondary, showPair: unchanged.showPair }, today)
            // Saving the mapped choices explicitly would also look the same wherever a logo is shown today.
            const resaved = dealerLocationLogos(explicit, surface)
            if (today.primary?.logoUrl || today.primary == null) assert.equal(shape(resaved), shape(today), `${placement} ${display} ${surface} ${hero1}/${header1}/${hero2}/${header2}`)
            legacyChecks += 1
          }
        }
      }
    }
  }
}

// 4. Independent locations. Header Logo 2, Hero Logo 1, each with its own variation.
const independent = brand({ logoHeaderChoice: 'secondary', logoHeroChoice: 'primary', logoHeaderVariant: 'black', logoPagesVariant: 'white', logoSecondaryPagesVariant: 'original' })
assert.equal(shape(dealerLocationLogos(independent, 'home-hero')), JSON.stringify([files.oneBlack, null]))
assert.equal(shape(dealerLocationLogos(independent, 'home-header')), JSON.stringify([files.two, null]))
assert.equal(shape(dealerLocationLogos(independent, 'page-header')), JSON.stringify([files.two, null]))
assert.deepEqual(dealerLocationLogos(independent, 'page-header').slots, ['secondary'])
// Changing the header never changes the hero.
for (const header of ['primary', 'secondary', 'both', 'none'] as LogoLocationChoice[]) {
  assert.equal(shape(dealerLocationLogos({ ...independent, logoHeaderChoice: header }, 'home-hero')), JSON.stringify([files.oneBlack, null]))
}
// Logo 2 with no variation of its own follows Logo 1's variation in that location; its own file, never Logo 1's.
assert.equal(shape(dealerLocationLogos({ ...independent, logoSecondaryPagesVariant: null }, 'page-header')), JSON.stringify([files.twoWhite, null]))
// A chosen file that does not exist is left out, never swapped for another color.
assert.equal(shape(dealerLocationLogos({ ...independent, logoSecondaryPagesVariant: 'black' }, 'page-header')), JSON.stringify([null, null]))
// None.
const none = brand({ logoHeaderChoice: 'none', logoHeroChoice: 'none' })
for (const surface of surfaces) assert.equal(dealerLocationLogos(none, surface).primary, null)
assert.equal(dealerHeroShowsLogo(none), false)
// Both, and Logo 1 in both places: the homepage header does not repeat the hero's logo; other pages still show it.
const both = brand({ logoHeaderChoice: 'both', logoHeroChoice: 'primary', logoPagesVariant: 'original', logoSecondaryPagesVariant: 'white' })
assert.equal(shape(dealerLocationLogos(both, 'page-header')), JSON.stringify([files.one, files.twoWhite]))
assert.equal(shape(dealerLocationLogos(both, 'home-header')), JSON.stringify([files.twoWhite, null]))
assert.deepEqual(dealerLocationLogos(both, 'page-header').slots, ['primary', 'secondary'])
// Without a Logo 2 file, Logo 2 choices show nothing rather than Logo 1.
assert.equal(shape(dealerLocationLogos(brand({ logoSecondaryUrl: null, logoSecondaryLightUrl: null, logoHeaderChoice: 'secondary', logoHeroChoice: 'none' }), 'page-header')), JSON.stringify([null, null]))

console.log(`Verified logo locations: lookup and fallback, ${legacyChecks} legacy combinations unchanged, Header and Hero independent, None, Both, no substitution.`)
