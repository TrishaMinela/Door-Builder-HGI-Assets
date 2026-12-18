// Renders the Door Builder with synthetic dealers and measures logos with and without saved widths
// at desktop, tablet and mobile. Synthetic data only; /api/dealer-context is answered in the browser.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { chromium, type Page } from 'playwright-core'
import { logoWidthScale } from '../src/utils/logoWidth'

const port = 5197
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: 'pipe' })
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
const shotDir = process.env.LOGO_WIDTH_SHOTS || '/tmp/hgi-logo-widths'

function shape(width: number, height: number, label: string) {
  const badge = Math.min(width, height) * 0.84
  const text = width > height * 1.4
    ? `<text x="${Math.min(width, height) * 0.95}" y="${height * 0.62}" fill="#12233d" font-size="${height * 0.34}" font-family="Arial" font-weight="700" textLength="${width - Math.min(width, height) * 0.95 - width * 0.03}" lengthAdjust="spacingAndGlyphs">${label}</text>`
    : ''
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="none"/><rect x="${width * 0.02}" y="${height * 0.08}" width="${badge}" height="${height * 0.84}" rx="${height * 0.12}" fill="#1D4E89"/><text x="${width * 0.02 + badge / 2}" y="${height * 0.62}" text-anchor="middle" fill="#fff" font-size="${height * 0.36}" font-family="Arial" font-weight="700">PS</text>${text}</svg>`)}`
}

const shapes = {
  pswLike: { url: shape(1500, 470, 'Prairie Sample'), ratio: 1500 / 470 },
  wide: { url: shape(1600, 400, 'Prairie Sample'), ratio: 4 },
  square: { url: shape(800, 800, ''), ratio: 1 },
  tall: { url: shape(400, 900, ''), ratio: 400 / 900 },
  small: { url: shape(120, 40, 'PS'), ratio: 3 },
  partner: { url: shape(900, 300, 'Partner Co'), ratio: 3 },
}

const base = {
  slug: 'synthetic-logo-widths',
  companyName: 'Prairie Sample Windows (TEST ONLY)',
  logoUrl: shapes.pswLike.url,
  logoLightUrl: null, logoGeneratedLightUrl: null, logoGeneratedLightUsable: null,
  logoBlackUrl: null, logoGeneratedBlackUrl: null, logoGeneratedBlackUsable: null,
  logoHeaderVariant: null, logoPagesVariant: null,
  logoPlacement: 'hero' as 'hero' | 'header',
  logoDisplay: 'single' as 'single' | 'dual',
  logoSecondaryUrl: null as string | null,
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

type Box = { width: number; height: number; attr: string | null; maxHeight: number; drawnRatio: number }
async function measure(page: Page, selector: string): Promise<Box> {
  return page.locator(selector).first().evaluate((element) => {
    const image = element as HTMLImageElement
    const rect = image.getBoundingClientRect()
    const style = getComputedStyle(image)
    // Drawn artwork size inside the box: object-fit contain never stretches.
    const scale = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight)
    return {
      width: rect.width,
      height: rect.height,
      attr: image.getAttribute('data-logo-width'),
      maxHeight: parseFloat(style.maxHeight) || Number.POSITIVE_INFINITY,
      drawnRatio: (image.naturalWidth * scale) / (image.naturalHeight * scale),
    }
  })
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

  for (const [viewport, height, name] of [[1440, 1000, 'desktop'], [768, 1024, 'tablet'], [390, 844, 'mobile']] as const) {
    const page = await browser.newPage({ viewport: { width: viewport, height } })

    // 1. PSW-like hero: unset width keeps today's size exactly (no attribute, same box as a brand without the fields).
    await open(page, base)
    const legacy = await measure(page, hero)
    await page.screenshot({ path: `${shotDir}/psw-like-hero-before-${viewport}.png` })
    await open(page, { ...base, logoHeaderWidth: null, logoHeroWidth: null, logoSecondaryHeaderWidth: null, logoSecondaryHeroWidth: null })
    const unset = await measure(page, hero)
    assert.equal(unset.attr, null)
    assert.deepEqual(unset, legacy, `${name}: null widths render exactly like before`)
    report.push(`${name} hero automatic ${legacy.width.toFixed(1)}x${legacy.height.toFixed(1)}`)

    // 2. Reduced hero width; header width set too and stays independent.
    await open(page, { ...base, logoHeroWidth: 300, logoHeaderWidth: 200 })
    const reduced = await measure(page, hero)
    const heroRoom = await page.locator('.dealer-hero-logo').evaluate((element) => element.getBoundingClientRect().width)
    near(reduced.width, Math.min(300 * logoWidthScale('hero', false, viewport), heroRoom), `${name} hero 300`, 2)
    near(reduced.width / reduced.height, shapes.pswLike.ratio, `${name} hero ratio`, 0.03)
    assert.ok(reduced.height <= reduced.maxHeight + 0.5)
    await noOverflow(page, `${name} reduced hero`)
    await page.screenshot({ path: `${shotDir}/psw-like-hero-after-300-${viewport}.png` })
    report.push(`${name} hero saved 300 -> ${reduced.width.toFixed(1)}x${reduced.height.toFixed(1)}`)

    // The header on other pages uses the header width; the hero width does not leak into it.
    await open(page, { ...base, logoHeroWidth: 300, logoHeaderWidth: 200 }, 'builder')
    const pageHeader = await measure(page, header)
    const headerRoom = await page.locator('header .dealer-header-brand').evaluate((element) => element.getBoundingClientRect().width)
    near(pageHeader.width, Math.min(200 * logoWidthScale('header', false, viewport), headerRoom), `${name} page header 200`, 2)
    await open(page, { ...base, logoHeroWidth: 520, logoHeaderWidth: 200 }, 'builder')
    near((await measure(page, header)).width, pageHeader.width, `${name} header unchanged when hero width changes`, 2)
    await noOverflow(page, `${name} builder header`)

    // 3. Header spot: shapes, every width inside the Studio range, never taller than the header.
    for (const [shapeName, file, width] of [['wide', shapes.wide, 240], ['square', shapes.square, 60], ['tall', shapes.tall, 32], ['small', shapes.small, 200]] as const) {
      await open(page, { ...base, logoUrl: file.url, logoPlacement: 'header', logoHeaderWidth: width })
      const box = await measure(page, header)
      assert.equal(box.attr, String(width))
      if (Number.isFinite(box.maxHeight)) assert.ok(box.height <= box.maxHeight + 0.5, `${name} ${shapeName} height ${box.height} within ${box.maxHeight}`)
      // A file narrower than the saved width is not enlarged.
      if (shapeName === 'small') assert.ok(box.width <= 121, `${name} small logo stayed at the file width (${box.width})`)
      near(box.drawnRatio, file.ratio, `${name} ${shapeName} artwork ratio`, 0.02)
      await noOverflow(page, `${name} ${shapeName} header`)
      report.push(`${name} header ${shapeName} saved ${width} -> ${box.width.toFixed(1)}x${box.height.toFixed(1)}`)
    }

    // 4. Two logos: each keeps its own width per location.
    await open(page, { ...base, logoDisplay: 'dual', logoSecondaryUrl: shapes.partner.url, logoPlacement: 'hero', logoHeroWidth: 260, logoSecondaryHeroWidth: 180 })
    const pair = page.locator('.dealer-hero-logo .dealer-brand-mark--pair img')
    assert.equal(await pair.count(), 2)
    const [first, second] = await Promise.all([0, 1].map((index) => pair.nth(index).evaluate((element) => element.getBoundingClientRect().width)))
    const pairScale = logoWidthScale('hero', true, viewport)
    const pairBox = await page.locator('.dealer-hero-logo .dealer-brand-mark--pair').evaluate((element) => ({ width: element.getBoundingClientRect().width, room: element.parentElement!.getBoundingClientRect().width }))
    if (260 * pairScale + 180 * pairScale + 30 <= pairBox.room) {
      // Room for both: each shows exactly its own saved width.
      near(first, 260 * pairScale, `${name} pair logo 1`)
      near(second, 180 * pairScale, `${name} pair logo 2`)
    } else {
      // Not enough room: both shrink together and keep their proportion.
      near(first / second, 260 / 180, `${name} pair proportion`, 0.05)
    }
    assert.ok(pairBox.width <= pairBox.room + 0.5, `${name} pair fits its location`)
    await noOverflow(page, `${name} pair hero`)
    await page.screenshot({ path: `${shotDir}/pair-hero-${viewport}.png` })
    await open(page, { ...base, logoDisplay: 'dual', logoSecondaryUrl: shapes.partner.url, logoPlacement: 'header', logoHeaderWidth: 320, logoSecondaryHeaderWidth: 320 })
    const headerPair = await page.locator('header .dealer-brand-mark--pair').evaluate((element) => ({ width: element.getBoundingClientRect().width, room: element.parentElement!.getBoundingClientRect().width, heights: [...element.querySelectorAll('img')].map((image) => [image.getBoundingClientRect().height, parseFloat(getComputedStyle(image).maxHeight)]) }))
    assert.ok(headerPair.width <= headerPair.room + 0.5, `${name} header pair at maximum fits`)
    for (const [drawn, limit] of headerPair.heights) if (Number.isFinite(limit)) assert.ok(drawn <= limit + 0.5, `${name} header pair height ${drawn} within ${limit}`)
    await noOverflow(page, `${name} header pair at maximum`)
    report.push(`${name} pair hero 260/180 -> ${first.toFixed(1)}/${second.toFixed(1)}`)

    // A wide saved logo keeps that width when the column can hold it, grows the header
    // past the old 72px cap, and stays clear of the header actions and the step title.
    await open(page, { ...base, logoPlacement: 'header', logoHomeWidth: 480, logoHeaderWidth: 200, logoInnerWidth: 420, logoFooterVariant: 'original', logoFooterWidth: 300 })
    const wideHome = await measure(page, header)
    const homeRoom = await page.locator('header .dealer-header-brand').evaluate((element) => element.getBoundingClientRect().width)
    const expectedHome = Math.min(480, homeRoom)
    near(wideHome.width, expectedHome, `${name} homepage header uses the saved width`, 2)
    assert.ok(wideHome.height > 72, `${name} homepage header grew past 72px (${wideHome.height.toFixed(1)})`)
    await noOverflow(page, `${name} wide homepage header`)
    assert.equal(await page.locator('footer .dealer-brand-mark, footer .dealer-logo-frame').count(), 0, `${name} homepage footer has no dealer logo`)
    assert.equal(await page.locator('footer .hgi-attribution').count(), 1, `${name} homepage keeps Home Guard attribution`)
    await page.screenshot({ path: `${shotDir}/wide-header-home-${viewport}.png` })
    await open(page, { ...base, logoPlacement: 'header', logoHomeWidth: 480, logoHeaderWidth: 200, logoInnerWidth: 420, logoFooterVariant: 'original', logoFooterWidth: 300 }, 'builder')
    const wideInner = await measure(page, header)
    const innerRoom = await page.locator('header .dealer-header-brand').evaluate((element) => element.getBoundingClientRect().width)
    near(wideInner.width, Math.min(420, innerRoom), `${name} inner header uses its own width`, 2)
    if (homeRoom >= 480 && innerRoom >= 420) assert.ok(Math.abs(wideInner.width - wideHome.width) > 20, `${name} inner width stays independent of the homepage width`)
    assert.equal(await page.locator('footer .dealer-brand-mark, footer .dealer-logo-frame').count(), 0, `${name} builder footer ignores the saved footer logo`)
    assert.match(await page.locator('footer .hgi-attribution').innerText(), /provided by/i)
    const separated = await page.evaluate(() => {
      const logo = document.querySelector('header .dealer-brand-mark img')!.getBoundingClientRect()
      const actions = document.querySelector('header .dealer-header-actions')!.getBoundingClientRect()
      const heading = document.querySelector('.section-heading h1, .step-heading')?.getBoundingClientRect()
      const headerBox = document.querySelector('header')!.getBoundingClientRect()
      return {
        overlapsActions: logo.right > actions.left + 1 && logo.bottom > actions.top + 1 && logo.top < actions.bottom - 1,
        headingBelowHeader: !heading || heading.top >= headerBox.bottom - 1,
      }
    })
    assert.equal(separated.overlapsActions, false, `${name} inner logo overlaps header actions`)
    assert.equal(separated.headingBelowHeader, true, `${name} step title sits under the header`)
    if (viewport >= 901) {
      const scroller = await page.evaluate(() => {
        const options = document.querySelector('.builder-options-scroll')
        let node = options?.parentElement ?? null
        while (node) {
          const overflow = getComputedStyle(node).overflowY
          if (overflow === 'auto' || overflow === 'scroll') break
          node = node.parentElement
        }
        if (!node) return null
        const header = document.querySelector('header')!.getBoundingClientRect()
        return { overflow: getComputedStyle(node).overflowY, client: node.clientHeight, scroll: node.scrollHeight, top: node.getBoundingClientRect().top, headerBottom: header.bottom }
      })
      assert.ok(scroller, `${name} option list has a scrolling container`)
      assert.equal(scroller!.overflow === 'auto' || scroller!.overflow === 'scroll', true)
      assert.ok(scroller!.top >= scroller!.headerBottom - 1, `${name} option list starts below the header`)
      assert.ok(scroller!.client > 80, `${name} option list keeps a viewport box`)
    }
    await noOverflow(page, `${name} wide builder header`)
    await page.screenshot({ path: `${shotDir}/wide-header-builder-${viewport}.png` })
    report.push(`${name} wide home ${wideHome.width.toFixed(0)}x${wideHome.height.toFixed(0)} inner ${wideInner.width.toFixed(0)} footer dealer logo hidden`)

    await page.close()
  }
  console.log(report.join('\n'))
  console.log('Verified saved logo widths on desktop, tablet and mobile: unset widths unchanged, saved widths keep their px size, header and hero stay independent, aspect ratio kept, no overflow.')
} finally {
  await browser?.close()
  server.kill()
}
