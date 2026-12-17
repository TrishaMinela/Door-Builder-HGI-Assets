import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { chromium, type FrameLocator, type Page } from 'playwright-core'
import { doorStyles, hardwareOptions } from '../src/data/options'

const draft = { version: 1, configuration: { selectedDoorConfigurationType: 'single', styleId: doorStyles.find(item => item.code === 'F1')!.id, doorLineId: '20-gauge-smooth-steel', grainId: '', sidelites: 'none', selectedFinishType: 'paint', selectedPaint: 'paint-black', jambType: 'timber', jambFinishType: 'paint', jambFinishColor: 'paint-black', jambFinishOverridden: true, glassFrameColorMode: 'match-door', hardwareId: hardwareOptions[0].id, doorSwingId: 'LHI' } }
const shots = '/opt/cursor/artifacts/layout-scope'
const port = 5210
const dealer = (slug: string, name: string, primary: string) => ({
  slug, companyName: name, primaryColor: primary, secondaryColor: '#1c1c1c', logoUrl: null, websiteUrl: 'https://example.com',
})

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: 'pipe' })
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function reachReview(root: Page | FrameLocator) {
  const start = root.getByRole('button', { name: 'Start Building Your Door', exact: true })
  const nextStep = root.getByRole('button', { name: 'Next configuration step' })
  await start.or(nextStep).waitFor({ timeout: 20000 })
  if (await start.isVisible().catch(() => false)) {
    await start.click()
    await pause(200)
  }
  const configuring = root.getByRole('button', { name: 'Start Configuring', exact: true })
  await root.getByRole('button', { name: 'Next configuration step' }).waitFor({ timeout: 20000 })
  for (let i = 0; i < 24 && await root.getByRole('button', { name: 'Next configuration step' }).count(); i++) {
    if (await configuring.isVisible().catch(() => false)) await configuring.click()
    const next = root.getByRole('button', { name: 'Next configuration step' })
    if (!(await next.count())) break
    if (await next.isDisabled()) {
      const card = root.locator('.option-card, .door-configuration-card, .hardware-option-card').first()
      if (!(await card.count())) break
      await card.click()
      await pause(60)
    }
    if (await next.isDisabled()) break
    await next.click()
    await pause(80)
  }
  await root.getByRole('heading', { name: 'Configuration Summary', exact: true }).waitFor()
}

async function reviewShape(root: Pick<Page, 'evaluate'>) {
  return root.evaluate(() => {
    const button = document.querySelector<HTMLElement>('.floating-visualizer-launch')
    const review = document.querySelector<HTMLElement>('.review-step')
    const primary = document.querySelector<HTMLElement>('.summary-primary')
    const doorLine = [...document.querySelectorAll('.summary-row')].find(row => row.textContent?.includes('Door Line'))
    return {
      embed: document.documentElement.hasAttribute('data-hgi-embed'),
      actionBar: document.querySelectorAll('.review-action-bar').length,
      primary: document.querySelectorAll('.summary-primary').length,
      more: document.querySelectorAll('details.summary-more').length,
      rows: document.querySelectorAll('.summary-row').length,
      doorLineHidden: Boolean(doorLine?.closest('details')),
      buttonPosition: button ? getComputedStyle(button).position : '',
      buttonInBar: Boolean(button?.closest('.review-action-bar')),
      reviewOverflow: review ? getComputedStyle(review).overflowY : '',
      primaryColumns: primary ? getComputedStyle(primary).gridTemplateColumns : '',
    }
  })
}

try {
  await new Promise<void>((resolve, reject) => {
    server.stdout.on('data', chunk => { if (String(chunk).includes(`127.0.0.1:${port}`)) resolve() })
    server.once('error', reject)
    setTimeout(() => reject(new Error('Vite startup timeout')), 15000).unref()
  })
  await mkdir(shots, { recursive: true })
  browser = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', headless: true })

  const open = async (path: string, viewport: { width: number; height: number }, embedded: boolean) => {
    const page = await browser!.newPage({ viewport })
    await page.addInitScript(value => localStorage.setItem('hgi-door-builder-draft', JSON.stringify(value)), draft)
    await page.route('**/api/dealer-session', route => route.fulfill({ json: { authenticated: true, expiresAt: Date.now() + 3600000 } }))
    await page.route('**/api/dealer-context**', route => {
      const slug = new URL(route.request().url()).searchParams.get('slug')
      if (slug === 'euro-tech') return route.fulfill({ json: { dealer: dealer('euro-tech', 'Euro-Tech', '#c4a35a') } })
      if (slug === 'psw') return route.fulfill({ json: { dealer: dealer('psw', 'Peoria Siding', '#b42318') } })
      return route.fulfill({ json: { dealer: null } })
    })
    await page.goto(`http://127.0.0.1:${port}${path}`, { waitUntil: 'domcontentloaded' })
    await reachReview(page)
    const shape = await reviewShape(page)
    assert.equal(shape.embed, embedded, path)
    if (embedded) {
      assert.equal(shape.actionBar, 1, path)
      assert.equal(shape.primary, 1, path)
      assert.equal(shape.more, 1, path)
      assert.equal(shape.doorLineHidden, true, path)
      assert.equal(shape.buttonInBar, true, path)
    } else {
      assert.equal(shape.actionBar, 0, path)
      assert.equal(shape.primary, 0, path)
      assert.equal(shape.more, 0, path)
      assert.equal(shape.doorLineHidden, false, path)
      assert.equal(shape.buttonInBar, false, path)
      assert.ok(shape.rows >= 8, path)
    }
    const name = `${embedded ? 'embed' : 'standalone'}-${path.replace(/\//g, '') || 'home'}-${viewport.width}x${viewport.height}.png`
    await page.screenshot({ path: `${shots}/${name}` })
    return { page, shape, name }
  }

  for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const { page, shape } = await open('/', viewport, false)
    if (viewport.width > 900) assert.equal(shape.buttonPosition, 'absolute', `standalone ${viewport.width} button`)
    const before = await page.evaluate(() => window.scrollY)
    await page.evaluate(() => {
      ;(window as unknown as { __ys: number[] }).__ys = []
      window.addEventListener('scroll', () => (window as unknown as { __ys: number[] }).__ys.push(window.scrollY), true)
    })
    await page.getByRole('button', { name: 'Launch Door Visualizer', exact: true }).click()
    const samples: number[] = []
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(150)
      samples.push(await page.evaluate(() => window.scrollY))
    }
    const placed = await page.evaluate(() => {
      const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0
      const heading = document.querySelector('h1')?.getBoundingClientRect()
      return { screen: document.querySelector('.visualizer-app') ? 'visualizer' : '', title: document.querySelector('h1')?.textContent, header, top: heading?.top ?? -1, ys: (window as unknown as { __ys?: number[] }).__ys ?? [] }
    })
    assert.equal(before, 0)
    assert.ok(Math.max(before, ...samples) <= 1, `standalone ${viewport.width} scrolled ${samples}`)
    assert.equal(placed.screen, 'visualizer')
    assert.equal(placed.title, 'See your entry in context')
    assert.ok(placed.top >= placed.header - 1 && placed.top < placed.header + 140, JSON.stringify(placed))
    await page.screenshot({ path: `${shots}/standalone-visualizer-${viewport.width}x${viewport.height}.png` })
    console.log(`standalone ${viewport.width}x${viewport.height}`, shape.buttonPosition, shape.reviewOverflow, 'scroll', samples, 'heading', placed.top)
    await page.close()
  }

  const euro = await open('/euro-tech', { width: 1440, height: 900 }, false)
  assert.equal(euro.shape.actionBar, 0)
  console.log('standalone /euro-tech', euro.name)
  await euro.page.close()

  for (const [path, viewport] of [
    ['/embed/euro-tech', { width: 1440, height: 900 }],
    ['/embed/euro-tech', { width: 1366, height: 768 }],
    ['/embed/euro-tech', { width: 390, height: 844 }],
    ['/embed/psw', { width: 1440, height: 900 }],
    ['/embed/psw', { width: 390, height: 844 }],
  ] as const) {
    const { page, shape, name } = await open(path, viewport, true)
    if (viewport.width > 900) {
      assert.equal(shape.buttonPosition, 'static', path)
      assert.ok(shape.primaryColumns.split(' ').length >= 2, shape.primaryColumns)
    }
    console.log(name, shape.buttonPosition, shape.primaryColumns)
    await page.close()
  }

  const parentPage = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await parentPage.addInitScript(value => localStorage.setItem('hgi-door-builder-draft', JSON.stringify(value)), draft)
  await parentPage.route('**/api/dealer-session', route => route.fulfill({ status: 401, json: { authenticated: false } }))
  await parentPage.route('**/api/dealer-context**', route => route.fulfill({ json: { dealer: dealer('euro-tech', 'Euro-Tech', '#c4a35a') } }))
  await parentPage.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' })
  await parentPage.setContent(`<!doctype html><body style="margin:0"><header style="height:140px;background:#123;color:#fff;display:flex;align-items:center;padding:0 24px">Dealer website</header><iframe id="f" style="width:100%;height:640px;border:0;display:block" src="http://127.0.0.1:${port}/embed/euro-tech"></iframe><section style="height:500px;background:#eee;padding:24px">Below the builder</section></body>`, { waitUntil: 'domcontentloaded' })
  const frame = parentPage.frameLocator('iframe')
  await reachReview(frame)
  const child = parentPage.frames().find(item => item.url().includes('/embed/euro-tech'))!
  await parentPage.evaluate(() => window.scrollTo(0, 0))
  await child.evaluate(() => window.scrollTo(0, 0))
  const launch = frame.getByRole('button', { name: 'Launch Door Visualizer', exact: true })
  const box = await launch.boundingBox()
  assert.ok(box, 'launch button is visible in the frame')
  await parentPage.mouse.click(box.x + box.width / 2, box.y + 8)
  await parentPage.waitForTimeout(500)
  const height = await child.evaluate(() => Math.ceil(document.getElementById('root')!.getBoundingClientRect().height))
  await parentPage.evaluate(next => {
    const frameEl = document.querySelector<HTMLElement>('iframe')!
    const wasAtTop = window.scrollY === 0
    frameEl.style.overflowAnchor = 'none'
    frameEl.style.height = `${next}px`
    if (wasAtTop && window.scrollY !== 0) window.scrollTo(0, 0)
  }, height)
  await parentPage.waitForTimeout(200)
  const parentScroll = await parentPage.evaluate(() => window.scrollY)
  const childTop = await child.evaluate(() => ({ y: window.scrollY, title: document.querySelector('h1')?.textContent, top: document.querySelector('h1')?.getBoundingClientRect().top }))
  assert.equal(parentScroll, 0, 'parent scrolled')
  assert.equal(childTop.y, 0)
  assert.ok((childTop.top ?? 999) < 180, JSON.stringify(childTop))
  await parentPage.screenshot({ path: `${shots}/embed-parent-after-launch-1440x900.png` })
  console.log('embed parent scroll', parentScroll, 'child', childTop, 'iframe', height)
  await parentPage.close()
  console.log('Embed layout scope and launch scroll checks passed.')
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
