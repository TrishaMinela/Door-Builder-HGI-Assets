// TAG Exteriors: the inner header shares the builder's side edges, and a saved
// footer logo is not drawn. Synthetic only in the footer fields added below;
// the rest is the live tag-exteriors brand. /api/dealer-context is answered here.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { chromium, type Page } from 'playwright-core'

const port = 5198
const shots = process.env.HEADER_ALIGNMENT_SHOTS || '/opt/cursor/artifacts/header-alignment'
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: 'pipe' })
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined

const tag = {
  slug: 'tag-exteriors',
  companyName: 'TAG Exteriors',
  logoUrl: 'https://udbcnpjtwhmjzpjjhoph.supabase.co/storage/v1/object/public/dealer-logos/63a30db7-9ac6-4d73-87bb-ed2e1906467b/logo.jpg?v=1797519939815',
  logoLightUrl: null,
  logoGeneratedLightUrl: 'https://udbcnpjtwhmjzpjjhoph.supabase.co/storage/v1/object/public/dealer-logos/63a30db7-9ac6-4d73-87bb-ed2e1906467b/logo-generated-light.png?v=1797519946384',
  logoGeneratedLightUsable: true,
  logoBlackUrl: null,
  logoGeneratedBlackUrl: null,
  logoGeneratedBlackUsable: null,
  logoHeaderVariant: 'original',
  logoPagesVariant: null,
  logoInnerVariant: 'white',
  logoPlacement: 'hero',
  logoDisplay: 'single',
  logoSecondaryUrl: null,
  logoWebsiteUrl: null,
  logoSecondaryWebsiteUrl: null,
  primaryColor: '#e26d34',
  secondaryColor: null,
  websiteUrl: 'https://tagexteriors.com/',
  phone: '(317) 757-5005',
  zip: '46227',
  headingFontFamily: null, headingFontWeight: null, headingFontSize: null,
  bodyFontFamily: null, bodyFontWeight: null, bodyFontSize: null,
  customHeadingFontUrl: null, customHeadingFontName: null, customHeadingFontWeight: null,
  customBodyFontUrl: null, customBodyFontName: null, customBodyFontWeight: null,
  appearance: { headerBackground: '#2d469a', footerBackground: '#2d469a' },
  logoHeaderWidth: null,
  logoHeroWidth: null,
  logoHomeWidth: null,
  logoInnerWidth: 180,
  logoSecondaryHeaderWidth: null,
  logoSecondaryHeroWidth: null,
  logoSecondaryHomeWidth: null,
  logoSecondaryInnerWidth: null,
  logoHeaderChoice: null,
  logoHeroChoice: null,
  // Saved footer logo settings must not appear. The record itself is unchanged.
  logoFooterVariant: 'original',
  logoFooterWidth: 300,
  logoSecondaryFooterVariant: 'white',
  logoSecondaryFooterWidth: 160,
}

function near(actual: number, expected: number, label: string) {
  assert.ok(Math.abs(actual - expected) <= 2, `${label}: ${actual.toFixed(2)} vs ${expected.toFixed(2)}`)
}

async function ready(page: Page) {
  await page.waitForFunction(() => [...document.images].filter((image) => image.getBoundingClientRect().width > 0).every((image) => image.complete && image.naturalWidth > 0))
}

async function open(page: Page, path: string) {
  await page.goto(`http://127.0.0.1:${port}${path}`)
  if (path.startsWith('/embed/')) await page.locator('.builder-toolbar').waitFor()
  else await page.getByRole('button', { name: 'Start Building Your Door' }).waitFor()
  await ready(page)
}

async function footerIntact(page: Page, label: string) {
  assert.equal(await page.locator('footer .dealer-brand-mark, footer .dealer-logo-frame, .embed-credit .dealer-brand-mark').count(), 0, `${label} renders a dealer footer logo`)
  const footer = page.locator('.shared-site-footer')
  if (await footer.count()) {
    const shown = await footer.evaluate((element) => getComputedStyle(element).display !== 'none')
    if (shown) {
      assert.match(await footer.locator('.hgi-attribution').innerText(), /Door Builder & Visualizer\s+provided by/i)
      assert.match(await footer.locator('.hgi-attribution img').getAttribute('src') ?? '', /hgi-logo/)
      assert.equal(await footer.locator('a[href="tel:3177575005"]').count(), 1)
      assert.equal(await footer.locator('a[href="https://tagexteriors.com/"]').count(), 1)
      assert.equal(await footer.evaluate((element) => getComputedStyle(element).backgroundColor), 'rgb(45, 70, 154)', `${label} footer color`)
      assert.equal(await footer.getByRole('button', { name: 'Feedback', exact: true }).count(), 1)
    }
  }
}

try {
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Vite startup timeout')), 20_000)
    const hear = (chunk: Buffer) => { if (String(chunk).includes(`127.0.0.1:${port}`)) { clearTimeout(timer); resolve() } }
    server.stdout.on('data', hear)
    server.stderr.on('data', hear)
    server.once('error', reject)
    server.once('exit', (code) => reject(new Error(`Vite exited ${code}`)))
  })
  await mkdir(shots, { recursive: true })
  browser = await chromium.launch({ channel: 'chrome', headless: true })

  for (const [viewport, height, name] of [[1440, 1000, 'desktop'], [768, 1024, 'tablet'], [390, 844, 'mobile']] as const) {
    const page = await browser.newPage({ viewport: { width: viewport, height } })
    await page.route('**/api/dealer-context**', (route) => route.fulfill({ status: 200, json: { available: true, dealer: tag } }))
    await page.route('**/api/dealer-session**', (route) => route.fulfill({ status: 401, json: { authenticated: false } }))

    await open(page, '/tag-exteriors')
    assert.equal(await page.locator('.dealer-hero-logo .dealer-brand-mark').count(), 1, `${name} hero keeps the dealer logo`)
    await footerIntact(page, `${name} home`)
    await page.screenshot({ path: `${shots}/tag-home-${viewport}.png` })

    await page.getByRole('button', { name: 'Start Building Your Door' }).click()
    await page.locator('.builder-toolbar .stepper button', { hasText: 'Door' }).waitFor()
    if (viewport >= 901) await page.locator('.builder-toolbar .preview-view-toggle').waitFor()
    await ready(page)
    const edges = await page.evaluate(() => {
      const logo = document.querySelector('header .dealer-brand-mark img')?.getBoundingClientRect()
      const door = document.querySelector('.builder-toolbar .stepper button')?.getBoundingClientRect()
      const actions = document.querySelector('header .dealer-header-actions')?.getBoundingClientRect()
      const toggle = document.querySelector('.builder-toolbar .preview-view-toggle')?.getBoundingClientRect()
      const header = document.querySelector('header')!
      return {
        logo: logo ? { left: logo.left, right: logo.right, mid: (logo.top + logo.bottom) / 2 } : null,
        door: door ? { left: door.left, right: door.right, mid: (door.top + door.bottom) / 2 } : null,
        actions: actions ? { left: actions.left, right: actions.right, mid: (actions.top + actions.bottom) / 2 } : null,
        toggle: toggle ? { left: toggle.left, right: toggle.right, mid: (toggle.top + toggle.bottom) / 2 } : null,
        headerDisplay: getComputedStyle(header).display,
        scroll: document.documentElement.scrollWidth,
        viewport: window.innerWidth,
      }
    })
    assert.equal(edges.headerDisplay, 'grid', `${name} header is shown`)
    assert.ok(edges.logo && edges.door && edges.actions, `${name} header and Door step are measurable`)
    assert.ok(edges.scroll <= edges.viewport + 1, `${name} page overflows`)
    console.log(`${name} edges`, JSON.stringify(edges))
    near(edges.logo!.left, edges.door!.left, `${name} logo left and Door step left`)
    near(edges.logo!.mid, edges.actions!.mid, `${name} logo and header buttons vertical center`)
    if (viewport >= 901) {
      assert.ok(edges.toggle, `${name} view controls are measurable`)
      near(edges.actions!.right, edges.toggle!.right, `${name} header buttons and view controls`)
    }
    await footerIntact(page, `${name} builder`)
    await page.screenshot({ path: `${shots}/tag-builder-${viewport}.png` })
    await page.locator('.shared-site-footer').scrollIntoViewIfNeeded()
    await page.locator('.shared-site-footer').screenshot({ path: `${shots}/tag-footer-${viewport}.png` })

    await open(page, '/embed/tag-exteriors')
    const embed = await page.evaluate(() => ({
      embed: document.documentElement.hasAttribute('data-hgi-embed'),
      header: getComputedStyle(document.querySelector('header')!).display,
      footer: getComputedStyle(document.querySelector('.shared-site-footer')!).display,
      dealerLogos: document.querySelectorAll('footer .dealer-brand-mark, .embed-credit img').length,
    }))
    assert.equal(embed.embed, true)
    assert.equal(embed.header, 'none', `${name} embed header hidden`)
    assert.equal(embed.footer, 'none', `${name} embed site footer hidden`)
    assert.equal(embed.dealerLogos, 0, `${name} embed shows a dealer footer logo`)
    assert.match(await page.locator('.embed-credit').innerText(), /Home Guard Industries/)
    const heights: number[] = []
    for (let sample = 0; sample < 6; sample += 1) {
      heights.push(await page.evaluate(() => Math.round(document.getElementById('root')!.getBoundingClientRect().height)))
      await page.waitForTimeout(200)
    }
    const drift = Math.max(...heights) - Math.min(...heights)
    assert.ok(drift <= 2, `${name} embed height drifted ${drift}px (${heights.join(',')})`)
    await page.screenshot({ path: `${shots}/tag-embed-${viewport}.png` })
    await page.close()
  }
  console.log('TAG inner header aligns with the builder, and no dealer logo is in the footer.')
} finally {
  await browser?.close()
  server.kill()
}
