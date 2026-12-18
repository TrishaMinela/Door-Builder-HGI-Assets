import assert from 'node:assert/strict'
import { brandContrastVars } from '../src/utils/contrast'
import { readFile } from 'node:fs/promises'
import dealerContext from '../api/dealer-context'
import { brandColorContrast, dealerBrandStyle, dealerCustomFontCss, dealerInitials, dealerLogo, dealerLogoPlacement, isLightBrandColor } from '../src/utils/dealerBranding'
import { dealerSlugFromPath, isValidDealerSlug } from '../src/utils/dealerSlug'
import type { PublicDealerBrand } from '../src/types/dealerBranding'

process.env.SUPABASE_URL = 'https://hgi-portal-dev.supabase.invalid'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'server-only-test-key'

const dealer = {
  id: '9f2c6160-4f8a-4709-b851-811d9bd726d0',
  is_active: true,
  slug: 'test-dealer-portal-access-qa',
  company_name: 'TEST Dealer - Portal Access QA',
  logo_url: null,
  logo_light_url: 'https://cdn.example.invalid/dealer-light.png',
  logo_generated_light_url: 'https://cdn.example.invalid/dealer-generated-light.png',
  logo_placement: 'hero',
  primary_color: '#2456a6',
  secondary_color: '#f0b429',
  website: 'https://dealer.example.com/home',
  heading_font_family: null, heading_font_weight: null, heading_font_size: null,
  body_font_family: null, body_font_weight: null, body_font_size: null,
  custom_heading_font_url: null, custom_heading_font_name: null, custom_heading_font_weight: null,
  custom_body_font_url: null, custom_body_font_name: null, custom_body_font_weight: null,
}

type ApiResult = { status: number; headers: Record<string, string>; body: unknown }

async function invoke(slug: string, rows: unknown[] = [dealer]): Promise<ApiResult> {
  globalThis.fetch = async (url, options) => {
    assert.match(String(url), /\/rest\/v1\/dealers\?/)
    assert.match(String(url), /slug=eq%2Etest-dealer-portal-access-qa|slug=eq\.test-dealer-portal-access-qa/)
    const headers = new Headers(options?.headers)
    assert.equal(headers.get('apikey'), 'server-only-test-key')
    return Response.json(rows)
  }
  const result: ApiResult = { status: 0, headers: {}, body: null }
  await dealerContext(
    { method: 'GET', query: { slug } },
    {
      setHeader(name, value) { result.headers[name.toLowerCase()] = value },
      status(code) { result.status = code; return this },
      json(body) { result.body = body },
    },
  )
  return result
}

const available = await invoke(dealer.slug)
assert.equal(available.status, 200)
assert.equal(available.headers['content-type'], 'application/json')
assert.equal(available.headers['cache-control'], 'private, no-store')
assert.deepEqual(available.body, {
  available: true,
  dealer: {
    slug: dealer.slug,
    companyName: dealer.company_name,
    logoUrl: dealer.logo_url,
    logoLightUrl: dealer.logo_light_url,
    logoGeneratedLightUrl: dealer.logo_generated_light_url,
    logoGeneratedLightUsable: null,
    logoBlackUrl: null,
    logoGeneratedBlackUrl: null,
    logoGeneratedBlackUsable: null,
    logoHeaderVariant: null,
    logoPagesVariant: null,
    logoInnerVariant: null,
    logoFooterVariant: null,
    logoPlacement: 'hero',
    logoDisplay: 'single',
    logoSecondaryUrl: null,
    logoSecondaryLightUrl: null,
    logoSecondaryGeneratedLightUrl: null,
    logoSecondaryGeneratedLightUsable: null,
    logoSecondaryBlackUrl: null,
    logoSecondaryGeneratedBlackUrl: null,
    logoSecondaryGeneratedBlackUsable: null,
    logoSecondaryHeaderVariant: null,
    logoSecondaryPagesVariant: null,
    logoSecondaryInnerVariant: null,
    logoSecondaryFooterVariant: null,
    logoWebsiteUrl: null,
    logoSecondaryWebsiteUrl: null,
    primaryColor: dealer.primary_color,
    secondaryColor: dealer.secondary_color,
    websiteUrl: 'https://dealer.example.com/home',
    phone: null,
    zip: null,
    headingFontFamily: null, headingFontWeight: null, headingFontSize: null,
    bodyFontFamily: null, bodyFontWeight: null, bodyFontSize: null,
    customHeadingFontUrl: null, customHeadingFontName: null, customHeadingFontWeight: null,
    customBodyFontUrl: null, customBodyFontName: null, customBodyFontWeight: null,
    appearance: null,
    logoHeaderWidth: null,
    logoHeroWidth: null,
    logoHomeWidth: null,
    logoInnerWidth: null,
    logoFooterWidth: null,
    logoSecondaryHeaderWidth: null,
    logoSecondaryHeroWidth: null,
    logoSecondaryHomeWidth: null,
    logoSecondaryInnerWidth: null,
    logoSecondaryFooterWidth: null,
    logoHeaderChoice: null,
    logoHeroChoice: null,
  },
})
assert.equal(JSON.stringify(available.body).includes(dealer.id), false)
assert.equal(JSON.stringify(available.body).includes('server-only-test-key'), false)

const missing = await invoke(dealer.slug, [])
assert.equal(missing.status, 404)
const inactive = await invoke(dealer.slug, [{ ...dealer, is_active: false }])
assert.equal(inactive.status, 403)

assert.equal(dealerSlugFromPath('/test-dealer-portal-access-qa'), dealer.slug)
assert.equal(dealerSlugFromPath('/'), null)
assert.equal(dealerSlugFromPath('/api'), null)
assert.equal(dealerSlugFromPath('/auth'), null)
assert.equal(dealerSlugFromPath('/billing'), null)
assert.equal(dealerSlugFromPath('/test-dealer-portal-access-qa/extra'), null)
assert.equal(isValidDealerSlug('api'), false)
assert.equal(isValidDealerSlug('test-dealer-portal-access-qa'), true)

const publicBrand = (available.body as { dealer: PublicDealerBrand }).dealer
assert.equal(dealerLogo(publicBrand, true), null)
assert.equal(dealerLogo(publicBrand, false), dealer.logo_light_url)

const generatedFallback = await invoke(dealer.slug, [{ ...dealer, logo_light_url: null }])
const generatedBrand = (generatedFallback.body as { dealer: PublicDealerBrand }).dealer
assert.equal(generatedBrand.logoLightUrl, null)
assert.equal(generatedBrand.logoGeneratedLightUrl, dealer.logo_generated_light_url)
assert.equal(generatedBrand.logoGeneratedLightUsable, null)
assert.equal(dealerInitials(dealer.company_name), 'TD')
assert.equal(isLightBrandColor(dealer.secondary_color), true)
assert.deepEqual(dealerBrandStyle(publicBrand), {
  '--dealer-primary': dealer.primary_color,
  '--dealer-primary-foreground': '#ffffff',
  '--dealer-secondary': dealer.secondary_color,
  '--dealer-secondary-foreground': '#000000',
  '--peacock': dealer.primary_color,
  '--green': dealer.primary_color,
  '--dealer-accent': dealer.primary_color,
  '--dealer-accent-foreground': '#ffffff',
  ...brandContrastVars({ button: dealer.primary_color, accent: dealer.primary_color }),
})
assert.deepEqual(dealerBrandStyle({ ...publicBrand, primaryColor: 'url(javascript:bad)', secondaryColor: 'red;display:none' }), {
  '--dealer-primary': '#0d666c',
  '--dealer-primary-foreground': '#ffffff',
  '--dealer-secondary': '#05040b',
  '--dealer-secondary-foreground': '#ffffff',
  '--peacock': '#0d666c',
  '--green': '#0d666c',
  '--dealer-accent': '#0d666c',
  '--dealer-accent-foreground': '#ffffff',
  '--brand-text': '#0d666c',
  '--brand-ink': '#ffffff',
  '--accent-text': '#0d666c',
  '--accent-ink': '#ffffff',
})
// The accent matches the effective Button color unless a custom Accent Color is saved (see verifyDealerAccent.ts).
const accentOf = (overrides: Partial<PublicDealerBrand>) => dealerBrandStyle({ ...publicBrand, ...overrides })['--dealer-accent' as keyof ReturnType<typeof dealerBrandStyle>]
assert.equal(accentOf({ primaryColor: null }), '#0d666c')
assert.equal(accentOf({ primaryColor: '#CE0E2D' }), '#ce0e2d')
assert.equal(accentOf({ primaryColor: '#CE0E2D', appearance: { accentColor: '#1b7f3a' } }), '#1b7f3a')
assert.equal(dealerBrandStyle({ ...publicBrand, primaryColor: '#f7e56b' })['--dealer-primary-foreground' as keyof ReturnType<typeof dealerBrandStyle>], '#000000')
assert.equal(isLightBrandColor('#111827'), false)
assert.equal(isLightBrandColor('#f0b429'), true)
assert.ok(brandColorContrast('#2456a6', '#f0b429') >= 3)
assert.deepEqual(dealerLogoPlacement(publicBrand), {
  placement: 'hero',
  headerIsDark: false,
  logoUrl: dealer.logo_light_url,
  heroUsesDarkSurface: true,
})
assert.deepEqual(dealerLogoPlacement({ ...publicBrand, logoPlacement: 'header', logoUrl: 'https://cdn.example.invalid/normal.png', logoLightUrl: null, logoGeneratedLightUrl: null, primaryColor: '#111827', secondaryColor: '#111827' }), {
  placement: 'header',
  headerIsDark: true,
  logoUrl: 'https://cdn.example.invalid/normal.png',
  heroUsesDarkSurface: false,
})
const invalidPlacement = await invoke(dealer.slug, [{ ...dealer, logo_placement: 'automatic' }])
assert.equal((invalidPlacement.body as { dealer: PublicDealerBrand }).dealer.logoPlacement, 'hero')
const otherDealerPlacement = await invoke(dealer.slug, [{ ...dealer, slug: dealer.slug, logo_placement: 'header' }])
assert.equal((otherDealerPlacement.body as { dealer: PublicDealerBrand }).dealer.logoPlacement, 'header')

const unsafeWebsite = await invoke(dealer.slug, [{ ...dealer, website: 'javascript:alert(1)' }])
assert.equal((unsafeWebsite.body as { dealer: PublicDealerBrand }).dealer.websiteUrl, null)
const customBrand={...publicBrand,headingFontFamily:'custom',headingFontWeight:700,headingFontSize:60,bodyFontFamily:'georgia',bodyFontWeight:400,bodyFontSize:16,customHeadingFontUrl:'https://hgi.supabase.co/storage/v1/object/public/dealer-fonts/dealer/heading.woff2',customHeadingFontName:'Dealer Sans',customHeadingFontWeight:700}
const customStyle=dealerBrandStyle(customBrand)
assert.equal(customStyle['--dealer-heading-size' as keyof typeof customStyle],'60px')
assert.match(String(customStyle['--dealer-heading-font' as keyof typeof customStyle]),/DealerHeading-test-dealer/)
assert.match(dealerCustomFontCss(customBrand),/@font-face.*font-display:swap/)
assert.match(String(customStyle['--dealer-body-font' as keyof typeof customStyle]),/Georgia/)

const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
const footerSource = await readFile(new URL('../src/components/SiteFooter.tsx', import.meta.url), 'utf8')
const attributionSource = await readFile(new URL('../src/components/HgiAttribution.tsx', import.meta.url), 'utf8')
assert.doesNotMatch(appSource, /Presented by/)
assert.match(appSource, /className="dealer-website-link"/)
assert.doesNotMatch(appSource, /header>[\s\S]*?<HgiAttribution/)
assert.match(footerSource, /!dealerBrand && <a href="mailto:/)
assert.match(footerSource, /!dealerBrand && <a href="https:\/\/www\.google\.com\/maps/)
assert.match(attributionSource, /Door Builder & Visualizer provided by/)
assert.match(attributionSource, /hgi-logo-white\.png/)
assert.match(attributionSource, /hgi-logo-black\.webp/)

const vercelConfiguration = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8')) as { rewrites: Array<{ source: string; destination: string }> }
assert.deepEqual(vercelConfiguration.rewrites, [
  { source: '/embed/:slug([a-z0-9-]+)', destination: '/index.html' },
  { source: '/findmydoor', destination: '/index.html' },
  { source: '/:dealerSlug([a-z0-9-]+)', destination: '/index.html' },
])
const dealerContextSource = await readFile(new URL('../api/dealer-context.ts', import.meta.url), 'utf8')
assert.match(dealerContextSource, /from '\.\.\/server\/dealerResolution\.js'/)

console.info('Verified public-safe dealer branding lookup, WCAG contrast selection, dealer-only layout rules, slug isolation, and safe fallbacks.')
