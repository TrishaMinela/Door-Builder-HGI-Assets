import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import middleware, { config, framePolicy } from '../middleware'
import { PHA_SOURCE_BRANDS } from '../src/utils/sourceBrand'

const host = 'https://dealer.example'
const foreign = 'https://foreign.example'
const app = 'https://www.hgidoorbuilder.com'
const mapping = JSON.stringify({ psw: [host], 'euro-tech': [host] })
const deny = "frame-ancestors 'none'"
assert.deepEqual(config.matcher, ['/embed/:path*'])
for (const path of ['/', '/index.html', '/findmydoor', '/psw', '/euro-tech', '/acme-windows']) {
  assert.equal(framePolicy(path, mapping), null, path)
  const response = middleware(new Request(app + path + '?embed=1'))
  assert.equal(response.headers.get('Content-Security-Policy'), null, path)
  assert.equal(response.headers.get('X-Frame-Options'), null, path)
}
for (const path of ['/embed/PSW', '/embed/other', '/embed/api', '/embed/psw/x']) assert.equal(framePolicy(path, mapping), deny, path)
for (const entry of ['*', 'https://*.example', 'http://dealer.example', host + '/path', host + '; script-src *', 'https://x@dealer.example', 'https://dealer.example:99999', 'https://dealer.example:443', 'https://dealer.example:abc', 'https://dealer.example:0']) {
  assert.equal(framePolicy('/embed/psw', JSON.stringify({ psw: [entry] })), deny, entry)
}
assert.equal(framePolicy('/embed/psw', mapping), 'frame-ancestors ' + host)
assert.equal(framePolicy('/embed/psw', JSON.stringify({ psw: [host, 'https://www.dealer.example:8443'] })), 'frame-ancestors ' + host + ' https://www.dealer.example:8443')
assert.equal(framePolicy('/embed/psw', undefined), deny)
assert.equal(framePolicy('/embed/psw', ''), deny)
assert.equal(framePolicy('/embed/psw', '{}'), deny)
assert.equal(framePolicy('/embed/psw', '{'), deny)
assert.equal(framePolicy('/embed/psw', 'null'), deny)
assert.equal(framePolicy('/embed/psw', '[]'), deny)
assert.equal(framePolicy('/embed/psw', JSON.stringify({ 'euro-tech': [host] })), deny)
const previousMapping = process.env.HGI_EMBED_ORIGINS
for (const value of [undefined, '', '{}', '{', JSON.stringify({ '*': [host] }), JSON.stringify({ 'euro-tech': [host] }), JSON.stringify({ psw: ['https://dealer.example:99999'] })]) {
  if (value === undefined) delete process.env.HGI_EMBED_ORIGINS
  else process.env.HGI_EMBED_ORIGINS = value
  assert.equal(middleware(new Request(app + '/embed/psw')).headers.get('Content-Security-Policy'), deny, value ?? 'unset')
  assert.equal(middleware(new Request(app + '/embed/psw')).headers.get('X-Frame-Options'), null)
}
process.env.HGI_EMBED_ORIGINS = mapping
const approved = middleware(new Request(app + '/embed/psw?dealer=euro-tech'))
assert.equal(approved.headers.get('Content-Security-Policy'), 'frame-ancestors ' + host)
assert.match(approved.headers.get('Content-Security-Policy') ?? '', /frame-ancestors/)
assert.equal(approved.headers.get('X-Frame-Options'), null)
assert.equal(middleware(new Request(app + '/embed/unknown')).headers.get('Content-Security-Policy'), deny)
assert.equal(middleware(new Request(app + '/')).headers.get('Content-Security-Policy'), null)
if (previousMapping === undefined) delete process.env.HGI_EMBED_ORIGINS
else process.env.HGI_EMBED_ORIGINS = previousMapping
const vercel = JSON.parse(await readFile('vercel.json', 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[]; rewrites: { source: string; destination: string }[] }
const embedCache = vercel.headers.find((rule) => rule.source === '/embed/:slug')?.headers.find((header) => header.key === 'Cache-Control')?.value ?? ''
assert.match(embedCache, /private/)
assert.match(embedCache, /no-store/)
assert.equal(vercel.rewrites.find((rule) => rule.source.startsWith('/embed/'))?.destination, '/index.html')
assert.equal(vercel.headers.find((rule) => rule.source === '/:slug([a-z0-9-]+)')?.headers.find((header) => header.key === 'Cache-Control')?.value, 'no-cache, max-age=0, must-revalidate')
assert.equal(vercel.headers.some((rule) => rule.headers.some((header) => header.key === 'Content-Security-Policy' || header.key === 'X-Frame-Options')), false)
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
    if (url.origin === host || url.origin === 'https://denied.example' || url.origin === foreign) {
      const framed = url.searchParams.get('frame')
      return route.fulfill({ contentType: 'text/html', body: `<!doctype html><style>body{margin:0}</style><iframe data-hgi-door style="width:100%;height:820px;border:0" src="${framed || app + path}"></iframe>${autoSize ? '<script defer src="' + app + '/door-builder-v1.js"></script>' : ''}` })
    }
    if (url.origin !== app) return route.abort()
    if (p === '/door-builder-v1.js') return route.fulfill({ contentType: 'text/javascript', body: helper })
    if (request.isNavigationRequest()) {
      const policy = framePolicy(p, mapping)
      return route.fulfill({ path: 'dist/index.html', headers: policy ? { 'Content-Security-Policy': policy } : {} })
    }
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
  const framing = await browser.newPage()
  const framingErrors: string[] = []
  framing.on('pageerror', e => framingErrors.push(e.message))
  framing.setDefaultTimeout(15000)
  await framing.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    const p = url.pathname
    if (url.origin === foreign) {
      return route.fulfill({ contentType: 'text/html', body: `<!doctype html><style>body{margin:0}</style><iframe style="width:100%;height:900px;border:0" src="${url.searchParams.get('frame')}"></iframe>` })
    }
    if (url.origin !== app) return route.abort()
    if (request.isNavigationRequest()) {
      const policy = framePolicy(p, mapping)
      return route.fulfill({ path: 'dist/index.html', headers: policy ? { 'Content-Security-Policy': policy } : {} })
    }
    if (p === '/api/dealer-context') {
      const slug = url.searchParams.get('slug')
      return route.fulfill({ json: { dealer: { slug, companyName: slug || 'HGI', primaryColor: '#2456a6', secondaryColor: '#123044', logoUrl: null } } })
    }
    if (/^\/assets\/[\w.-]+\.(js|css)$/.test(p)) return route.fulfill({ path: 'dist' + p })
    if (request.resourceType() === 'image' || /\.(png|webp|jpg|jpeg|woff2)$/.test(p)) return route.fulfill({ contentType: 'image/jpeg', body: photo })
    return route.abort()
  })
  for (const [standalone, selector] of [['/', '.home-hero'], ['/euro-tech', '.home-hero'], ['/psw', '.home-hero'], ['/acme-windows', '.home-hero'], ['/findmydoor', '.find-my-door-header']] as const) {
    await framing.goto(foreign + '/?frame=' + encodeURIComponent(app + standalone))
    await framing.frameLocator('iframe').locator(selector).waitFor()
    console.log('standalone frame', standalone, 'rendered')
  }
  await framing.goto(foreign + '/?frame=' + encodeURIComponent(app + '/embed/euro-tech'))
  let embedLoaded = false
  try {
    await framing.frameLocator('iframe').locator('.find-my-door-app, .home-hero, .find-door-open').waitFor({ timeout: 4000 })
    embedLoaded = true
  } catch { embedLoaded = false }
  assert.equal(embedLoaded, false, 'unapproved parent must not frame /embed/euro-tech')
  console.log('unapproved embed frame blocked')
  assert.deepEqual(framingErrors, [])
  await framing.close()
  assert.deepEqual(errors, [])
} finally { await browser.close() }
