import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { chromium, type Page } from 'playwright-core'

const port = 5196
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: 'pipe' })
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
const shotDir = process.env.LOGO_LINK_SHOTS || '/tmp/hgi-logo-links'

const brand = {
  slug: 'northstar-doors',
  companyName: 'Northstar Doors',
  logoUrl: `http://127.0.0.1:${port}/assets/branding/hgi-logo-black.webp`,
  logoLightUrl: `http://127.0.0.1:${port}/assets/branding/hgi-logo-white.png`,
  logoGeneratedLightUrl: null,
  logoGeneratedLightUsable: true,
  logoBlackUrl: `http://127.0.0.1:${port}/assets/branding/hgi-logo-black.webp`,
  logoGeneratedBlackUrl: null,
  logoGeneratedBlackUsable: true,
  logoHeaderVariant: 'original' as const,
  logoPagesVariant: 'black' as const,
  logoPlacement: 'header' as const,
  logoDisplay: 'dual' as const,
  logoSecondaryUrl: `http://127.0.0.1:${port}/assets/branding/pro-match-logo.webp`,
  logoSecondaryLightUrl: `http://127.0.0.1:${port}/assets/branding/hgi-logo-white.png`,
  logoSecondaryGeneratedLightUrl: null,
  logoSecondaryGeneratedLightUsable: true,
  logoSecondaryBlackUrl: `http://127.0.0.1:${port}/assets/branding/timberstain-logo.webp`,
  logoSecondaryGeneratedBlackUrl: null,
  logoSecondaryGeneratedBlackUsable: true,
  logoSecondaryHeaderVariant: 'white' as const,
  logoSecondaryPagesVariant: 'black' as const,
  logoWebsiteUrl: 'https://northstar.example/brand',
  logoSecondaryWebsiteUrl: 'https://partner.example/doors',
  primaryColor: '#2456a6',
  secondaryColor: '#123044',
  websiteUrl: 'https://northstar.example/company',
  headingFontFamily: null, headingFontWeight: null, headingFontSize: null,
  bodyFontFamily: null, bodyFontWeight: null, bodyFontSize: null,
  customHeadingFontUrl: null, customHeadingFontName: null, customHeadingFontWeight: null,
  customBodyFontUrl: null, customBodyFontName: null, customBodyFontWeight: null,
}

function routeBrand(page: Page, dealer = brand) {
  return page.route('**/api/dealer-context**', route => route.fulfill({
    status: 200,
    json: { available: true, dealer },
  }))
}

// Header logos always go to the visualizer home in the same tab, even when logo website addresses are saved.
async function expectLogoGoesHome(page: Page, scope: string) {
  const home = page.locator(scope + ' a.dealer-brand-home')
  assert.equal(await home.count(), 1)
  assert.equal(await home.getAttribute('href'), '/northstar-doors')
  assert.equal(await home.getAttribute('target'), null)
  assert.equal(await home.getAttribute('aria-label'), 'Go to Northstar Doors Door Builder home')
  assert.equal(await page.locator(scope + ' a[aria-label$="(opens in new tab)"]').count(), 0)
  assert.equal(await page.locator(scope + ' a a').count(), 0)
  assert.equal(await page.locator(scope + ' a.dealer-website-link').getAttribute('href'), 'https://northstar.example/company')
  const divider = page.locator(scope + ' .dealer-logo-divider')
  assert.equal(await divider.count(), 1)
  const images = page.locator(scope + ' .dealer-brand-mark img')
  assert.equal(await images.count(), 2)
  const firstBox = await images.nth(0).boundingBox()
  const dividerBox = await divider.boundingBox()
  const secondBox = await images.nth(1).boundingBox()
  assert.ok(firstBox && dividerBox && secondBox)
  assert.ok(firstBox.x + firstBox.width <= dividerBox.x + 1)
  assert.ok(dividerBox.x + dividerBox.width <= secondBox.x + 1)
}

try {
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Vite startup timeout')), 20_000)
    server.stdout.on('data', chunk => {
      if (String(chunk).includes(`127.0.0.1:${port}`)) {
        clearTimeout(timer)
        resolve()
      }
    })
    server.stderr.on('data', chunk => {
      if (String(chunk).includes(`127.0.0.1:${port}`)) {
        clearTimeout(timer)
        resolve()
      }
    })
    server.once('error', reject)
    server.once('exit', code => reject(new Error(`Vite exited ${code}`)))
  })
  await mkdir(shotDir, { recursive: true })
  browser = await chromium.launch({ channel: 'chrome', headless: true })

  for (const [width, height, name] of [[1440, 1000, 'desktop'], [390, 844, 'mobile']] as const) {
    const page = await browser.newPage({ viewport: { width, height } })
    await routeBrand(page)
    await page.goto(`http://127.0.0.1:${port}/northstar-doors`)
    await page.getByRole('button', { name: 'Start Building Your Door' }).waitFor()
    await expectLogoGoesHome(page, 'header')
    assert.equal(await page.locator('.dealer-hero-logo a').count(), 0)
    await page.screenshot({ path: shotDir + '/door-builder-header-' + name + '-' + width + '.png' })
    await page.keyboard.press('Tab')
    const first = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))
    assert.equal(first, 'Go to Northstar Doors Door Builder home')
    await page.getByRole('button', { name: 'Start Building Your Door' }).click()
    await page.locator('.builder-panel').waitFor()
    await expectLogoGoesHome(page, 'header')
    // Saved logo website addresses still keep the Home button, exactly as before.
    assert.equal(await page.getByRole('button', { name: 'Go to Northstar Doors Door Builder home' }).count(), 1)
    // Clicking the logo mid-build is the same in-page switch as Home: no page load, same URL, and the build is kept.
    await page.evaluate(() => { (window as unknown as { logoMarker?: number }).logoMarker = 1 })
    await page.locator('header a.dealer-brand-home').click()
    await page.getByRole('button', { name: 'Start Building Your Door' }).waitFor()
    assert.equal(new URL(page.url()).pathname, '/northstar-doors')
    assert.equal(await page.evaluate(() => (window as unknown as { logoMarker?: number }).logoMarker), 1)
    await page.getByRole('button', { name: 'Start Building Your Door' }).click()
    await page.locator('.builder-panel').waitFor()
    await page.close()
  }

  const heroPage = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  await routeBrand(heroPage, { ...brand, logoPlacement: 'hero', logoDisplay: 'single', logoWebsiteUrl: null, logoSecondaryWebsiteUrl: 'https://partner.example/doors' })
  await heroPage.goto(`http://127.0.0.1:${port}/northstar-doors`)
  await heroPage.getByRole('button', { name: 'Start Building Your Door' }).waitFor()
  assert.equal(await heroPage.locator('.dealer-hero-logo').count(), 1)
  assert.equal(await heroPage.locator('.dealer-hero-logo a').count(), 0)
  assert.equal(await heroPage.locator('header .dealer-brand-mark').count(), 0)
  await heroPage.screenshot({ path: `${shotDir}/door-builder-hero-not-linked-1440.png` })
  await heroPage.close()

  const fallbackPage = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await routeBrand(fallbackPage, {
    ...brand,
    logoDisplay: 'single',
    logoWebsiteUrl: null,
    logoSecondaryWebsiteUrl: null,
    logoHeaderVariant: 'white',
    logoPagesVariant: 'black',
  })
  await fallbackPage.goto('http://127.0.0.1:' + port + '/northstar-doors')
  await fallbackPage.getByRole('link', { name: 'Go to Northstar Doors Door Builder home' }).waitFor()
  assert.equal(await fallbackPage.getByRole('link', { name: 'Go to Northstar Doors Door Builder home' }).getAttribute('href'), '/northstar-doors')
  assert.equal(await fallbackPage.locator('header a[aria-label$="(opens in new tab)"]').count(), 0)
  assert.equal(await fallbackPage.locator('header a.dealer-website-link').getAttribute('href'), 'https://northstar.example/company')
  await fallbackPage.screenshot({ path: `${shotDir}/door-builder-logo1-fallback-1440.png` })
  await fallbackPage.close()

  const missingSecond = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await routeBrand(missingSecond, { ...brand, logoSecondaryUrl: null, logoSecondaryLightUrl: null, logoSecondaryBlackUrl: null })
  await missingSecond.goto(`http://127.0.0.1:${port}/northstar-doors`)
  await missingSecond.getByRole('link', { name: 'Go to Northstar Doors Door Builder home' }).waitFor()
  assert.equal(await missingSecond.locator('header .dealer-brand-mark--pair').count(), 0)
  assert.equal(await missingSecond.locator('header .dealer-logo-divider').count(), 0)
  assert.equal(await missingSecond.locator('header a[aria-label$="(opens in new tab)"]').count(), 0)
  await missingSecond.close()

  const finder = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await routeBrand(finder, { ...brand, logoPagesVariant: 'original', logoSecondaryPagesVariant: 'original' })
  await finder.goto(`http://127.0.0.1:${port}/findmydoor?dealer=northstar-doors`)
  await finder.getByRole('link', { name: 'HGI Door Finder home' }).waitFor()
  await finder.locator('header .dealer-brand-mark img').first().waitFor()
  assert.equal(await finder.locator('header .dealer-brand-mark').evaluate(element => element.closest('a')?.getAttribute('aria-label')), 'HGI Door Finder home')
  assert.equal(await finder.locator('header a[aria-label$="(opens in new tab)"]').count(), 0)
  assert.equal(await finder.getByRole('link', { name: 'HGI Door Finder home' }).getAttribute('href'), '/findmydoor?dealer=northstar-doors')
  assert.equal(await finder.getByRole('link', { name: 'Door Builder' }).getAttribute('href'), '/northstar-doors')
  const nested = await finder.locator('header a a').count()
  assert.equal(nested, 0)
  await finder.screenshot({ path: `${shotDir}/door-builder-find-my-door-1440.png` })
  await finder.close()

  console.info('Verified header logos go to the visualizer home at 1440 and 390 (same tab, build kept), Visit Our Website is unchanged, hero stays plain, and the Find My Door logo goes to its home.')
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
