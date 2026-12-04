import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { chromium, type Page } from 'playwright-core'

// Root Door Builder with and without saved Main HGI branding. Synthetic data, every API call is stubbed.
const port = Number(process.env.MAIN_HGI_UI_PORT ?? 6471)
const shots = process.env.MAIN_HGI_SHOTS ?? '/tmp/hgi-main-branding'
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: 'pipe' })
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined

const base = {
  slug: 'main--hgi', companyName: 'Home Guard Industries', mainHgi: true,
  logoUrl: '/assets/branding/hgi-logo-black.webp', logoLightUrl: '/assets/branding/hgi-logo-white.png', logoBlackUrl: '/assets/branding/hgi-logo-black.webp',
  logoGeneratedLightUrl: null, logoGeneratedLightUsable: true, logoGeneratedBlackUrl: null, logoGeneratedBlackUsable: null,
  logoHeaderVariant: null, logoPagesVariant: null, logoPlacement: 'header', logoDisplay: 'single',
  logoSecondaryUrl: null, logoWebsiteUrl: null, logoSecondaryWebsiteUrl: null,
  logoHeaderWidth: null, logoHeroWidth: null, logoSecondaryHeaderWidth: null, logoSecondaryHeroWidth: null,
  logoHeaderChoice: null, logoHeroChoice: null,
  primaryColor: '#1d4ed8', secondaryColor: '#0f172a', websiteUrl: null,
  headingFontFamily: null, headingFontWeight: null, headingFontSize: null, bodyFontFamily: null, bodyFontWeight: null, bodyFontSize: null,
  customHeadingFontUrl: null, customHeadingFontName: null, customHeadingFontWeight: null, customBodyFontUrl: null, customBodyFontName: null, customBodyFontWeight: null,
  appearance: { headerBackground: '#0f172a', footerBackground: '#0f172a' },
}

async function open(width: number, height: number, dealer: unknown, delayMs = 0) {
  const page = await browser!.newPage({ viewport: { width, height } })
  const errors: string[] = []
  const mainRequests: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/api/dealer-context?main=1', async route => {
    mainRequests.push(route.request().url())
    if (delayMs) await new Promise(resolve => setTimeout(resolve, delayMs))
    await route.fulfill({ status: 200, json: { available: true, dealer } }).catch(() => undefined)
  })
  return { page, errors, mainRequests }
}

async function noOverflow(page: Page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scrolling')
}

try {
  await new Promise<void>((resolve, reject) => {
    server.stdout.on('data', chunk => { if (String(chunk).includes(`127.0.0.1:${port}`)) resolve() })
    server.once('error', reject)
    server.once('exit', code => reject(new Error(`Vite exited ${code}`)))
    setTimeout(() => reject(new Error('Vite startup timeout')), 15_000).unref()
  })
  await mkdir(shots, { recursive: true })
  browser = await chromium.launch({ channel: 'chrome', headless: true })

  for (const [width, height, label] of [[1440, 1000, '1440'], [390, 844, '390']] as const) {
    // Before: nothing saved = exactly today's root.
    const before = await open(width, height, null)
    await before.page.goto(`http://127.0.0.1:${port}/`)
    await before.page.getByRole('button', { name: 'Start Building Your Door' }).waitFor()
    assert.ok(before.mainRequests.length >= 1, 'the root asks for the main branding (twice in dev StrictMode)')
    assert.equal(await before.page.locator('.dealer-cobranded,.main-hgi-branded,.dealer-brand-mark').count(), 0)
    assert.equal(await before.page.getByRole('link', { name: 'Find a Dealer' }).count(), 1)
    assert.equal(await before.page.locator('header').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(255, 255, 255)')
    const beforeTitle = await before.page.title()
    await before.page.screenshot({ path: `${shots}/doorbuilder-root-before-${label}.png`, fullPage: true })
    assert.deepEqual(before.errors, [])
    await before.page.close()

    // After: saved Main HGI branding (navy header/footer, blue buttons, accent follows the button).
    const after = await open(width, height, base)
    await after.page.goto(`http://127.0.0.1:${port}/`)
    await after.page.getByRole('button', { name: 'Start Building Your Door' }).waitFor()
    assert.equal(await after.page.locator('.dealer-cobranded.main-hgi-branded').count(), 1)
    assert.equal(await after.page.locator('header').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(15, 23, 42)')
    assert.match(await after.page.locator('header .dealer-brand-mark img').first().getAttribute('src') ?? '', /hgi-logo-white\.png$/, 'white logo on the dark header')
    assert.equal(await after.page.locator('.start-building').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(29, 78, 216)')
    assert.equal(await after.page.locator('.site-footer').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(15, 23, 42)')
    assert.match(await after.page.locator('.site-footer .hgi-attribution--main img').getAttribute('src') ?? '', /hgi-logo-white\.png$/)
    assert.equal(await after.page.getByText(/provided by/i).count(), 0, 'the main site is not "provided by" itself')
    assert.equal(await after.page.getByRole('link', { name: 'Visit Our Website' }).count(), 0)
    assert.equal(await after.page.getByRole('link', { name: 'Email Home Guard Industries' }).count(), 1)
    assert.equal(await after.page.getByRole('link', { name: 'View Home Guard Industries on Google Maps' }).count(), 1)
    assert.equal(await after.page.title(), beforeTitle, 'page title and SEO stay the main site')
    const cta = after.page.getByRole('link', { name: 'Find a Dealer' })
    if (width >= 1024) {
      assert.equal(await cta.count(), 1)
      assert.equal(await cta.evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(29, 78, 216)', 'CTA follows the accent (= button color)')
    }
    await noOverflow(after.page)
    await after.page.screenshot({ path: `${shots}/doorbuilder-root-after-${label}.png`, fullPage: true })
    assert.deepEqual(after.errors, [])
    await after.page.close()
  }

  // Hero placement and a custom accent.
  const hero = await open(1440, 1000, { ...base, logoPlacement: 'hero', appearance: { ...base.appearance, accentColor: '#f59e0b' } })
  await hero.page.goto(`http://127.0.0.1:${port}/`)
  await hero.page.getByRole('button', { name: 'Start Building Your Door' }).waitFor()
  assert.equal(await hero.page.locator('.dealer-hero-logo .dealer-brand-mark').count(), 1)
  assert.equal(await hero.page.locator('header .dealer-brand-mark').count(), 0)
  // The custom accent (amber), made readable by the same contrast rule dealers get; no longer the button blue.
  const [ctaColor, accentVar] = await hero.page.getByRole('link', { name: 'Find a Dealer' }).evaluate(element => {
    const probe = document.createElement('i'); probe.style.background = 'var(--dealer-accent)'; document.querySelector('.app')!.append(probe)
    const accent = getComputedStyle(probe).backgroundColor; probe.remove()
    return [getComputedStyle(element).backgroundColor, accent]
  })
  assert.equal(ctaColor, accentVar)
  assert.notEqual(ctaColor, 'rgb(29, 78, 216)')
  await hero.page.screenshot({ path: `${shots}/doorbuilder-root-after-hero-1440.png` })
  await hero.page.close()

  // A slow lookup never blocks the root: the built-in look shows.
  const slow = await open(1440, 1000, base, 8000)
  const started = Date.now()
  await slow.page.goto(`http://127.0.0.1:${port}/`)
  await slow.page.getByRole('button', { name: 'Start Building Your Door' }).waitFor({ timeout: 6000 })
  assert.ok(Date.now() - started < 6000)
  assert.equal(await slow.page.locator('.main-hgi-branded').count(), 0)
  await slow.page.close()

  // Dealer links never ask for the main branding and never get it.
  const dealer = await open(1440, 1000, base)
  await dealer.page.route('**/api/dealer-context?slug=test-dealer-main-isolation', route => route.fulfill({ status: 200, json: { available: true, dealer: { ...base, mainHgi: undefined, slug: 'test-dealer-main-isolation', companyName: 'TEST Dealer Main Isolation', logoUrl: null, logoLightUrl: null, logoBlackUrl: null, primaryColor: '#2456a6', secondaryColor: '#f0b429', websiteUrl: 'https://dealer.example.com/', appearance: null } } }))
  await dealer.page.goto(`http://127.0.0.1:${port}/test-dealer-main-isolation`)
  await dealer.page.getByRole('button', { name: 'Start Building Your Door' }).waitFor()
  assert.equal(dealer.mainRequests.length, 0)
  assert.equal(await dealer.page.locator('.main-hgi-branded').count(), 0)
  assert.equal(await dealer.page.locator('header').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(240, 180, 41)')
  assert.equal(await dealer.page.getByRole('link', { name: 'Visit Our Website' }).count(), 1)
  assert.match(await dealer.page.locator('.site-footer .hgi-attribution>span').innerText(), /provided by/i)
  await dealer.page.close()

  console.log(`Main HGI branding UI: all checks passed (screenshots in ${shots})`)
} finally {
  await browser?.close()
  server.kill()
}
