import assert from 'node:assert/strict'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Page } from 'playwright-core'
import { createServer } from 'vite'

const shots = '/opt/cursor/artifacts/finder-home'
await mkdir(shots, { recursive: true })
const directory = await mkdtemp(join(tmpdir(), 'hgi-finder-home-'))
const photo = join(directory, 'house.png')
await writeFile(photo, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'))

process.env.FIND_MY_DOOR_SAFE_MODE = '1'
const server = await createServer({ server: { host: '127.0.0.1', port: 5438, strictPort: true } })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const analysis = { photoUsable: true, confidence: 0.96, doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular', architecture: 'Colonial', siding: 'clapboard', trim: 'white', existingDoor: 'one door', summary: 'Single door.' }

async function blockPaidCalls(page: Page, dealer = false) {
  const posts: string[] = []
  page.on('request', (request) => { if (/openai\.com/i.test(request.url())) posts.push(request.url()) })
  await page.route('**/api/**', async (route) => {
    const url = route.request().url()
    if (url.includes('/api/recommend-door')) return route.fulfill({ json: { photoRead: true, analysis, safeMode: true } })
    if (url.includes('/api/detect-entrance-structure')) return route.fulfill({ status: 500, json: { error: 'detect must not run' } })
    if (url.includes('/api/generate-door-visualization')) return route.fulfill({ status: 500, json: { error: 'generate must not run' } })
    if (url.includes('/api/submit-door-builder')) return route.fulfill({ status: 500, json: { error: 'lead must not be sent' } })
    if (url.includes('/api/dealer-session')) return route.fulfill({ json: { authenticated: dealer, expiresAt: dealer ? Date.now() + 86_400_000 : 0 } })
    if (url.includes('/api/find-my-door-contact-form')) return route.fulfill({ json: { authorized: dealer, contactForm: 'required' } })
    return route.fulfill({ status: 404, json: { error: 'blocked' } })
  })
  return posts
}

async function reachGlass(page: Page) {
  await page.goto('http://127.0.0.1:5438/findmydoor')
  await page.getByRole('heading', { name: 'Find the right front door for your home.' }).waitFor()
  await page.getByRole('group', { name: 'Contact form' }).getByRole('button', { name: 'Off', exact: true }).click()
  await page.locator('input.find-door-file').setInputFiles(photo)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: /Bold Statement/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('heading', { name: 'How much glass?' }).waitFor()
  await page.getByRole('button', { name: /Lots of light/ }).click()
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.addInitScript('window.__name = (fn) => fn')
  const paid = await blockPaidCalls(page)
  await reachGlass(page)
  const glassButton = page.getByRole('button', { name: 'See options' })
  await glassButton.waitFor()
  assert.equal(await page.getByRole('button', { name: 'See my door' }).count(), 0)
  for (const width of [1440, 768, 375]) {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
    await page.screenshot({ path: `${shots}/glass-${width}.png` })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await glassButton.click()
  await page.getByRole('group', { name: 'Recommended doors' }).waitFor()
  const chosen = await page.locator('.find-door-pick.selected strong').first().innerText()
  const before = await page.evaluate(() => {
    const progress = JSON.parse(sessionStorage.getItem('hgi-find-my-door-progress') || '{}') as { photoKey?: string; mood?: string; light?: string; selected?: number }
    return progress
  })
  assert.ok(before.photoKey)
  await page.evaluate(async (photoKey) => {
    document.body.dataset.finderVisit = 'kept'
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hgi-find-my-door', 1)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    await new Promise<void>((resolve) => {
      const tx = db.transaction('blobs', 'readwrite')
      tx.objectStore('blobs').put({ v: 1, mode: 'safe', image: 'data:image/jpeg;base64,finder-cache' }, `image:${photoKey}:cached-door`)
      tx.oncomplete = () => resolve()
    })
    db.close()
  }, before.photoKey)
  await page.getByRole('link', { name: 'HGI Door Finder home' }).click()
  await page.getByRole('heading', { name: 'Find the right front door for your home.' }).waitFor()
  assert.equal(new URL(page.url()).pathname, '/findmydoor')
  assert.equal(await page.locator('.find-door-photo').count(), 1)
  const after = await page.evaluate(async (photoKey) => {
    const progress = JSON.parse(sessionStorage.getItem('hgi-find-my-door-progress') || '{}') as { photoKey?: string; mood?: string; light?: string; step?: string; selected?: number }
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hgi-find-my-door', 1)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const image = await new Promise<unknown>((resolve) => {
      const tx = db.transaction('blobs', 'readonly')
      const request = tx.objectStore('blobs').get(`image:${photoKey}:cached-door`)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
    })
    db.close()
    return { progress, image, visit: document.body.dataset.finderVisit }
  }, before.photoKey)
  assert.equal(after.visit, 'kept')
  assert.equal(after.progress.step, 'photo')
  assert.equal(after.progress.photoKey, before.photoKey)
  assert.equal(after.progress.mood, before.mood)
  assert.equal(after.progress.light, before.light)
  assert.equal(after.progress.selected, before.selected)
  assert.equal((after.image as { image?: string } | null)?.image, 'data:image/jpeg;base64,finder-cache')
  await page.screenshot({ path: `${shots}/logo-home-1440.png` })
  await page.setViewportSize({ width: 768, height: 900 })
  await page.screenshot({ path: `${shots}/logo-home-768.png` })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.screenshot({ path: `${shots}/logo-home-375.png` })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'Continue' }).click()
  assert.equal(await page.getByRole('button', { name: /Bold Statement/ }).getAttribute('aria-pressed'), 'true')
  await page.getByRole('button', { name: 'Next' }).click()
  assert.equal(await page.getByRole('button', { name: /Lots of light/ }).getAttribute('aria-pressed'), 'true')
  await page.getByRole('button', { name: 'See options' }).click()
  await page.getByRole('group', { name: 'Recommended doors' }).waitFor()
  assert.equal(await page.locator('.find-door-pick.selected strong').first().innerText(), chosen)

  const dealer = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await dealer.addInitScript('window.__name = (fn) => fn')
  const dealerPaid = await blockPaidCalls(dealer, true)
  await dealer.goto('http://127.0.0.1:5438/findmydoor')
  await dealer.getByRole('region', { name: 'Dealer Mode status' }).waitFor()
  await dealer.getByRole('heading', { name: 'Find the right front door for your home.' }).waitFor()
  for (const width of [1440, 768, 375]) {
    await dealer.setViewportSize({ width, height: width === 375 ? 812 : 900 })
    await dealer.screenshot({ path: `${shots}/dealer-${width}.png` })
  }
  await dealer.setViewportSize({ width: 1440, height: 900 })
  await dealer.getByRole('link', { name: 'HGI Door Finder home' }).click()
  await dealer.getByRole('heading', { name: 'Find the right front door for your home.' }).waitFor()
  assert.equal(new URL(dealer.url()).pathname, '/findmydoor')
  assert.equal(await dealer.getByRole('region', { name: 'Dealer Mode status' }).count(), 1)
  assert.equal(await dealer.getByRole('link', { name: 'Door Builder' }).getAttribute('href'), '/')
  await dealer.screenshot({ path: `${shots}/dealer-logo-home-1440.png` })
  assert.deepEqual(dealerPaid, [])

  const builder = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await builder.addInitScript('window.__name = (fn) => fn')
  const builderPaid = await blockPaidCalls(builder)
  await builder.goto('http://127.0.0.1:5438/')
  await builder.getByRole('button', { name: 'Start Building Your Door', exact: true }).waitFor()
  const builderLogo = builder.getByRole('button', { name: 'Go to home page' })
  assert.equal(await builderLogo.locator('img').getAttribute('src'), '/assets/branding/hgi-logo-black.webp')
  await builder.screenshot({ path: `${shots}/builder-logo-1440.png` })
  await builder.getByRole('button', { name: 'Start Building Your Door', exact: true }).click()
  await builder.getByRole('button', { name: 'Go to home page' }).click()
  await builder.getByRole('heading', { name: /Build a Door Made for/ }).waitFor()
  assert.equal(new URL(builder.url()).pathname, '/')
  assert.equal(await builder.getByRole('link', { name: 'HGI Door Finder home' }).count(), 0)
  await builder.setViewportSize({ width: 768, height: 900 })
  await builder.screenshot({ path: `${shots}/builder-logo-768.png` })
  await builder.setViewportSize({ width: 375, height: 812 })
  await builder.screenshot({ path: `${shots}/builder-logo-375.png` })
  assert.deepEqual(paid, [])
  assert.deepEqual(builderPaid, [])
  console.log('PASS Find My Door logo returns home without clearing progress, and See options replaces See my door.')
} finally {
  await browser.close()
  await server.close()
}
