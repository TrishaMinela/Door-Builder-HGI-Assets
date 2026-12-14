import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, type Page } from 'playwright-core'
import sharp from 'sharp'
import { createServer } from 'vite'

const shots = '/opt/cursor/artifacts/finder-fullheight'
await mkdir(shots, { recursive: true })
const photo = '/tmp/finder-fullheight-house.png'
const house = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="640" viewBox="0 0 960 640"><rect width="960" height="640" fill="#d5e2ee"/><rect y="430" width="960" height="210" fill="#7d9168"/><rect x="150" y="250" width="660" height="230" fill="#f4efe6"/><polygon points="120,270 480,90 840,270" fill="#6d4c3d"/><rect x="430" y="320" width="100" height="160" fill="#243044"/><rect x="200" y="320" width="90" height="70" fill="#f7f3ea" stroke="#6d4c3d" stroke-width="6"/><rect x="670" y="320" width="90" height="70" fill="#f7f3ea" stroke="#6d4c3d" stroke-width="6"/></svg>`
await writeFile(photo, await sharp(Buffer.from(house)).png().toBuffer())

process.env.FIND_MY_DOOR_SAFE_MODE = '1'
const server = await createServer({ server: { host: '127.0.0.1', port: 5445, strictPort: true } })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const blocked: string[] = []
const desktop = [[1280, 720], [1366, 768], [1440, 900], [1920, 1080]] as const

async function metrics(page: Page) {
  return page.evaluate(() => {
    const buttons = [...document.querySelectorAll('.find-door-downloads button, .find-door-customize, .find-door-results-nav button')].map((node) => {
      const rect = node.getBoundingClientRect()
      return { name: (node.textContent || '').trim(), top: rect.top, bottom: rect.bottom, visible: rect.top >= 0 && rect.bottom <= window.innerHeight + 1 }
    })
    const cards = [...document.querySelectorAll('.find-door-pick')].map((node) => Math.round(node.getBoundingClientRect().height))
    const why = document.querySelector('.find-door-why p')
    const results = document.querySelector('.find-door-results')?.getBoundingClientRect()
    const options = document.querySelector('.find-door-options')?.getBoundingClientRect()
    const scene = document.querySelector('.find-door-stage .aside-preview-area')?.getBoundingClientRect()
    const frameNode = document.querySelector('.find-door-stage .aside-preview-area > .preview-scene > .door-frame') as HTMLElement | null
    const frame = frameNode?.getBoundingClientRect()
    const editor = document.querySelector('.find-door-stage .cleanup-comparison-editor')?.getBoundingClientRect()
    const zoom = document.querySelector('.find-door-stage .visualizer-zoom-controls, .find-door-stage .mobile-external-zoom-controls')?.getBoundingClientRect()
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      buttons,
      cards,
      whyClipped: why ? why.scrollHeight - why.clientHeight : 0,
      resultsWidth: results ? Math.round(results.width) : 0,
      optionsWidth: options ? Math.round(options.width) : 0,
      scene: scene ? { w: Math.round(scene.width), h: Math.round(scene.height) } : null,
      frame: frame && frameNode ? { w: Math.round(frame.width), h: Math.round(frame.height), natural: frameNode.offsetWidth / frameNode.offsetHeight } : null,
      editor: editor ? { w: Math.round(editor.width), h: Math.round(editor.height) } : null,
      zoom: zoom ? { top: Math.round(zoom.top), bottom: Math.round(zoom.bottom), visible: zoom.top >= 0 && zoom.bottom <= window.innerHeight + 1 } : null,
    }
  })
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(120000)
  await page.addInitScript('window.__name = (fn) => fn')
  page.on('request', (request) => {
    if (/openai\.com|zapier\.com|leadconnectorhq\.com|gohighlevel\.com|personify/i.test(request.url())) blocked.push(request.url())
  })
  await page.goto('http://127.0.0.1:5445/findmydoor')
  await page.getByRole('heading', { name: 'Find the right front door for your home.' }).waitFor()
  await page.getByRole('group', { name: 'Contact form' }).getByRole('button', { name: 'Off', exact: true }).click()
  await page.locator('input.find-door-file').setInputFiles(photo)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: /Bold Statement/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: /Lots of light/ }).click()
  await page.getByRole('button', { name: 'See options' }).click()
  await page.getByRole('heading', { name: 'Why we selected this door' }).waitFor()
  await page.locator('.find-door-pick').nth(2).waitFor()

  for (const [width, height] of desktop) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(200)
    const data = await metrics(page)
    assert.equal(new Set(data.cards).size, 1, `${width} card heights ${data.cards.join(',')}`)
    assert.ok(data.whyClipped <= 1, `${width} explanation clipped`)
    assert.ok(Math.abs(data.resultsWidth - width) <= 2, `${width} results width ${data.resultsWidth}`)
    const share = data.optionsWidth / data.resultsWidth
    assert.ok(share > 0.38 && share < 0.42, `${width} options share ${share}`)
    for (const button of data.buttons) assert.equal(button.visible, true, `${width} ${button.name} bottom ${Math.round(button.bottom)}`)
    if (data.frame && data.scene && data.frame.natural) {
      const ratio = data.frame.w / data.frame.h
      assert.ok(Math.abs(ratio - data.frame.natural) < 0.04, `${width} frame ratio ${ratio} natural ${data.frame.natural}`)
      const fill = Math.max(data.frame.w / data.scene.w, data.frame.h / data.scene.h)
      assert.ok(fill > 0.85, `${width} frame fill ${fill}`)
    }
    await page.screenshot({ path: `${shots}/door-${width}x${height}.png` })
    console.log(width, 'door', JSON.stringify({ buttons: data.buttons.map((button) => button.bottom), frame: data.frame, scene: data.scene }))
  }
  for (const [width, height, name] of [[768, 1024, 'tablet'], [375, 812, 'mobile']] as const) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(200)
    await page.screenshot({ path: `${shots}/door-${name}-${width}.png`, fullPage: true })
  }

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'On my house' }).click()
  await page.locator('.find-door-comparison .cleanup-comparison-editor').waitFor({ timeout: 90000 })
  for (const [width, height] of desktop) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(250)
    const data = await metrics(page)
    for (const button of data.buttons) assert.equal(button.visible, true, `house ${width} ${button.name}`)
    assert.ok(data.zoom?.visible, `house ${width} zoom controls`)
    if (data.editor) {
      const ratio = data.editor.w / data.editor.h
      assert.ok(ratio > 1.2 && ratio < 1.8, `house ${width} editor ratio ${ratio}`)
    }
    await page.screenshot({ path: `${shots}/house-${width}x${height}.png` })
    console.log(width, 'house', JSON.stringify({ editor: data.editor, zoom: data.zoom }))
  }
  for (const [width, height, name] of [[768, 1024, 'tablet'], [375, 812, 'mobile']] as const) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(200)
    await page.screenshot({ path: `${shots}/house-${name}-${width}.png`, fullPage: true })
  }

  const dealerContext = await browser.newContext()
  const dealerPage = await dealerContext.newPage()
  dealerPage.setDefaultTimeout(120000)
  await dealerPage.addInitScript('window.__name = (fn) => fn')
  await dealerPage.setViewportSize({ width: 1440, height: 900 })
  await dealerPage.route('**/api/dealer-session', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ authenticated: true, expiresAt: Date.now() + 86_400_000 }) })
  })
  await dealerPage.goto('http://127.0.0.1:5445/findmydoor')
  await dealerPage.getByRole('heading', { name: 'Find the right front door for your home.' }).waitFor()
  await dealerPage.getByText('dealer convenience mode').waitFor()
  await dealerPage.locator('input.find-door-file').setInputFiles(photo)
  await dealerPage.getByRole('button', { name: 'Continue' }).click()
  await dealerPage.getByRole('button', { name: /Bold Statement/ }).click()
  await dealerPage.getByRole('button', { name: 'Next' }).click()
  await dealerPage.getByRole('button', { name: /Lots of light/ }).click()
  await dealerPage.getByRole('button', { name: 'See options' }).click()
  await dealerPage.getByRole('heading', { name: 'Why we selected this door' }).waitFor()
  await dealerPage.screenshot({ path: `${shots}/dealer-1440x900.png` })
  await dealerContext.close()
  assert.equal(blocked.length, 0)
  console.log('PASS finder full-height layout.')
} finally {
  await browser.close()
  await server.close()
}
