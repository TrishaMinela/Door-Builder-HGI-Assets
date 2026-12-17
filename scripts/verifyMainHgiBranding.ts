import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import handler from '../api/dealer-context.ts'
import { MAIN_HGI_COLUMNS, mainHgiBrandFromRow, mainHgiHasBranding, mainHgiLogoUrl, resolveMainHgiBrand } from '../server/mainHgiBranding.ts'
import { MAIN_HGI_BRAND_SLUG, isMainHgiBrand } from '../src/utils/mainHgiBrand.ts'

// Synthetic project only. No network: every fetch below is a stub.
const SUPABASE = 'https://example.supabase.co'
const file = (name: string) => `${SUPABASE}/storage/v1/object/public/dealer-logos/main-hgi/${name}`

// 1. Nothing saved = today's root, exactly.
const empty = { logo_url: null, logo_light_url: null, primary_color: null, secondary_color: null, door_builder_appearance: null }
assert.equal(mainHgiHasBranding(empty), false)
assert.equal(mainHgiBrandFromRow(empty, SUPABASE), null)
assert.equal(mainHgiBrandFromRow({ ...empty, door_builder_appearance: {} }, SUPABASE), null)

// 2. Colors only: the built-in HGI logo files, Header placement, no dealer-only features.
const colorsOnly = mainHgiBrandFromRow({ ...empty, primary_color: '#1d4ed8', secondary_color: '#0f172a', door_builder_appearance: { headerBackground: '#0f172a', footerBackground: '#0f172a', accentColor: '#f59e0b' } }, SUPABASE)
assert.ok(colorsOnly)
assert.equal(colorsOnly.mainHgi, true)
assert.equal(isMainHgiBrand(colorsOnly), true)
assert.equal(colorsOnly.slug, MAIN_HGI_BRAND_SLUG)
assert.equal(colorsOnly.companyName, 'Home Guard Industries')
assert.equal(colorsOnly.logoUrl, '/assets/branding/hgi-logo-black.webp')
assert.equal(colorsOnly.logoLightUrl, '/assets/branding/hgi-logo-white.png')
assert.equal(colorsOnly.logoPlacement, 'header')
assert.equal(colorsOnly.logoDisplay, 'single')
assert.equal(colorsOnly.logoSecondaryUrl, null)
assert.equal(colorsOnly.logoWebsiteUrl, null)
assert.equal(colorsOnly.websiteUrl, null)
assert.equal(colorsOnly.primaryColor, '#1d4ed8')
assert.equal(colorsOnly.appearance?.accentColor, '#f59e0b')

const separate = mainHgiBrandFromRow({ ...empty, logo_light_url: file('white.png'), logo_inner_variant: 'white', logo_home_width: 155, logo_inner_width: 99, logo_footer_width: 77 }, SUPABASE)
assert.equal(separate?.logoLightUrl, file('white.png'))
assert.equal(separate?.logoInnerVariant, 'white')
assert.deepEqual([separate?.logoHomeWidth, separate?.logoInnerWidth, separate?.logoFooterWidth], [155, 99, 77])

// 3. An uploaded logo with variants, Hero placement and sizes.
const uploaded = mainHgiBrandFromRow({
  ...empty,
  logo_url: file('logo.png?v=17'), logo_light_url: file('logo-light.png'), logo_black_url: file('logo-black.png'),
  logo_generated_light_url: file('logo-generated-light.png'), logo_generated_light_usable: true,
  logo_header_variant: 'white', logo_pages_variant: 'black', logo_placement: 'hero', logo_header_width: 180, logo_hero_width: 420,
  logo_header_choice: 'primary', logo_hero_choice: 'none', primary_color: 'not-a-color',
}, SUPABASE)
assert.ok(uploaded)
assert.equal(uploaded.logoUrl, file('logo.png?v=17'))
assert.equal(uploaded.logoHeaderVariant, 'white')
assert.equal(uploaded.logoPagesVariant, 'black')
assert.equal(uploaded.logoPlacement, 'hero')
assert.equal(uploaded.logoHeaderWidth, 180)
assert.equal(uploaded.logoHeroWidth, 420)
assert.equal(uploaded.logoHeroChoice, 'none')
assert.equal(uploaded.primaryColor, '#05040b', 'an invalid stored color falls back to the built-in button color')
assert.equal(uploaded.secondaryColor, '#ffffff', 'secondary = the header color')
assert.equal(uploaded.appearance?.footerBackground, '#05040b', 'no saved Footer color = the built-in near-black footer')
assert.equal(colorsOnly.secondaryColor, '#0f172a', 'dark saved header keeps its secondary color')
assert.equal(uploaded.appearance?.headerBackground, '#ffffff', 'no saved Header color = the built-in white header')

// 4. Only this project's main-hgi/ folder is ever shown. A dealer's file or another host falls back to the built-in logo.
assert.equal(mainHgiLogoUrl(file('logo.png'), SUPABASE), file('logo.png'))
assert.equal(mainHgiLogoUrl(`${SUPABASE}/storage/v1/object/public/dealer-logos/11111111-1111-4111-8111-111111111111/logo.png`, SUPABASE), null)
assert.equal(mainHgiLogoUrl('https://evil.example.com/storage/v1/object/public/dealer-logos/main-hgi/logo.png', SUPABASE), null)
assert.equal(mainHgiLogoUrl(`${file('logo.png')}#x`, SUPABASE), null)
assert.equal(mainHgiLogoUrl('javascript:alert(1)', SUPABASE), null)
assert.equal(mainHgiBrandFromRow({ ...empty, logo_url: 'https://evil.example.com/x.png', primary_color: '#111111' }, SUPABASE)?.logoUrl, '/assets/branding/hgi-logo-black.webp')

// 5. Resolver + API: reads home_guard_settings only, never dealers; never throws.
process.env.SUPABASE_URL = SUPABASE
process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-service-role'
const realFetch = globalThis.fetch
const requests: string[] = []
let reply: () => Promise<Response> = async () => Response.json([{ ...empty, primary_color: '#1d4ed8' }])
globalThis.fetch = (async (input: string | URL | Request) => { requests.push(String(input)); return reply() }) as typeof fetch

type Captured = { status: number; body: { available?: boolean; dealer?: { mainHgi?: boolean; primaryColor?: string | null } | null } | null; headers: Record<string, string> }
async function call(query: Record<string, string>): Promise<Captured> {
  const captured: Captured = { status: 0, body: null, headers: {} }
  const response = { status(code: number) { captured.status = code; return response }, json(body: unknown) { captured.body = body }, setHeader(name: string, value: string) { captured.headers[name] = value } }
  await handler({ method: 'GET', query }, response)
  return captured
}

const saved = await call({ main: '1' })
assert.equal(saved.status, 200)
assert.equal(saved.body?.dealer?.mainHgi, true)
assert.equal(saved.body?.dealer?.primaryColor, '#1d4ed8')
assert.match(saved.headers['Cache-Control'], /^public, max-age=0, s-maxage=30/)
assert.equal(requests.length, 1)
const url = new URL(requests[0])
assert.equal(url.pathname, '/rest/v1/home_guard_settings')
assert.equal(url.searchParams.get('select'), `${MAIN_HGI_COLUMNS},logo_home_width,logo_inner_variant,logo_footer_variant,logo_inner_width,logo_footer_width`)
assert.ok(!requests.some(request => request.includes('/dealers')), 'the main lookup never reads dealers')

reply = async () => new Response('{"code":"42703"}', { status: 400 })
assert.deepEqual((await call({ main: '1' })).body, { available: true, dealer: null }, 'columns not added yet = built-in look')
reply = async () => { throw new Error('network down') }
assert.deepEqual((await call({ main: '1' })).body, { available: true, dealer: null }, 'lookup failure = built-in look, not an error')
reply = async () => Response.json([])
assert.equal(await resolveMainHgiBrand(), null)
reply = async () => Response.json([empty, empty])
assert.equal(await resolveMainHgiBrand(), null, 'never guesses between two rows')

// A dealer slug never reads the main branding, even with main=1.
requests.length = 0
reply = async () => Response.json([])
await call({ main: '1', slug: 'test-dealer' })
assert.ok(requests.every(request => !request.includes('home_guard_settings')), 'dealer links never read the main branding')
globalThis.fetch = realFetch

// 6. Source guards: the gate only asks on the root, the app keeps dealer semantics on dealerBrand.
const gate = await readFile('src/components/DealerContextGate.tsx', 'utf8')
assert.match(gate, /\/api\/dealer-context\?main=1/)
const app = await readFile('src/App.tsx', 'utf8')
assert.match(app, /const brandLook = dealerBrand \?\? mainBrand/)
assert.match(app, /mainBrand=\{dealerBrand \? null : mainBrand\}/)
assert.doesNotMatch(app, /linkedDealerName[^\n]*brandLook/, 'lead attribution stays dealer-only')
assert.doesNotMatch(app, /QuoteForm[^\n]*brandLook/, 'quote form stays dealer-only')

console.log('Main HGI branding (resolver, API, isolation): all checks passed')
