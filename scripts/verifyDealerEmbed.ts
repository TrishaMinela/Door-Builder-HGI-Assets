import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import middleware, { framePolicy } from '../middleware'
import { PHA_SOURCE_BRANDS } from '../src/utils/sourceBrand'

const host = 'https://dealer.example'
const app = 'https://www.hgidoorbuilder.com'
const mapping = JSON.stringify({ psw: [host], 'euro-tech': [host] })
const deny = "frame-ancestors 'none'"
for (const path of ['/', '/index.html', '/psw', '/embed/PSW', '/embed/other', '/embed/api', '/embed/psw/x']) assert.equal(framePolicy(path, mapping), deny)
for (const entry of ['*', 'https://*.example', 'http://dealer.example', host + '/path', host + '; script-src *', 'https://x@dealer.example']) {
  assert.equal(framePolicy('/embed/psw', JSON.stringify({ psw: [entry] })), deny)
}
assert.equal(framePolicy('/embed/psw', mapping), 'frame-ancestors ' + host)
assert.equal(middleware(new Request(app + '/findmydoor')).headers.get('Content-Security-Policy'), deny)
assert.equal(framePolicy('/embed/psw', '{}'), deny)
assert.equal(framePolicy('/embed/psw', '{'), deny)
assert.equal(framePolicy('/embed/psw', JSON.stringify({ 'euro-tech': [host] })), deny)
const helper = await readFile('dist/door-builder-v1.js', 'utf8')
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  page.setDefaultTimeout(6500)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 900
    canvas.height = 720
    const ctx = canvas.getContext("2d")!
    ctx.fillStyle = "#c3a387"
    ctx.fillRect(0, 0, 900, 720)
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(200, 100, 500, 300)
    return canvas.toDataURL('image/jpeg')
  })
  const photo = Buffer.from(image.split(',')[1], 'base64')
  const leads: Record<string, string>[] = []
  let autoSize = false
  let path = '/embed/euro-tech?dealer=psw&source=peoriasiding'
  let fail = false
  let mismatch = false
  let rejectLead = false
  let renders = 0
  await page.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    const p = url.pathname
    if (url.origin === host || url.origin === 'https://denied.example') {
      return route.fulfill({ contentType: 'text/html', body: `<!doctype html><style>body{margin:0}</style><iframe data-hgi-door style="width:100%;height:820px;border:0" src="${app + path}"></iframe>${autoSize ? '<script defer src="' + app + '/door-builder-v1.js"></script>' : ''}` })
    }
    if (url.origin !== app) return route.abort()
    if (p === '/door-builder-v1.js') return route.fulfill({ contentType: 'text/javascript', body: helper })
    if (request.isNavigationRequest()) return route.fulfill({ path: 'dist/index.html', headers: { 'Content-Security-Policy': framePolicy(p, mapping) } })
    if (p === '/api/dealer-context') {
      if (fail) return route.abort()
      const slug = mismatch ? 'other' : url.searchParams.get('slug')
      return route.fulfill({ json: { dealer: { slug, companyName: slug, primaryColor: '#2456a6', secondaryColor: '#123044', logoUrl: null } } })
    }
    if (p === '/api/recommend-door') return route.fulfill({ json: { analysis: { photoUsable: true, confidence: 0.96, doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular', architecture: 'Colonial', siding: 'clapboard', trim: 'white', existingDoor: 'one door', summary: 'Single door.' } } })
    if (p === '/api/generate-door-visualization') {
      renders++
      return route.fulfill({ json: { image } })
    }
    if (p === '/api/submit-door-builder') {
      leads.push(request.postDataJSON())
      return route.fulfill({ status: rejectLead ? 503 : 200, json: { ok: !rejectLead } })
    }
    if (/^\/assets\/[\w.-]+\.(js|css)$/.test(p)) return route.fulfill({ path: 'dist' + p })
    if (request.resourceType() === 'image' || /\.(png|webp|jpg|jpeg)$/.test(p)) return route.fulfill({ contentType: 'image/jpeg', body: photo })
    return route.abort()
  })
  await page.goto(app + '/findmydoor?dealer=psw')
  await page.locator('.find-my-door-header').waitFor()
  await page.locator('.site-footer').waitFor()
  await page.goto('https://denied.example')
  const frame = page.frameLocator('iframe')
  assert.equal(await frame.locator('.find-my-door-app').count(), 0)
  await page.goto(host)
  await frame.locator('.find-door-open').waitFor()
  assert.equal(await page.locator('iframe').evaluate(f => f.clientHeight), 820)
  autoSize = true
  mismatch = true
  await page.reload()
  await frame.getByText('This dealer link is unavailable.').waitFor()
  mismatch = false
  fail = true
  await page.reload()
  await frame.getByText('Retry').waitFor()
  fail = false
  await frame.getByText('Retry').click()
  const fit = async () => {
    await frame.locator('.embed-credit').waitFor()
    await page.waitForFunction(() => document.querySelector('iframe')!.style.height !== '820px')
    await page.waitForTimeout(300)
    const sizes = await frame.locator('#root').evaluate(root => [root.getBoundingClientRect().height, innerHeight, document.documentElement.scrollWidth, innerWidth])
    console.log('layout', sizes)
    assert.ok(Math.abs(sizes[0] - sizes[1]) < 2 && sizes[2] <= sizes[3])
    assert.equal(await frame.locator('header,.site-footer,.find-door-contact-toggle').count(), 0)
  }
  for (const [dealer, width] of [['euro-tech', 1366], ['psw', 375]] as const) {
    if (dealer === 'psw') {
      path = '/embed/psw'
      await page.reload()
      await frame.locator('.find-door-open').waitFor()
      assert.equal(await frame.locator('.find-door-photo').count(), 0)
      path = '/embed/psw?source=' + PHA_SOURCE_BRANDS[0] + '&dealer=euro-tech'
      await page.addInitScript(`window.__name = fn => fn;
      (() => {
        for (const key of ['localStorage', 'sessionStorage', 'indexedDB']) Object.defineProperty(window, key, { get() { throw new DOMException('blocked', 'SecurityError') } })
        Object.defineProperty(document, 'cookie', { get: () => '', set: () => {} })
      })()`)
      await page.goto(host)
    }
    await page.setViewportSize({ width, height: 820 })
    await fit()
    await frame.locator('body').evaluate(() => parent.postMessage({ type: 'hgi:height', version: 1, height: 999999 }, 'https://dealer.example'))
    await page.evaluate(() => window.postMessage({ type: 'hgi:height', version: 1, height: 123 }, location.origin))
    await fit()
    await frame.locator('input[type=file]').setInputFiles({ name: 'test.jpg', mimeType: 'image/jpeg', buffer: photo })
    await frame.getByText('Continue', { exact: true }).waitFor()
    await fit()
    if (width < 500) {
      await page.evaluate(() => scrollTo(0, 340))
      await page.waitForTimeout(200)
    }
    await frame.getByText('Continue', { exact: true }).click()
    await frame.locator('.find-door-choice').first().click()
    await frame.getByText('Next', { exact: true }).press('Enter')
    await frame.getByText('How much glass?').waitFor()
    await frame.locator('body').evaluate(() => history.back())
    await frame.getByText('What should it feel like?').waitFor()
    await frame.locator('body').evaluate(() => history.forward())
    await frame.getByText('How much glass?').waitFor()
    await frame.getByText('Back', { exact: true }).press('Enter')
    await frame.getByText('What should it feel like?').waitFor()
    await frame.getByText('Next', { exact: true }).press('Enter')
    await frame.getByText('How much glass?').waitFor()
    if (dealer === 'euro-tech') {
      await page.reload()
      await page.setViewportSize({ width: 768, height: 820 })
      await frame.getByText('How much glass?').waitFor()
      await fit()
      await page.setViewportSize({ width, height: 820 })
    }
    await frame.locator('.find-door-choice').first().click()
    await frame.getByText('See options').press('Enter')
    const submit = frame.getByText('Show my door', { exact: true })
    await submit.click()
    await frame.locator('#find-door-name-error').waitFor()
    await fit()
    for (const [field, value] of Object.entries({ name: 'Synthetic Test', email: 'embed@example.invalid', phone: '3095550100', zip: '61602' })) await frame.locator('#find-door-' + field).fill(value)
    await frame.locator('#find-door-zip').blur()
    if (dealer === 'euro-tech') {
      await page.waitForTimeout(350)
      const storage = await frame.locator('body').evaluate(() => JSON.stringify([sessionStorage, localStorage, history.state]))
      assert.doesNotMatch(storage, /Synthetic Test|embed@example|test\.jpg|3095550100/)
      await page.reload()
      await frame.locator('#find-door-name').waitFor()
      assert.equal(await frame.locator('#find-door-email').inputValue(), 'embed@example.invalid')
    }
    await page.waitForTimeout(300)
    const before = leads.length
    if (dealer === 'euro-tech') {
      rejectLead = true
      await submit.click()
      await frame.getByText('View the door first', { exact: true }).waitFor()
      rejectLead = false
    }
    await submit.evaluate(button => { button.click(); button.click() })
    await frame.locator('.find-door-pick').first().waitFor()
    await fit()
    assert.equal(leads.length, before + (dealer === 'psw' ? 1 : 2))
    const lead = leads[leads.length - 1]
    if (dealer === 'euro-tech') assert.equal(lead.submissionId, leads[before].submissionId)
    assert.equal(lead.dealerSlug, dealer)
    assert.equal(lead.sourceBrand, dealer === 'psw' ? 'peoriasiding' : undefined)
    await frame.getByText('On my house', { exact: true }).click()
    await frame.locator('.find-door-comparison').waitFor({ timeout: 20000 })
    await frame.locator('.preview-view-toggle').getByText('Door', { exact: true }).click()
    for (const ext of ['PNG', 'PDF']) {
      const download = page.waitForEvent('download')
      await frame.getByText('Download ' + ext).click()
      const file = await download
      assert.ok(file.suggestedFilename().toLowerCase().endsWith('.' + ext.toLowerCase()))
      const bytes = await readFile(await file.path())
      assert.equal(bytes.subarray(0, 4).toString('hex'), ext === 'PDF' ? '25504446' : '89504e47')
    }
    await frame.getByText('Customize this door').click()
    await frame.locator('.embed-return').waitFor()
    await fit()
    if (dealer === 'euro-tech') {
      await page.reload()
      await frame.locator('.embed-return').waitFor()
      await frame.locator('.summary-card').waitFor()
    }
    await frame.locator('.mobile-quote-form-cta').press('Enter')
    await frame.locator('.submit-button').press('Enter')
    await frame.locator('.submission-confirmation').waitFor()
    assert.equal(leads.length, before + (dealer === 'psw' ? 1 : 2), 'unchanged Finder quote must not post again')
    await frame.locator('.embed-return').click()
    await frame.locator('.find-door-results').waitFor()
    if (dealer === 'euro-tech') {
      await page.reload()
      await frame.locator('.find-door-results').waitFor()
      await frame.getByText('On my house', { exact: true }).click()
      await frame.locator('.find-door-comparison').waitFor()
      assert.equal(renders, 1)
    }
    assert.equal(leads.length, before + (dealer === 'psw' ? 1 : 2))
    console.log(dealer, 'passed', renders, 'mock renders')
  }
  // A separate quote journey starts from a preset before any Finder lead.
  const count = leads.length
  await page.setViewportSize({ width: 375, height: 820 })
  path = '/embed/psw?source=invalid'
  await page.goto(host + '/preset')
  await frame.locator('.find-door-open').waitFor()
  const chooser = page.waitForEvent('filechooser')
  await frame.getByText('Browse popular doors').press('Enter')
  await (await chooser).setFiles({ name: 'preset.jpg', mimeType: 'image/jpeg', buffer: photo })
  await frame.getByRole('button', { name: /Modern Farmhouse/ }).click()
  await frame.getByText('Visualize on my house', { exact: true }).press('Enter')
  await frame.locator('.customer-form-page .back').press('Enter')
  await frame.locator('.mobile-quote-form-cta').press('Enter')
  for (const [name, value] of Object.entries({ fullName: 'Synthetic Test', email: 'quote@example.invalid', phone: '3095550101', zip: '61602' })) {
    await frame.locator('#quote-contact-form input[name="' + name + '"]').fill(value)
  }
  await frame.locator('.submit-button').evaluate(button => { button.click(); button.click() })
  await frame.locator('.submission-confirmation').waitFor()
  assert.equal(leads.length, count + 1)
  assert.equal(leads[count].sourceBrand, undefined)
  assert.equal(leads[count].dealerSlug, 'psw')
  await frame.locator('.submission-confirmation-new-build').press('Enter')
  await frame.locator('.find-door-open').waitFor()
  assert.equal(leads.length, count + 1)
  console.log('Mock confirmation, duplicate prevention and new build passed')
  assert.deepEqual(errors, [])
} finally { await browser.close() }
