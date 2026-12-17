import assert from 'node:assert/strict'
import dealerContext from '../api/dealer-context'
import { dealerFooterLogo, dealerSurfaceLogo } from '../src/utils/dealerBranding'
import { logoWidthAttributes } from '../src/utils/logoWidth'
import { footerPhone, footerWebsite, reviewDescription, REVIEW_HEADING, zipPlaceholder } from '../src/utils/dealerCopy'
import type { PublicDealerBrand } from '../src/types/dealerBranding'

process.env.SUPABASE_URL = 'https://hgi-portal-dev.supabase.invalid'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'server-only-test-key'

const original = 'https://cdn.example.invalid/original.png'
const white = 'https://cdn.example.invalid/white.png'
const black = 'https://cdn.example.invalid/black.png'

function brand(overrides: Partial<PublicDealerBrand> = {}): PublicDealerBrand {
  return {
    slug: 'tag-exteriors',
    companyName: 'Tag Exterior',
    logoUrl: original,
    logoLightUrl: white,
    logoGeneratedLightUrl: null,
    logoGeneratedLightUsable: null,
    logoBlackUrl: black,
    logoGeneratedBlackUrl: null,
    logoGeneratedBlackUsable: null,
    logoHeaderVariant: null,
    logoPagesVariant: null,
    logoPlacement: 'header',
    primaryColor: '#123456',
    secondaryColor: '#111111',
    websiteUrl: 'https://tagexteriors.com/',
    phone: null,
    zip: null,
    headingFontFamily: null, headingFontWeight: null, headingFontSize: null,
    bodyFontFamily: null, bodyFontWeight: null, bodyFontSize: null,
    customHeadingFontUrl: null, customHeadingFontName: null, customHeadingFontWeight: null,
    customBodyFontUrl: null, customBodyFontName: null, customBodyFontWeight: null,
    ...overrides,
  }
}

assert.equal(REVIEW_HEADING, 'Review Your Door')
assert.equal(reviewDescription('Tag Exterior'), 'Send your door configuration to Tag Exterior to request a quote and discuss next steps.')
assert.equal(reviewDescription(null), 'Send your door configuration to Home Guard Industries to request a quote and discuss next steps.')
assert.equal(zipPlaceholder(null), 'ZIP code')
assert.equal(zipPlaceholder('not-a-zip'), 'ZIP code')
assert.equal(zipPlaceholder('46227'), '46227')
assert.equal(zipPlaceholder('46227-1234'), '46227-1234')

const hgiPhone = footerPhone(null, 'Tag Exterior')
assert.equal(hgiPhone.display, '1-800-525-1885')
assert.match(hgiPhone.label, /Home Guard Industries/)
const dealerPhone = footerPhone('(317) 757-5005', 'TAG Exteriors')
assert.equal(dealerPhone.display, '(317) 757-5005')
assert.equal(dealerPhone.href, 'tel:3177575005')
assert.doesNotMatch(dealerPhone.label, /Home Guard/)
assert.equal(footerWebsite(null).label, 'homeguardindustries.com')
assert.equal(footerWebsite('https://tagexteriors.com/').label, 'tagexteriors.com')

const dark = brand()
assert.equal(dealerSurfaceLogo(dark, 'page-header')?.logoUrl, white, 'unset inner-page variant keeps the light-on-dark logo')
assert.equal(dealerSurfaceLogo(brand({ logoPagesVariant: 'original' }), 'page-header')?.logoUrl, original, 'saved Original is not replaced with white')
assert.equal(dealerSurfaceLogo(brand({ logoPagesVariant: 'black' }), 'page-header')?.logoUrl, black)
assert.equal(dealerSurfaceLogo(brand({ logoPagesVariant: 'white', logoLightUrl: null, logoGeneratedLightUsable: false }), 'page-header')?.logoUrl, original, 'missing white falls back to original')
assert.equal(dealerFooterLogo(dark), null, 'an unsaved footer keeps today\'s footer')
assert.equal(dealerFooterLogo(brand({ logoFooterVariant: 'black' }))?.logoUrl, black)
assert.equal(dealerFooterLogo(brand({ logoFooterVariant: 'white', logoLightUrl: null }))?.logoUrl, original)

const homepage = brand({ logoHomeVariant: 'original', logoPagesVariant: 'white', logoPlacement: 'header' })
assert.equal(dealerSurfaceLogo(homepage, 'home-header')?.logoUrl, original, 'homepage choice does not follow the inner-page choice')
assert.equal(dealerSurfaceLogo(homepage, 'page-header')?.logoUrl, white, 'inner pages keep their own choice')

const legacyHome = brand({ logoHeaderVariant: 'black', logoPagesVariant: 'white', logoPlacement: 'hero' })
assert.equal(dealerSurfaceLogo(legacyHome, 'home-hero')?.logoUrl, black)
assert.equal(dealerSurfaceLogo(legacyHome, 'page-header')?.logoUrl, white)
assert.equal(dealerSurfaceLogo(legacyHome, 'home-header'), null)

const pagesWidth = logoWidthAttributes('pages', 180)
const headerWidth = logoWidthAttributes('header', 180)
assert.equal(pagesWidth['data-logo-area'], 'pages')
assert.equal(headerWidth['data-logo-area'], 'header')
assert.notEqual(pagesWidth['data-logo-area'], headerWidth['data-logo-area'])

const row = {
  id: '63a30db7-9ac6-4d73-87bb-ed2e1906467b',
  is_active: true,
  slug: 'tag-exteriors',
  company_name: 'Tag Exterior',
  logo_url: original,
  logo_light_url: white,
  logo_generated_light_url: null,
  logo_placement: 'header',
  primary_color: '#123456',
  secondary_color: '#111111',
  website: 'https://tagexteriors.com/',
  phone: null,
  zip: null,
  heading_font_family: null, heading_font_weight: null, heading_font_size: null,
  body_font_family: null, body_font_weight: null, body_font_size: null,
  custom_heading_font_url: null, custom_heading_font_name: null, custom_heading_font_weight: null,
  custom_body_font_url: null, custom_body_font_name: null, custom_body_font_weight: null,
  logo_pages_variant: 'original',
  logo_footer_variant: 'black',
  logo_header_width: 220,
  logo_pages_width: 140,
  logo_footer_width: 90,
}

const selects: string[] = []
globalThis.fetch = async (url) => {
  selects.push(new URL(String(url)).searchParams.get('select') ?? '')
  return Response.json([row])
}
const result: { status: number; body: { dealer?: PublicDealerBrand } | null } = { status: 0, body: null }
await dealerContext({ method: 'GET', query: { slug: 'tag-exteriors' } }, {
  setHeader() {},
  status(code: number) { result.status = code; return this },
  json(body: { dealer?: PublicDealerBrand }) { result.body = body },
})
assert.equal(result.status, 200)
const dealer = result.body?.dealer
assert.equal(dealer?.companyName, 'Tag Exterior')
assert.equal(dealer?.phone, null)
assert.equal(dealer?.zip, null)
assert.equal(dealer?.logoPagesVariant, 'original')
assert.equal(dealer?.logoFooterVariant, 'black')
assert.equal(dealer?.logoHeaderWidth, 220)
assert.equal(dealer?.logoPagesWidth, 140)
assert.equal(dealer?.logoFooterWidth, 90)
assert.match(selects[0], /logo_pages_width/)
assert.match(selects[0], /phone,zip/)

selects.length = 0
globalThis.fetch = async (url) => {
  const select = new URL(String(url)).searchParams.get('select') ?? ''
  selects.push(select)
  if (/logo_pages_width/.test(select)) return new Response(JSON.stringify({ message: 'column dealers.logo_pages_width does not exist' }), { status: 400 })
  return Response.json([{ ...row, logo_pages_width: undefined, logo_footer_variant: undefined, phone: undefined }])
}
const fallback: { body: { dealer?: PublicDealerBrand } | null } = { body: null }
await dealerContext({ method: 'GET', query: { slug: 'tag-exteriors' } }, {
  setHeader() {},
  status() { return this },
  json(body: { dealer?: PublicDealerBrand }) { fallback.body = body },
})
assert.equal(selects.length, 2)
assert.equal(fallback.body?.dealer?.logoPagesWidth ?? null, null)
assert.equal(fallback.body?.dealer?.companyName, 'Tag Exterior')

console.log('Dealer placement branding checks passed')
