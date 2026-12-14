import assert from 'node:assert/strict'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { explanationWords } from '../src/features/find-my-door/recommendationExplanation.ts'

const shots = '/opt/cursor/artifacts/finder-explanations'
await mkdir(shots, { recursive: true })
const directory = await mkdtemp(join(tmpdir(), 'hgi-finder-explanations-'))
const photo = join(directory, 'house.png')
await writeFile(photo, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'))
process.env.FIND_MY_DOOR_SAFE_MODE = '1'
const server = await createServer({ server: { host: '127.0.0.1', port: 5442, strictPort: true } })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const analysis = { photoUsable: true, confidence: 0.96, doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular', architecture: 'Colonial', siding: 'white clapboard with black shutters', trim: 'white', existingDoor: 'one door', summary: 'Single door.' }

function sentences(text: string) {
  return text.split(/(?<=\.)\s+/).filter(Boolean)
}

function overlap(a: string, b: string) {
  const left = new Set(explanationWords(a))
  const right = new Set(explanationWords(b))
  const shared = [...left].filter((word) => right.has(word)).length
  return shared / Math.min(left.size, right.size)
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(120000)
  await page.addInitScript('window.__name = (fn) => fn')
  const openai: string[] = []
  page.on('request', (request) => { if (/openai\.com/i.test(request.url())) openai.push(request.url()) })
  await page.route('**/api/**', async (route) => {
    const url = route.request().url()
    if (url.includes('/api/recommend-door')) return route.fulfill({ json: { photoRead: true, analysis, safeMode: true } })
    if (url.includes('/api/dealer-session')) return route.fulfill({ json: { authenticated: true, expiresAt: Date.now() + 86_400_000 } })
    if (url.includes('/api/generate-door-visualization') || url.includes('/api/detect-entrance-structure') || url.includes('/api/submit-door-builder')) return route.fulfill({ status: 500, json: { error: 'blocked' } })
    return route.fulfill({ status: 404, json: { error: 'blocked' } })
  })
  await page.goto('http://127.0.0.1:5442/findmydoor')
  await page.getByRole('heading', { name: 'Find the right front door for your home.' }).waitFor()
  await page.getByRole('group', { name: 'Contact form' }).getByRole('button', { name: 'Off', exact: true }).click()
  await page.locator('input.find-door-file').setInputFiles(photo)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: /Bold Statement/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: /Lots of light/ }).click()
  await page.getByRole('button', { name: 'See options' }).click()
  await page.getByRole('heading', { name: 'Why we selected this door' }).waitFor()
  const reasons: string[] = []
  for (let index = 0; index < 3; index += 1) {
    await page.locator('.find-door-pick').nth(index).click()
    const text = (await page.locator('.find-door-why p').innerText()).replace(/\s+/g, ' ').trim()
    reasons.push(text)
  }
  assert.equal(new Set(reasons).size, 3)
  for (const reason of reasons) {
    assert.equal(sentences(reason).length, 2, reason)
    assert.equal(/["″×]|\bSDL\b|\bSKU\b|\bLow-E\b|\blite\b|\bmuntins?\b|\bF\d+\b|\d+\s*[xX]\s*\d+|brings a/i.test(reason), false, reason)
  }
  for (let index = 0; index < reasons.length; index += 1) {
    for (let other = index + 1; other < reasons.length; other += 1) {
      assert.ok(overlap(reasons[index], reasons[other]) < 0.55, `${reasons[index]} || ${reasons[other]}`)
    }
  }
  const selected = reasons[2]
  await page.screenshot({ path: `${shots}/why-1440.png`, fullPage: true })
  await page.locator('.find-door-why').screenshot({ path: `${shots}/why-section-1440.png` })
  await page.reload()
  await page.getByRole('heading', { name: 'Why we selected this door' }).waitFor()
  const restored = (await page.locator('.find-door-why p').innerText()).replace(/\s+/g, ' ').trim()
  assert.equal(restored, selected)
  await page.locator('.find-door-pick').nth(0).click()
  const switched = (await page.locator('.find-door-why p').innerText()).replace(/\s+/g, ' ').trim()
  assert.equal(switched, reasons[0])
  assert.notEqual(switched, restored)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.screenshot({ path: `${shots}/why-375.png`, fullPage: true })
  await page.locator('.find-door-why').screenshot({ path: `${shots}/why-section-375.png` })
  assert.equal(openai.length, 0)
  console.log(reasons.map((reason, index) => `${index + 1}. ${reason}`).join('\n'))
  console.log('PASS recommendation explanation UI.')
} finally {
  await browser.close()
  await server.close()
}
