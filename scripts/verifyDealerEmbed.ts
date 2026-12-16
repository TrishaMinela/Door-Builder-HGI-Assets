import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { embedSlug } from '../src/embed/route'
import { PHA_SOURCE_BRANDS } from '../src/utils/sourceBrand'

const host = 'https://dealer.example'
const foreign = 'https://foreign.example'
const app = 'https://www.hgidoorbuilder.com'
assert.equal(embedSlug('/embed/psw'), 'psw')
assert.equal(embedSlug('/embed/euro-tech'), 'euro-tech')
assert.equal(embedSlug('/embed/unknown'), 'unknown')
for (const path of ['/', '/psw', '/embed/PSW', '/embed/api', '/embed/psw/x']) assert.equal(embedSlug(path), null, path)
await assert.rejects(readFile('middleware.ts'), (error: NodeJS.ErrnoException) => error.code === 'ENOENT')
const vercel = JSON.parse(await readFile('vercel.json', 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[]; rewrites: { source: string; destination: string }[] }
const headerValue = (source: string, key: string) => vercel.headers.find((rule) => rule.source === source)?.headers.find((header) => header.key === key)?.value
assert.equal(headerValue('/embed/:slug', 'Cache-Control'), 'private, no-store')
assert.equal(headerValue('/door-builder-v1.js', 'Cache-Control'), 'public, max-age=300, must-revalidate')
assert.equal(headerValue('/door-builder-v1.js', 'X-Content-Type-Options'), 'nosniff')
assert.equal(headerValue('/:slug([a-z0-9-]+)', 'Cache-Control'), 'no-cache, max-age=0, must-revalidate')
assert.equal(vercel.rewrites.find((rule) => rule.source.startsWith('/embed/'))?.source, '/embed/:slug([a-z0-9-]+)')
assert.equal(vercel.rewrites.find((rule) => rule.source.startsWith('/embed/'))?.destination, '/index.html')
assert.equal(vercel.headers.some((rule) => rule.headers.some((header) => header.key === 'Content-Security-Policy' || header.key === 'X-Frame-Options')), false)
assert.equal(vercel.headers.some((rule) => rule.headers.some((header) => header.value.includes('HGI_EMBED_ORIGINS'))), false)
const embedSource = await readFile('src/embed/Embed.tsx', 'utf8')
assert.match(embedSource, /<DoorBuilderApp[^>]*embedded/)
assert.doesNotMatch(embedSource, /FindMyDoorPage|find-my-door/)
const helper = await readFile('dist/door-builder-v1.js', 'utf8')
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  page.setDefaultTimeout(6500)
  const errors: string[] = []
  const childMessages: unknown[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.exposeFunction('__recordChildMessage', (data: unknown) => { childMessages.push(data) })
  await page.addInitScript(() => {
    if (window !== window.top) return
    window.addEventListener('message', (event) => {
      if (event.source === window) return
      void (window as unknown as { __recordChildMessage: (data: unknown) => void }).__recordChildMessage(event.data)
    })
  })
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
    if (request.isNavigationRequest()) return route.fulfill({ path: 'dist/index.html' })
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
  autoSize = true
  await page.goto('https://denied.example')
  const frame = page.frameLocator('iframe')
  await frame.getByRole('heading', { name: 'Choose Your Door Configuration' }).waitFor()
  assert.equal(await frame.locator('.find-my-door-app').count(), 0)
  assert.equal(await frame.getByText('Browse popular doors').count(), 0)
  assert.equal(await frame.getByText('Start Building Your Door').count(), 0)
  assert.equal(await frame.locator('header:visible, .site-footer:visible').count(), 0)
  await frame.locator('.embed-credit').waitFor()
  await frame.getByRole('button', { name: /Entry configuration Single Door/ }).click()
  await frame.getByRole('button', { name: 'Next configuration step' }).click()
  await frame.getByRole('heading', { name: 'Choose Your Sidelites' }).waitFor()
  await frame.getByRole('button', { name: 'Previous configuration step' }).click()
  await frame.getByRole('heading', { name: 'Choose Your Door Configuration' }).waitFor()
  console.log('embed opens on the Door configuration step')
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
    if (request.isNavigationRequest()) return route.fulfill({ path: 'dist/index.html' })
    if (p === '/api/dealer-context') {
      const slug = url.searchParams.get('slug')
      if (!slug || slug === 'unknown') return route.fulfill({ status: 404, json: {} })
      return route.fulfill({ json: { dealer: { slug, companyName: slug, primaryColor: '#2456a6', secondaryColor: '#123044', logoUrl: null } } })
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
  for (const [width, height] of [[1366, 900], [375, 820]] as const) {
    await framing.setViewportSize({ width, height })
    await framing.goto(foreign + '/?frame=' + encodeURIComponent(app + '/embed/euro-tech'))
    await framing.frameLocator('iframe').getByRole('heading', { name: 'Choose Your Door Configuration' }).waitFor()
    assert.equal(await framing.frameLocator('iframe').locator('.find-my-door-app').count(), 0)
    console.log('foreign embed', width)
  }
  for (const blocked of ['/embed/unknown', '/embed/api', '/embed/PSW']) {
    await framing.goto(foreign + '/?frame=' + encodeURIComponent(app + blocked))
    await framing.frameLocator('iframe').getByText('This dealer link is unavailable.').waitFor()
    assert.equal(await framing.frameLocator('iframe').locator('.find-my-door-app, .home-hero').count(), 0, blocked)
    assert.equal(await framing.frameLocator('iframe').getByRole('heading', { name: 'Choose Your Door Configuration' }).count(), 0, blocked)
    console.log('not a dealer page', blocked)
  }
  assert.ok(childMessages.length > 0, 'parent received a height message')
  for (const data of childMessages) {
    assert.equal(typeof data, 'object')
    const record = data as Record<string, unknown>
    assert.deepEqual(Object.keys(record).sort(), ['height', 'type', 'version'])
    assert.equal(record.type, 'hgi:height')
    assert.equal(record.version, 1)
    assert.equal(typeof record.height, 'number')
    assert.doesNotMatch(JSON.stringify(record), /Synthetic Test|embed@example|309555|quote@example|secret|session/i)
  }
  console.log('parent messages', childMessages.length)
  assert.deepEqual(framingErrors, [])
  await framing.close()
  assert.deepEqual(errors, [])
} finally { await browser.close() }
