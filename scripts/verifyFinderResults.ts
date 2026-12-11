import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Page } from 'playwright-core'
import { createServer } from 'vite'
import { recipeById } from '../src/features/find-my-door/recipes.ts'
import { resolveRecommendation } from '../src/features/find-my-door/resolveRecommendation.ts'
import { finderConfigurationRows } from '../src/features/find-my-door/finderConfigurationSummary.ts'
import type { HouseReading } from '../src/features/find-my-door/types.ts'

const house: HouseReading = { architecture: 'Colonial', siding: 'clapboard', trim: 'white', opening: 'single' }
const gridded = recipeById('timeless-black-34')!
const plain = recipeById('timeless-white-six')!
const reason = 'This black 3/4 lite fits the colonial clapboard house and keeps the entry bright without covering the whole door.'
const griddedDoor = resolveRecommendation(gridded, gridded.defaultFinishId, reason, house, 'bold')
const plainDoor = resolveRecommendation(plain, plain.defaultFinishId, 'A white six panel suits the colonial clapboard house.', house, 'timeless')
assert.ok(griddedDoor && plainDoor)
const gridRows = finderConfigurationRows(griddedDoor)
const plainRows = finderConfigurationRows(plainDoor)
const value = (rows: { label: string; value: string }[], label: string) => rows.find((row) => row.label === label)?.value
assert.equal(value(gridRows, 'Grid pattern'), '4 Lite')
assert.equal(value(gridRows, 'Entrance configuration'), 'Single door')
assert.equal(gridRows.some((row) => row.label === 'Sidelites'), false)
assert.equal(gridRows.some((row) => row.label === 'Grain'), false)
assert.match(value(gridRows, 'Hardware model') ?? '', /Schlage|Baldwin/)
assert.ok(value(gridRows, 'Hardware finish'))
assert.match(value(gridRows, 'Jamb configuration') ?? '', /Timber/)
assert.equal(plainRows.some((row) => row.label === 'Glass'), false)
assert.equal(plainRows.some((row) => row.label === 'Grid pattern'), false)
const overlay = griddedDoor.configuration.glass?.overlaysByDoorStyle.F48 ?? ''
assert.match(overlay, /F48INT4L/)
assert.equal(overlay.includes('12L'), false)

const shots = '/opt/cursor/artifacts/finder-results'
await mkdir(shots, { recursive: true })
const directory = await mkdtemp(join(tmpdir(), 'hgi-finder-results-'))
const photo = join(directory, 'house.png')
await writeFile(photo, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'))
process.env.FIND_MY_DOOR_SAFE_MODE = '1'
const server = await createServer({ server: { host: '127.0.0.1', port: 5440, strictPort: true } })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const analysis = { photoUsable: true, confidence: 0.96, doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular', architecture: 'Colonial', siding: 'clapboard', trim: 'white', existingDoor: 'one door', summary: 'Single door.' }

async function openResults(page: Page) {
  const openai: string[] = []
  page.on('request', (request) => { if (/openai\.com/i.test(request.url())) openai.push(request.url()) })
  await page.route('**/api/**', async (route) => {
    const url = route.request().url()
    if (url.includes('/api/recommend-door')) return route.fulfill({ json: { photoRead: true, analysis, safeMode: true } })
    if (url.includes('/api/dealer-session')) return route.fulfill({ json: { authenticated: true, expiresAt: Date.now() + 86_400_000 } })
    if (url.includes('/api/generate-door-visualization') || url.includes('/api/detect-entrance-structure') || url.includes('/api/submit-door-builder')) return route.fulfill({ status: 500, json: { error: 'blocked' } })
    return route.fulfill({ status: 404, json: { error: 'blocked' } })
  })
  await page.goto('http://127.0.0.1:5440/findmydoor')
  await page.getByRole('heading', { name: 'Find the right front door for your home.' }).waitFor()
  await page.getByRole('group', { name: 'Contact form' }).getByRole('button', { name: 'Off', exact: true }).click()
  await page.locator('input.find-door-file').setInputFiles(photo)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: /Bold Statement/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: /Lots of light/ }).click()
  await page.getByRole('button', { name: 'See options' }).click()
  await page.getByRole('group', { name: 'Recommended doors' }).waitFor()
  await page.getByRole('heading', { name: 'Why we selected this door' }).waitFor()
  return openai
}

async function grab(page: Page, name: string) {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 120000 }),
    page.getByRole('button', { name, exact: true }).click(),
  ])
  const file = await download.path()
  assert.ok(file)
  return readFile(file)
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(120000)
  await page.addInitScript('window.__name = (fn) => fn')
  const openai = await openResults(page)
  assert.equal(await page.locator('.find-door-pick').count(), 3)
  assert.equal(await page.locator('.find-door-pick .find-door-reason').count(), 0)
  const firstSummary = (await page.locator('.find-door-config dd').allInnerTexts()).join('|')
  await page.locator('.find-door-pick').nth(1).click()
  await page.waitForFunction((previous) => [...document.querySelectorAll('.find-door-config dd')].map((node) => node.textContent).join('|') !== previous, firstSummary)
  const secondSummary = (await page.locator('.find-door-config dd').allInnerTexts()).join('|')
  assert.notEqual(secondSummary, firstSummary)
  await page.locator('.find-door-pick').nth(0).click()
  const pngs: Buffer[] = []
  const pdfs: Buffer[] = []
  for (let index = 0; index < 3; index += 1) {
    await page.locator('.find-door-pick').nth(index).click()
    await page.getByRole('button', { name: 'Download PNG', exact: true }).waitFor()
    pngs.push(await grab(page, 'Download PNG'))
    pdfs.push(await grab(page, 'Download PDF'))
  }
  assert.equal(pngs.every((file) => file.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'), true)
  assert.equal(pdfs.every((file) => file.subarray(0, 5).toString() === '%PDF-'), true)
  assert.equal(new Set(pngs.map((file) => file.length)).size, 3)
  assert.equal(new Set(pdfs.map((file) => file.length)).size, 3)
  await writeFile(`${shots}/sample.pdf`, pdfs[0])
  for (const width of [1440, 768, 375]) {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 })
    await page.screenshot({ path: `${shots}/door-${width}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'On my house' }).click()
  assert.equal(await page.getByRole('button', { name: 'Download PNG', exact: true }).isDisabled(), true)
  await page.screenshot({ path: `${shots}/house-1440.png`, fullPage: true })
  await page.setViewportSize({ width: 768, height: 900 })
  await page.screenshot({ path: `${shots}/house-768.png`, fullPage: true })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.screenshot({ path: `${shots}/house-375.png`, fullPage: true })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'Door', exact: true }).click()
  await page.getByRole('button', { name: 'Exit Dealer Mode' }).waitFor()
  await page.screenshot({ path: `${shots}/dealer-door-1440.png`, fullPage: true })
  await page.getByRole('button', { name: 'On my house' }).click()
  assert.equal(await page.getByRole('button', { name: 'Download PNG', exact: true }).isDisabled(), true)
  await page.screenshot({ path: `${shots}/dealer-house-1440.png`, fullPage: true })
  assert.deepEqual(openai, [])
  console.log('PASS Find My Door results panel: summary, downloads, and house PNG gate.')
} finally {
  await browser.close()
  await server.close()
}
