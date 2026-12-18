import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5195', '--strictPort'], { stdio: 'pipe' })
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
try {
  await new Promise<void>((resolve, reject) => {
    server.stdout.on('data', data => { if (String(data).includes('127.0.0.1:5195')) resolve() })
    server.once('error', reject)
    server.once('exit', code => reject(new Error(`Vite exited: ${code}`)))
    setTimeout(() => reject(new Error('Vite startup timeout')), 10000).unref()
  })
  await mkdir('/tmp/hgi-swing-cards', { recursive: true })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  for (const dealer of [false, true]) for (const width of [1440, 820, 390, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 1100 } })
    await page.route('**/api/**', route => route.abort())
    await page.route('**/api/dealer-context?slug=swing-test', route => route.fulfill({ status: 200, json: {
      available: true, dealer: { slug: 'swing-test', companyName: 'Swing Test Dealer', logoUrl: null, logoLightUrl: null,
        primaryColor: '#2456a6', secondaryColor: '#f0b429', websiteUrl: 'https://dealer.example.com/',
        headingFontFamily: 'georgia', headingFontWeight: 700, headingFontSize: 60,
        bodyFontFamily: 'arial', bodyFontWeight: 400, bodyFontSize: 16 },
    } }))
    await page.goto(`http://127.0.0.1:5195/${dealer ? 'swing-test' : ''}`)
    await page.getByRole('button', { name: 'Start Building Your Door', exact: true }).waitFor()
    assert.equal(await page.locator('.dealer-cobranded').count(), dealer ? 1 : 0)
    await page.getByRole('button', { name: 'Start Building Your Door', exact: true }).click()
    const guide = page.getByRole('button', { name: 'Start Configuring', exact: true })
    if (await guide.isVisible()) await guide.click()
    await page.locator('.door-configuration-card').filter({ hasText: 'Single Door' }).click()
    for (let step = 0; step < 2; step++) await page.getByRole('button', { name: 'Next configuration step', exact: true }).click()
    const images = page.locator('.door-swing-image')
    await images.first().waitFor()
    await images.evaluateAll(imgs => Promise.all(imgs.map(img => (img as HTMLImageElement).decode())))
    const metrics = await images.evaluateAll(imgs => imgs.map(element => {
      const image = element as HTMLImageElement, bounds = image.getBoundingClientRect()
      const wrapper = image.parentElement!.getBoundingClientRect(), card = image.closest('.option-card')!
      const copy = card.querySelector('.option-copy')!.getBoundingClientRect()
      return { src: image.getAttribute('src'), fit: getComputedStyle(image).objectFit,
        position: getComputedStyle(image).objectPosition, wrapperWidth: wrapper.width, wrapperHeight: wrapper.height,
        loaded: image.naturalWidth > 0 && image.naturalHeight > 0,
        contained: bounds.top >= wrapper.top && bounds.bottom <= wrapper.bottom && bounds.left >= wrapper.left && bounds.right <= wrapper.right,
        separate: bounds.bottom <= copy.top, width: card.getBoundingClientRect().width, height: card.getBoundingClientRect().height }
    }))
    assert.deepEqual(metrics.map(item => item.src), ['lhi', 'lho', 'rhi', 'rho'].map(id => `/assets/door-swing/${id}.svg`))
    for (const item of metrics) { assert.equal(item.fit, 'contain'); assert.ok(item.loaded && item.contained && item.separate) }
    for (const item of metrics) {
      assert.equal(item.position, '50% 50%')
      assert.ok(Math.abs(item.wrapperWidth - item.wrapperHeight) < 1, 'Swing image container must be square')
    }
    for (const dimension of ['width', 'height'] as const) assert.ok(Math.max(...metrics.map(m => m[dimension])) - Math.min(...metrics.map(m => m[dimension])) < 1)
    await page.locator('.options-grid:has(.door-swing-image)').screenshot({ path: `/tmp/hgi-swing-cards/${dealer ? 'dealer' : 'hgi'}-svg-${width}.png` })
    for (const card of await page.locator('.door-swing-card').all()) {
      await card.click()
      assert.equal(await card.getAttribute('aria-pressed'), 'true')
      assert.equal(await page.locator('.door-swing-card[aria-pressed=true]').count(), 1)
    }
    console.log(`${width}px: four full-size sources, contained images, equal cards, separate labels and selection passed`)
    await page.close()
  }
} finally { await browser?.close(); server.kill('SIGTERM') }
