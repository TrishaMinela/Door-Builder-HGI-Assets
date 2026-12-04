// Dealer-link loading, slow, invalid and error screens. Every /api response is synthetic; nothing reaches a real dealer
// lookup, database, CRM or webhook.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { chromium, type Page, type Route } from 'playwright-core'
import type { PublicDealerBrand } from '../src/types/dealerBranding'

// tsx does not read the app's JSX setting, so give the components the classic runtime's React.
;(globalThis as { React?: typeof React }).React = React
const { DealerLinkState, ERROR_TITLE, SLOW_MESSAGE } = await import('../src/components/DealerLinkState')
const { DEALER_LINK_SLOW_MS, DEALER_LINK_TIMEOUT_MS } = await import('../src/components/DealerContextGate')

const shotDir = process.env.DEALER_LINK_SHOTS ?? ''
const sizes = { desktop: [1440, 900], tablet: [820, 1180], mobile: [390, 844], 'small-phone': [320, 640] } as const

function brandFor(slug: string, extra: Partial<PublicDealerBrand> = {}): PublicDealerBrand {
  return {
    slug, companyName: 'TEST Dealer', logoUrl: null, logoLightUrl: null, logoGeneratedLightUrl: null, logoGeneratedLightUsable: null,
    logoBlackUrl: null, logoGeneratedBlackUrl: null, logoGeneratedBlackUsable: null, logoHeaderVariant: null, logoPagesVariant: null,
    logoPlacement: 'header', primaryColor: '#2456a6', secondaryColor: '#f0b429', websiteUrl: 'https://dealer.example.com/',
    headingFontFamily: null, headingFontWeight: null, headingFontSize: null, bodyFontFamily: null, bodyFontWeight: null, bodyFontSize: null,
    customHeadingFontUrl: null, customHeadingFontName: null, customHeadingFontWeight: null, customBodyFontUrl: null, customBodyFontName: null, customBodyFontWeight: null,
    ...extra,
  }
}

// ---- Branding choices (pure render, no browser) ----
{
  const neutral = renderToStaticMarkup(createElement(DealerLinkState, { view: 'loading' }))
  assert.match(neutral, /Preparing your Door Builder…/)
  assert.doesNotMatch(neutral, /<img class="dealer-link-logo"|--link-accent/, 'No brand data: neutral, no logo, no dealer color')

  const original = 'https://cdn.example.com/original.png'
  const black = 'https://cdn.example.com/black.png'
  const white = 'https://cdn.example.com/white.png'
  const shared = { logoUrl: original, logoBlackUrl: black, logoLightUrl: white, logoGeneratedLightUsable: true }
  const logoSrc = (brand: PublicDealerBrand) => /<img class="dealer-link-logo" src="([^"]+)"/.exec(renderToStaticMarkup(createElement(DealerLinkState, { view: 'loading', brand })))?.[1]
  // The explicit choice wins on a dark secondary color and on a light one; contrast never swaps it.
  for (const secondaryColor of ['#05040b', '#f5f5f5']) {
    assert.equal(logoSrc(brandFor('d', { ...shared, secondaryColor, logoPagesVariant: 'black' })), black)
    assert.equal(logoSrc(brandFor('d', { ...shared, secondaryColor, logoPagesVariant: 'white' })), white)
    assert.equal(logoSrc(brandFor('d', { ...shared, secondaryColor, logoPagesVariant: 'original' })), original)
  }
  // A missing selected file never switches to another color.
  assert.equal(logoSrc(brandFor('d', { logoUrl: original, logoPagesVariant: 'black' })), original, 'falls back to the original only, as the rest of the app does')
  const branded = renderToStaticMarkup(createElement(DealerLinkState, { view: 'loading', brand: brandFor('d', { primaryColor: '#2456a6' }) }))
  assert.match(branded, /--link-accent:#2456a6/i, 'indicator uses the dealer primary color')
  const rootLike = renderToStaticMarkup(createElement(DealerLinkState, { view: 'loading', brand: null }))
  assert.doesNotMatch(rootLike, /#ffd|#f0b429|gold/i)
  assert.match(renderToStaticMarkup(createElement(DealerLinkState, { view: 'error', onRetry: () => {} })), new RegExp(`${ERROR_TITLE}[\\s\\S]*Retry`))
  console.info('Branding: neutral without data; selected variation honored; no contrast swap; dealer accent applied.')
}

// Test the production build: dev mode runs effects twice (StrictMode), which would double every lookup.
const outDir = join(tmpdir(), 'hgi-dealer-link-states-dist')
const built = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'warn'], { stdio: 'inherit' })
assert.equal(built.status, 0, 'production build for the UI checks')
const port = 5195
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', outDir, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: 'pipe' })
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
const origin = `http://127.0.0.1:${port}`
const lookup = '**/api/dealer-context**'

function deferred() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => { release = resolve })
  return { promise, release }
}
const ok = (slug: string) => (route: Route) => route.fulfill({ status: 200, json: { available: true, dealer: brandFor(slug) } })
const cardBox = async (page: Page) => (await page.locator('.dealer-link-card').boundingBox())!

async function expectLayout(page: Page, width: number, height: number, label: string) {
  const card = await cardBox(page)
  const footer = (await page.locator('.site-footer').boundingBox())!
  assert.ok(Math.abs(card.x + card.width / 2 - width / 2) < 2, `${label}: card centered horizontally`)
  assert.ok(card.x >= 8 && card.x + card.width <= width - 8, `${label}: card inside the viewport`)
  assert.ok(Math.abs(card.y + card.height / 2 - footer.y / 2) < 3, `${label}: card centered in the main area above the footer`)
  assert.ok(footer.y + footer.height >= height - 2 && footer.y >= card.y + card.height, `${label}: footer sits below the card, at the bottom`)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${label}: no horizontal overflow`)
}

async function footerIntact(page: Page, label: string) {
  assert.equal(await page.getByRole('link', { name: 'Call Home Guard Industries at 1-800-525-1885' }).count(), 1, `${label}: phone`)
  assert.equal(await page.getByRole('link', { name: 'Email Home Guard Industries' }).count(), 1, `${label}: email`)
  assert.equal(await page.getByRole('link', { name: 'View Home Guard Industries on Google Maps' }).count(), 1, `${label}: address`)
  assert.equal(await page.getByRole('link', { name: 'Visit the Home Guard Industries website' }).count(), 1, `${label}: website`)
  assert.equal(await page.getByRole('link', { name: 'School Radius' }).count(), 1, `${label}: credit link`)
  assert.equal(await page.getByRole('button', { name: /Feedback/ }).count(), 1, `${label}: feedback`)
}

async function shot(page: Page, name: string) {
  if (!shotDir) return
  await page.waitForTimeout(150)
  await page.screenshot({ path: `${shotDir}/${name}.png`, fullPage: true, animations: 'disabled' })
}

try {
  await new Promise<void>((resolve, reject) => {
    server.stdout.on('data', (chunk) => { if (String(chunk).includes(`127.0.0.1:${port}`)) resolve() })
    server.once('error', reject)
    server.once('exit', (code) => reject(new Error(`Vite exited ${code}`)))
    setTimeout(() => reject(new Error('Vite startup timeout')), 20_000).unref()
  })
  if (shotDir) await mkdir(shotDir, { recursive: true })
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] })
  const start = (page: Page) => page.getByRole('button', { name: 'Start Building Your Door' })
  const pageErrors: string[] = []
  const newPage = async (width: number, height: number, options: { reducedMotion?: 'reduce' } = {}) => {
    const page = await browser!.newPage({ viewport: { width, height }, reducedMotion: options.reducedMotion })
    page.on('pageerror', (error) => pageErrors.push(error.message))
    return page
  }

  // 1. HGI root: no dealer lookup, no loader, HGI yellow app.
  {
    const page = await newPage(1440, 900)
    const lookups: string[] = []
    await page.route(lookup, (route) => { lookups.push(route.request().url()); return route.abort() })
    await page.goto(`${origin}/`)
    await start(page).waitFor()
    assert.equal(await page.locator('.dealer-link-state').count(), 0)
    assert.deepEqual(lookups.filter((url) => !url.endsWith('/api/dealer-context?main=1')), [], 'The root never asks for a dealer (only for the saved Main HGI branding)')
    assert.equal(await page.locator('.dealer-cobranded').count(), 0)
    assert.match(await page.locator('.site-footer-actions button.site-feedback-trigger').evaluate((element) => getComputedStyle(element).backgroundColor), /^rgb\((24[0-9]|25[0-5]), 2[01][0-9], \d{1,2}\)$/, 'Root keeps HGI yellow')
    await page.close()
  }

  // 2. Dealer links (PSW and another): neutral while loading, gone the moment the app is ready.
  for (const slug of ['psw', 'americas-best-windows-and-doors']) {
    const page = await newPage(1440, 900)
    const gate = deferred()
    await page.route(lookup, async (route) => { await gate.promise; await ok(slug)(route) })
    await page.goto(`${origin}/${slug}`)
    await page.getByRole('heading', { name: 'Preparing your Door Builder…' }).waitFor()
    assert.equal(await page.getByText('Checking dealer link').count(), 0)
    assert.equal(await page.locator('.dealer-brand-mark,.dealer-cobranded,.dealer-link-logo').count(), 0, `${slug}: no branding before the dealer resolves`)
    const accent = await page.locator('.dealer-link-indicator i').evaluate((element) => getComputedStyle(element).backgroundColor)
    assert.equal(accent, 'rgb(91, 100, 102)', `${slug}: neutral indicator, not HGI yellow or a dealer color`)
    assert.equal(await page.locator('.dealer-link-card').evaluate((element) => /255, 215, 0|240, 180, 41|36, 86, 166/.test(element.outerHTML + getComputedStyle(element).cssText)), false)
    assert.equal(await page.locator('.site-footer-actions button.site-feedback-trigger').evaluate((element) => getComputedStyle(element).backgroundColor), 'rgb(201, 206, 203)', `${slug}: footer accent is neutral too`)
    await footerIntact(page, `${slug} loading`)
    const released = Date.now()
    gate.release()
    await start(page).waitFor()
    await page.locator('.dealer-link-state').waitFor({ state: 'detached' })
    assert.ok(Date.now() - released < 3000, `${slug}: loader gone as soon as the app is ready`)
    assert.equal(await page.locator('.dealer-cobranded').count(), 1)
    assert.equal(await page.locator('.dealer-link-card').count(), 0)
    assert.equal(await page.locator('.site-footer').count(), 1, 'a single footer after handoff')
    await page.close()
  }

  // 3. Slow: note appears after the threshold, nothing moves, and the app still loads when the answer arrives.
  {
    const page = await newPage(390, 844)
    const gate = deferred()
    await page.clock.install()
    await page.route(lookup, async (route) => { await gate.promise; await ok('psw')(route) })
    await page.goto(`${origin}/psw`)
    await page.getByRole('heading', { name: 'Preparing your Door Builder…' }).waitFor()
    await page.clock.fastForward(DEALER_LINK_SLOW_MS - 400)
    assert.equal(await page.getByText(SLOW_MESSAGE).count(), 0, 'no note before the threshold')
    const before = await cardBox(page)
    await page.clock.fastForward(800)
    await page.getByText(SLOW_MESSAGE).waitFor()
    const after = await cardBox(page)
    assert.deepEqual([before.x, before.y, before.width, before.height].map(Math.round), [after.x, after.y, after.width, after.height].map(Math.round), 'the note appears without moving the card')
    assert.equal(await page.getByText(/\d+\s?%/).count(), 0, 'no fake progress percentage')
    gate.release()
    await start(page).waitFor()
    assert.equal(await page.locator('.dealer-link-state').count(), 0)
    await page.close()
  }

  // 4. Invalid links keep the existing message.
  for (const status of [404, 403, 400]) {
    const page = await newPage(390, 844)
    await page.route(lookup, (route) => route.fulfill({ status, json: { error: 'This dealer link is unavailable.' } }))
    await page.goto(`${origin}/unknown-dealer`)
    await page.getByRole('heading', { name: 'This dealer link is unavailable.' }).waitFor()
    await page.getByText('Please check the link or visit the main Door Builder.').waitFor()
    assert.equal(await page.getByRole('link', { name: 'Open the Door Builder' }).getAttribute('href'), '/')
    assert.equal(await page.getByRole('button', { name: 'Retry' }).count(), 0, `status ${status}: an invalid link is not retryable`)
    await footerIntact(page, `invalid ${status}`)
    await page.close()
  }
  {
    const page = await newPage(390, 844)
    let calls = 0
    await page.route(lookup, (route) => { calls += 1; return route.abort() })
    await page.goto(`${origin}/some/unsupported/path`)
    await page.getByRole('heading', { name: 'This dealer link is unavailable.' }).waitFor()
    assert.equal(calls, 0, 'unsupported paths never reach the lookup')
    await page.close()
  }
  {
    const page = await newPage(390, 844)
    await page.route(lookup, (route) => route.fulfill({ status: 200, json: { available: true, dealer: brandFor('someone-else') } }))
    await page.goto(`${origin}/psw`)
    await page.getByRole('heading', { name: 'This dealer link is unavailable.' }).waitFor()
    await page.close()
  }

  // 5. Temporary failures: clear message, Retry works.
  const failures: Array<[string, (route: Route) => Promise<void>]> = [
    ['connection failure', (route) => route.abort('failed')],
    ['503', (route) => route.fulfill({ status: 503, json: { error: 'down' } })],
    ['502 lookup unavailable', (route) => route.fulfill({ status: 502, json: { error: 'Dealer lookup is unavailable.' } })],
    ['429', (route) => route.fulfill({ status: 429, json: {} })],
    ['not JSON', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<html>gateway</html>' })],
  ]
  for (const [name, failing] of failures) {
    const page = await newPage(390, 844)
    let calls = 0
    await page.route(lookup, async (route) => { calls += 1; if (calls === 1) await failing(route); else await ok('psw')(route) })
    await page.goto(`${origin}/psw`)
    await page.getByRole('heading', { name: ERROR_TITLE }).waitFor()
    assert.equal(await page.getByRole('heading', { name: 'This dealer link is unavailable.' }).count(), 0, `${name}: a temporary failure is not reported as an invalid link`)
    await footerIntact(page, `error (${name})`)
    await page.getByRole('button', { name: 'Retry' }).click()
    await start(page).waitFor()
    assert.equal(calls, 2, `${name}: Retry asks again exactly once`)
    assert.equal(await page.locator('.dealer-link-state').count(), 0)
    await page.close()
  }
  // Retry that fails again stays on the error screen, then recovers.
  {
    const page = await newPage(390, 844)
    let calls = 0
    await page.route(lookup, async (route) => { calls += 1; if (calls < 3) await route.abort('failed'); else await ok('psw')(route) })
    await page.goto(`${origin}/psw`)
    await page.getByRole('button', { name: 'Retry' }).click()
    await page.getByRole('heading', { name: ERROR_TITLE }).waitFor()
    await page.getByRole('button', { name: 'Retry' }).click()
    await start(page).waitFor()
    assert.equal(calls, 3)
    await page.close()
  }

  // 6. A lookup that never answers ends in the error screen, and Retry works.
  {
    const page = await newPage(390, 844)
    await page.clock.install()
    let calls = 0
    await page.route(lookup, async (route) => { calls += 1; if (calls === 1) await new Promise(() => {}); else await ok('psw')(route) })
    await page.goto(`${origin}/psw`)
    await page.getByRole('heading', { name: 'Preparing your Door Builder…' }).waitFor()
    await page.clock.fastForward(DEALER_LINK_TIMEOUT_MS - 500)
    assert.equal(await page.getByRole('heading', { name: ERROR_TITLE }).count(), 0)
    await page.clock.fastForward(1000)
    await page.getByRole('heading', { name: ERROR_TITLE }).waitFor()
    await page.getByRole('button', { name: 'Retry' }).click()
    await start(page).waitFor()
    await page.close()
  }

  // 7. Layout at every size and state, footer intact, and no jump when the state changes.
  for (const [size, [width, height]] of Object.entries(sizes)) {
    const page = await newPage(width, height)
    await page.clock.install()
    const gate = deferred()
    let mode: 'hold' | 'invalid' | 'fail' = 'hold'
    await page.route(lookup, async (route) => {
      if (mode === 'invalid') return route.fulfill({ status: 404, json: {} })
      if (mode === 'fail') return route.abort('failed')
      await gate.promise
      return ok('psw')(route)
    })
    await page.goto(`${origin}/psw`)
    await page.getByRole('heading', { name: 'Preparing your Door Builder…' }).waitFor()
    await expectLayout(page, width, height, `${size} loading`)
    await shot(page, `${size}-loading`)
    await page.clock.fastForward(DEALER_LINK_SLOW_MS + 100)
    await page.getByText(SLOW_MESSAGE).waitFor()
    await expectLayout(page, width, height, `${size} slow`)
    await shot(page, `${size}-slow`)
    await page.clock.fastForward(DEALER_LINK_TIMEOUT_MS)
    await page.getByRole('heading', { name: ERROR_TITLE }).waitFor()
    await expectLayout(page, width, height, `${size} error`)
    await shot(page, `${size}-error`)
    mode = 'invalid'
    await page.getByRole('button', { name: 'Retry' }).click()
    await page.getByRole('heading', { name: 'This dealer link is unavailable.' }).waitFor()
    await expectLayout(page, width, height, `${size} invalid`)
    await shot(page, `${size}-invalid`)
    await page.close()
    void gate
  }

  // 8. Reduced motion.
  {
    const animationOf = async (reducedMotion?: 'reduce') => {
      const page = await newPage(1024, 800, { reducedMotion })
      await page.route(lookup, () => new Promise(() => {}))
      await page.goto(`${origin}/psw`)
      await page.getByRole('heading', { name: 'Preparing your Door Builder…' }).waitFor()
      const value = await page.locator('.dealer-link-indicator i').evaluate((element) => getComputedStyle(element).animationName)
      await page.close()
      return value
    }
    assert.equal(await animationOf(), 'dealer-link-sweep')
    assert.equal(await animationOf('reduce'), 'none', 'prefers-reduced-motion: no animation')
  }

  assert.deepEqual(pageErrors, [], 'no uncaught page errors')
  console.info('Verified root isolation, PSW and other dealer links, neutral loading, slow note, invalid links, temporary failures with Retry, timeout, layouts at 4 sizes, footer content, reduced motion, and loader hand-off.')
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
