// Renders the Door Builder with synthetic dealers and checks which logo each location shows, with the
// Header/Hero logo picker saved or not, at desktop, tablet and mobile. Synthetic data only;
// /api/dealer-context is answered in the browser. Screenshots go to LOGO_LOCATION_SHOTS.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { chromium, type Page } from 'playwright-core'
import { logoWidthScale } from '../src/utils/logoWidth'

const port = 5196
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: 'pipe' })
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
const shotDir = process.env.LOGO_LOCATION_SHOTS || '/tmp/hgi-logo-locations'

function art(width: number, height: number, badge: string, ink: string, label: string) {
  const size = Math.min(width, height) * 0.84
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect x="${width * 0.02}" y="${height * 0.08}" width="${size}" height="${height * 0.84}" rx="${height * 0.12}" fill="${badge}"/><text x="${Math.min(width, height) * 0.95}" y="${height * 0.62}" fill="${ink}" font-size="${height * 0.34}" font-family="Arial" font-weight="700" textLength="${width - Math.min(width, height) * 0.95 - width * 0.03}" lengthAdjust="spacingAndGlyphs">${label}</text></svg>`)}`
}

const files = {
  one: art(1500, 470, '#1D4E89', '#12233d', 'Prairie Sample'),
  oneWhite: art(1500, 470, '#ffffff', '#ffffff', 'Prairie Sample'),
  oneBlack: art(1500, 470, '#000000', '#000000', 'Prairie Sample'),
  two: art(900, 300, '#C2410C', '#7c2d12', 'Partner Co'),
  twoWhite: art(900, 300, '#ffffff', '#ffffff', 'Partner Co'),
}

const base = {
  slug: 'synthetic-logo-locations',
  companyName: 'Prairie Sample Windows (TEST ONLY)',
  logoUrl: files.one,
  logoLightUrl: null, logoGeneratedLightUrl: files.oneWhite, logoGeneratedLightUsable: true,
  logoBlackUrl: files.oneBlack, logoGeneratedBlackUrl: null, logoGeneratedBlackUsable: null,
  logoHeaderVariant: null as string | null, logoPagesVariant: null as string | null,
  logoPlacement: 'hero' as 'hero' | 'header',
  logoDisplay: 'single' as 'single' | 'dual',
  logoSecondaryUrl: files.two as string | null,
  logoSecondaryLightUrl: files.twoWhite, logoSecondaryGeneratedLightUrl: null, logoSecondaryGeneratedLightUsable: null,
  logoSecondaryBlackUrl: null, logoSecondaryGeneratedBlackUrl: null, logoSecondaryGeneratedBlackUsable: null,
  logoSecondaryHeaderVariant: null as string | null, logoSecondaryPagesVariant: null as string | null,
  logoWebsiteUrl: null, logoSecondaryWebsiteUrl: null,
  primaryColor: '#1d4e89',
  secondaryColor: '#12233d',
  websiteUrl: null,
  headingFontFamily: null, headingFontWeight: null, headingFontSize: null,
  bodyFontFamily: null, bodyFontWeight: null, bodyFontSize: null,
  customHeadingFontUrl: null, customHeadingFontName: null, customHeadingFontWeight: null,
  customBodyFontUrl: null, customBodyFontName: null, customBodyFontWeight: null,
}
type Brand = typeof base & Record<string, unknown>
const name = (url: string | null) => (url ? Object.entries(files).find(([, value]) => value === url)?.[0] ?? 'other' : null)

async function open(page: Page, brand: Brand, screen: 'home' | 'builder' = 'home') {
  await page.unroute('**/api/dealer-context**').catch(() => undefined)
  await page.route('**/api/dealer-context**', (route) => route.fulfill({ status: 200, json: { available: true, dealer: brand } }))
  await page.goto(`http://127.0.0.1:${port}/${brand.slug}`)
  await page.getByRole('button', { name: 'Start Building Your Door' }).waitFor()
  if (screen === 'builder') {
    await page.getByRole('button', { name: 'Start Building Your Door' }).click()
    await page.locator('.builder-panel').waitFor()
  }
  await page.waitForFunction(() => [...document.images].every((image) => image.complete))
  await page.waitForTimeout(150)
}

type Shown = { file: string | null; width: number; height: number; attr: string | null; maxHeight: number }
async function shown(page: Page, selector: string): Promise<Shown[]> {
  const raw = await page.locator(selector).evaluateAll((images) => images.map((element) => {
    const image = element as HTMLImageElement
    const rect = image.getBoundingClientRect()
    return { src: image.getAttribute('src'), width: rect.width, height: rect.height, attr: image.getAttribute('data-logo-width'), maxHeight: parseFloat(getComputedStyle(image).maxHeight) || Number.POSITIVE_INFINITY }
  }))
  return raw.map(({ src, ...rest }) => ({ file: name(src), ...rest }))
}

async function layout(page: Page, brand: Brand) {
  await open(page, brand)
  const home = { header: await shown(page, header), hero: await shown(page, hero), inHero: await page.locator('.app.dealer-logo-in-hero').count() > 0 }
  await open(page, brand, 'builder')
  const pages = { header: await shown(page, header), homeButton: await page.locator('header .home-return').count() }
  return { home, pages }
}

async function noOverflow(page: Page, label: string) {
  const { scroll, viewport } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: window.innerWidth }))
  assert.ok(scroll <= viewport, `${label}: page is ${scroll}px wide in a ${viewport}px window`)
}

function near(actual: number, expected: number, label: string, tolerance = 1.01) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual.toFixed(2)} != ${expected.toFixed(2)}`)
}

const hero = '.dealer-hero-logo .dealer-brand-mark img'
const header = 'header .dealer-brand-mark img'
const report: string[] = []
const files_ = (list: Shown[]) => list.map((item) => item.file)

try {
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Vite startup timeout')), 20_000)
    const ready = (chunk: Buffer) => { if (String(chunk).includes(`127.0.0.1:${port}`)) { clearTimeout(timer); resolve() } }
    server.stdout.on('data', ready)
    server.stderr.on('data', ready)
    server.once('error', reject)
    server.once('exit', (code) => reject(new Error(`Vite exited ${code}`)))
  })
  await mkdir(shotDir, { recursive: true })
  browser = await chromium.launch({ channel: 'chrome', headless: true })

  for (const [viewport, height, label] of [[1440, 1000, 'desktop'], [768, 1024, 'tablet'], [390, 844, 'mobile']] as const) {
    const page = await browser.newPage({ viewport: { width: viewport, height } })

    // 1. Existing dealers: no saved choice keeps today's look; saving the equivalent choices looks the same.
    for (const [caseName, legacy, mapped] of [
      ['psw-like hero spot', { ...base, logoSecondaryUrl: null }, { headerChoice: 'primary', heroChoice: 'primary' }],
      ['header spot', { ...base, logoPlacement: 'header' as const, logoSecondaryUrl: null }, { headerChoice: 'primary', heroChoice: 'none' }],
      ['two logos in the header', { ...base, logoPlacement: 'header' as const, logoDisplay: 'dual' as const }, { headerChoice: 'both', heroChoice: 'none' }],
    ] as const) {
      const today = await layout(page, legacy)
      const resaved = await layout(page, { ...legacy, logoHeaderChoice: mapped.headerChoice, logoHeroChoice: mapped.heroChoice })
      assert.deepEqual(resaved, today, `${label} ${caseName}: saving today's choices changes nothing`)
      report.push(`${label} ${caseName}: home header ${JSON.stringify(files_(today.home.header))}, hero ${JSON.stringify(files_(today.home.hero))}, other pages ${JSON.stringify(files_(today.pages.header))}`)
    }
    await open(page, { ...base, logoSecondaryUrl: null })
    await page.screenshot({ path: `${shotDir}/psw-like-unchanged-${viewport}.png` })

    // 2. Header Logo 2 (White), Hero Logo 1 (Original), each with its own width.
    const split = { ...base, logoHeaderChoice: 'secondary', logoHeroChoice: 'primary', logoHeaderVariant: 'original', logoSecondaryPagesVariant: 'white', logoSecondaryHeaderWidth: 150, logoHeroWidth: 300 }
    const splitLayout = await layout(page, split)
    assert.deepEqual(files_(splitLayout.home.header), ['twoWhite'])
    assert.deepEqual(files_(splitLayout.home.hero), ['one'])
    assert.deepEqual(files_(splitLayout.pages.header), ['twoWhite'])
    assert.equal(splitLayout.home.header[0]?.attr, '150')
    assert.equal(splitLayout.home.hero[0]?.attr, '300')
    near(splitLayout.home.hero[0]!.width, 300 * logoWidthScale('hero', false, viewport), `${label} hero Logo 1 at 300`)
    near(splitLayout.pages.header[0]!.width, 150 * logoWidthScale('header', false, viewport), `${label} header Logo 2 at 150`)
    near(splitLayout.home.header[0]!.width, 150 * logoWidthScale('header', false, viewport), `${label} homepage header Logo 2 at 150`)
    for (const item of [...splitLayout.home.header, ...splitLayout.home.hero, ...splitLayout.pages.header]) if (Number.isFinite(item.maxHeight)) assert.ok(item.height <= item.maxHeight + 0.5)
    assert.equal(splitLayout.home.inHero, true)
    await open(page, split)
    await noOverflow(page, `${label} split home`)
    await page.screenshot({ path: `${shotDir}/header-logo2-hero-logo1-home-${viewport}.png` })
    await open(page, split, 'builder')
    await noOverflow(page, `${label} split builder`)
    await page.screenshot({ path: `${shotDir}/header-logo2-hero-logo1-builder-${viewport}.png` })
    // Header changes never change the hero.
    for (const choice of ['primary', 'both', 'none']) {
      const other = await layout(page, { ...split, logoHeaderChoice: choice })
      assert.deepEqual(other.home.hero, splitLayout.home.hero, `${label} hero unchanged when header is ${choice}`)
    }
    report.push(`${label} header Logo 2 / hero Logo 1: header ${splitLayout.home.header[0]!.width.toFixed(1)} px, hero ${splitLayout.home.hero[0]!.width.toFixed(1)} px`)

    // 3. None in both locations: no dealer logo anywhere, the page still links home, nothing overflows.
    const none = { ...base, logoHeaderChoice: 'none', logoHeroChoice: 'none' }
    const noneLayout = await layout(page, none)
    assert.deepEqual([noneLayout.home.header, noneLayout.home.hero, noneLayout.pages.header], [[], [], []])
    assert.equal(noneLayout.home.inHero, false)
    assert.equal(noneLayout.pages.homeButton, 1)
    await open(page, none)
    await noOverflow(page, `${label} none home`)
    await page.screenshot({ path: `${shotDir}/none-home-${viewport}.png` })
    await open(page, none, 'builder')
    await page.screenshot({ path: `${shotDir}/none-builder-${viewport}.png` })

    // 4. Logo 1 in the header, Logo 2 in the hero (Logo 2 follows Logo 1's hero variation: Original).
    const swapped = await layout(page, { ...base, logoHeaderChoice: 'primary', logoHeroChoice: 'secondary', logoPagesVariant: 'white' })
    assert.deepEqual([files_(swapped.home.header), files_(swapped.home.hero), files_(swapped.pages.header)], [['oneWhite'], ['two'], ['oneWhite']])
    assert.ok(swapped.home.header[0]!.width > 0 && swapped.home.hero[0]!.width > 0, `${label} both homepage logos are visible`)

    await page.close()
  }
  console.log(report.join('\n'))
  console.log('Verified logo locations on desktop, tablet and mobile: existing dealers unchanged, Header and Hero independent, Logo 2 alone, None, widths per logo, no overflow.')
} finally {
  await browser?.close()
  server.kill()
}
