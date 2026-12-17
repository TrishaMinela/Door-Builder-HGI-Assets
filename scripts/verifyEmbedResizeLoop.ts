import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { chromium, type FrameLocator, type Page } from 'playwright-core'
import { doorStyles, hardwareOptions } from '../src/data/options'

const draft = { version: 1, configuration: { selectedDoorConfigurationType: 'single', styleId: doorStyles.find(item => item.code === 'F1')!.id, doorLineId: '20-gauge-smooth-steel', grainId: '', sidelites: 'none', selectedFinishType: 'paint', selectedPaint: 'paint-black', jambType: 'timber', jambFinishType: 'paint', jambFinishColor: 'paint-black', jambFinishOverridden: true, glassFrameColorMode: 'match-door', hardwareId: hardwareOptions[0].id, doorSwingId: 'LHI' } }
const shots = '/opt/cursor/artifacts/embed-resize'
const port = 5221
const appOrigin = 'https://www.hgidoorbuilder.com'
const parentOrigin = 'https://dealer.example'
const helper = await readFile(new URL('../src/embed/door-builder.js', import.meta.url), 'utf8')
const dealer = { slug: 'euro-tech', companyName: 'Euro-Tech', primaryColor: '#c4a35a', secondaryColor: '#1c1c1c', logoUrl: null, websiteUrl: 'https://example.com' }
const parentHtml = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;font-family:system-ui,sans-serif">
<header style="height:180px;background:#123;color:#fff;display:flex;align-items:center;padding:0 24px">Dealer website</header>
<iframe data-hgi-door title="Find and customize your door" src="${appOrigin}/embed/euro-tech" width="100%" height="820" style="display:block;border:0" allow="camera" referrerpolicy="no-referrer"></iframe>
<script defer src="${appOrigin}/door-builder-v1.js"></script>
<section style="height:1400px;background:#eee;padding:24px">More of the dealer page</section>
</body></html>`

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: 'pipe' })
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function reachReview(root: FrameLocator, onConfiguration?: () => Promise<void>) {
  await root.getByRole('heading', { name: 'Choose Your Door Configuration' }).waitFor({ timeout: 20000 })
  if (onConfiguration) await onConfiguration()
  const nextStep = root.getByRole('button', { name: 'Next configuration step' })
  for (let i = 0; i < 24 && await nextStep.count(); i++) {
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

async function track(page: Page, ms: number) {
  const samples: { t: number; height: number; scroll: number; childScroll: number }[] = []
  const start = Date.now()
  while (Date.now() - start < ms) {
    const child = page.frames().find(item => item.url().includes('/embed/'))
    const point = await page.evaluate(() => {
      const frame = document.querySelector('iframe')
      return {
        height: frame ? Math.round(parseFloat(frame.style.height) || frame.getBoundingClientRect().height) : 0,
        scroll: Math.round(window.scrollY),
      }
    })
    const childScroll = child ? await child.evaluate(() => Math.round(window.scrollY)) : -1
    samples.push({ t: Date.now() - start, ...point, childScroll })
    await pause(200)
  }
  return samples
}

function span(samples: { height: number; scroll: number; childScroll: number }[]) {
  const heights = samples.map(item => item.height)
  const scrolls = samples.map(item => item.scroll)
  const child = samples.map(item => item.childScroll)
  return {
    height: Math.max(...heights) - Math.min(...heights),
    scroll: Math.max(...scrolls) - Math.min(...scrolls),
    child: Math.max(...child) - Math.min(...child),
    first: samples[0],
    last: samples[samples.length - 1],
  }
}

try {
  await new Promise<void>((resolve, reject) => {
    const fail = (chunk: Buffer) => { if (String(chunk).includes('Error')) reject(new Error(String(chunk))) }
    server.stdout.on('data', chunk => { if (String(chunk).includes(`127.0.0.1:${port}`)) resolve() })
    server.stderr.on('data', fail)
    server.once('error', reject)
    setTimeout(() => reject(new Error('Vite startup timeout')), 20000).unref()
  })
  await mkdir(shots, { recursive: true })
  browser = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', headless: true })
  const context = await browser.newContext()
  await context.addInitScript(value => {
    if (location.hostname !== 'www.hgidoorbuilder.com') return
    localStorage.setItem('hgi-door-builder-draft', JSON.stringify(value))
  }, draft)
  await context.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === parentOrigin) return route.fulfill({ contentType: 'text/html', body: parentHtml })
    if (url.origin !== appOrigin) return route.abort()
    if (url.pathname === '/door-builder-v1.js') return route.fulfill({ contentType: 'text/javascript', body: helper })
    if (url.pathname === '/api/dealer-context') return route.fulfill({ json: { dealer } })
    if (url.pathname === '/api/dealer-session') return route.fulfill({ status: 401, json: { authenticated: false } })
    if (url.pathname === '/api/submit-door-builder') return route.fulfill({ json: { ok: true } })
    const local = await fetch(`http://127.0.0.1:${port}${url.pathname}${url.search}`)
    const headers: Record<string, string> = {}
    const type = local.headers.get('content-type')
    if (type) headers['content-type'] = type
    return route.fulfill({ status: local.status, headers, body: Buffer.from(await local.arrayBuffer()) })
  })

  const open = async (viewport: { width: number; height: number }, onConfiguration?: (page: Page) => Promise<void>) => {
    const page = await context.newPage()
    await page.setViewportSize(viewport)
    page.setDefaultTimeout(20000)
    await page.goto(parentOrigin + '/', { waitUntil: 'domcontentloaded' })
    const frame = page.frameLocator('iframe')
    await reachReview(frame, onConfiguration ? async () => { await onConfiguration(page) } : undefined)
    await page.waitForFunction(() => {
      const height = parseFloat(document.querySelector('iframe')?.style.height || '')
      return Number.isFinite(height) && height > 200
    })
    await pause(400)
    return { page, frame }
  }

  const shell = async (page: Page) => page.frames().find(item => item.url().includes('/embed/'))!.evaluate(() => {
    const app = document.querySelector<HTMLElement>('.app')
    const style = app ? getComputedStyle(app) : null
    const credit = document.querySelector<HTMLElement>('.embed-credit')
    return {
      embed: document.documentElement.hasAttribute('data-hgi-embed'),
      className: app?.className ?? '',
      minHeight: style?.minHeight ?? '',
      height: style?.height ?? '',
      maxHeight: style?.maxHeight ?? '',
      credit: credit ? Math.ceil(credit.getBoundingClientRect().height) : 0,
      inner: window.innerHeight,
      root: Math.ceil(document.getElementById('root')!.getBoundingClientRect().height),
    }
  })

  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const { page, frame } = await open(viewport, async current => {
      if (viewport.width < 901) return
      await current.waitForFunction(() => Number.isFinite(parseFloat(document.querySelector('iframe')?.style.height || '')) )
      await pause(400)
      const step = span(await track(current, 2000))
      const info = await shell(current)
      console.log(`${viewport.width}x${viewport.height}`, 'configuration', info, 'drift', step)
      assert.ok(step.height <= 2, `configuration frame grew ${step.height}px`)
      assert.ok(info.root >= 700 && info.root <= 820, `desktop builder frame left 700px (${info.root}px, app ${info.height})`)
      await current.screenshot({ path: `${shots}/configuration-${viewport.width}x${viewport.height}.png` })
    })
    const label = `${viewport.width}x${viewport.height}`
    const built = span(await track(page, 3000))
    const beforeShell = await shell(page)
    console.log(label, 'builder', beforeShell, 'drift', built)
    assert.equal(beforeShell.embed, true, label)
    assert.ok(built.height <= 2, `${label} builder iframe grew ${built.height}px (${built.first?.height} -> ${built.last?.height})`)
    assert.equal(beforeShell.minHeight, '0px', `${label} builder min-height ${beforeShell.minHeight}`)

    await page.evaluate(() => window.scrollTo(0, 260))
    await pause(100)
    const launchScroll = await page.evaluate(() => window.scrollY)
    assert.ok(launchScroll > 0, 'parent must not be pinned at the top')
    await frame.locator('.floating-visualizer-launch').evaluate(node => (node as HTMLButtonElement).click())
    await frame.getByRole('heading', { name: 'Complete Your Information' }).waitFor()
    await pause(500)
    const launched = span(await track(page, 6000))
    const formShell = await shell(page)
    console.log(label, 'form', formShell, 'drift', launched)
    assert.equal(formShell.className.includes('customer-form-app'), true, formShell.className)
    assert.equal(formShell.minHeight, '0px', `${label} form min-height tracked the iframe (${formShell.minHeight}, inner ${formShell.inner})`)
    assert.ok(launched.height <= 2, `${label} form iframe grew ${launched.height}px (${launched.first?.height} -> ${launched.last?.height})`)
    assert.ok(launched.scroll <= 8, `${label} parent scrolled itself by ${launched.scroll}px`)
    assert.ok(launched.child <= 2, `${label} embed document scrolled ${launched.child}px`)
    assert.ok(formShell.root < 8000, `${label} form root is ${formShell.root}px`)

    const parked = await page.evaluate(() => { window.scrollBy(0, 480); return window.scrollY })
    await frame.locator('input[name="fullName"]').fill('Jane Smith')
    await pause(300)
    const afterType = await page.evaluate(() => window.scrollY)
    const typed = span(await track(page, 5000))
    console.log(label, 'typed', { parked, afterType }, 'drift', typed)
    assert.ok(typed.height <= 2, `${label} iframe grew while the form was used (${typed.height}px)`)
    assert.ok(Math.abs(typed.last!.scroll - afterType) <= 8, `${label} scroll ran from ${afterType} to ${typed.last?.scroll}`)
    await page.screenshot({ path: `${shots}/form-${label}.png`, fullPage: false })

    if (viewport.width > 900) {
      await frame.locator('input[name="email"]').fill('jane@example.com')
      await frame.locator('input[name="phone"]').fill('5551234567')
      await frame.locator('input[name="zip"]').fill('44101')
      await frame.locator('.consent input').check()
      await frame.getByRole('button', { name: 'Continue to Visualizer' }).click()
      await frame.getByRole('heading', { name: 'Your Door Is Ready to Visualize' }).waitFor()
      await pause(400)
      const ready = span(await track(page, 3000))
      console.log(label, 'ready', 'drift', ready)
      assert.ok(ready.height <= 2, `confirmation grew ${ready.height}px`)
      await frame.getByRole('button', { name: 'Continue to Home Visualizer' }).click()
      await frame.getByRole('heading', { name: 'See your entry in context' }).waitFor()
      await pause(500)
      const visual = span(await track(page, 6000))
      const visualShell = await shell(page)
      console.log(label, 'visualizer', visualShell, 'drift', visual)
      assert.equal(visualShell.className.includes('visualizer-app'), true, visualShell.className)
      assert.equal(visualShell.minHeight, '0px', visualShell.minHeight)
      assert.ok(visual.height <= 2, `visualizer iframe grew ${visual.height}px (${visual.first?.height} -> ${visual.last?.height})`)
      assert.ok(visual.scroll <= 8, `visualizer parent scrolled ${visual.scroll}px`)
      assert.ok(visualShell.root < 8000 && visualShell.root > 400, `visualizer root ${visualShell.root}`)
      const mid = await page.evaluate(() => { window.scrollBy(0, 360); return window.scrollY })
      await frame.getByRole('button', { name: 'Back', exact: true }).hover()
      const stepped = span(await track(page, 5000))
      console.log(label, 'visualizer scrolled', mid, 'drift', stepped)
      assert.ok(stepped.height <= 2, `visualizer grew while scrolling (${stepped.height}px)`)
      assert.ok(Math.abs(stepped.last!.scroll - mid) <= 8, `scroll ran from ${mid} to ${stepped.last?.scroll}`)
      await page.screenshot({ path: `${shots}/visualizer-${label}.png`, fullPage: false })
    } else {
      await page.screenshot({ path: `${shots}/form-${label}.png`, fullPage: false })
    }
    await page.close()
  }

  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const page = await context.newPage()
    await page.setViewportSize(viewport)
    await page.goto(`${appOrigin}/euro-tech`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Start Building Your Door', exact: true }).waitFor()
    const standalone = await page.evaluate(() => ({
      embed: document.documentElement.hasAttribute('data-hgi-embed'),
      homeMin: getComputedStyle(document.querySelector('.home-app')!).minHeight,
    }))
    assert.equal(standalone.embed, false, 'standalone picked up embed mode')
    assert.notEqual(standalone.homeMin, '0px', `standalone min-height collapsed (${standalone.homeMin})`)
    await page.screenshot({ path: `${shots}/standalone-${viewport.width}x${viewport.height}.png` })
    console.log('standalone', viewport.width, standalone)
    await page.close()
  }
  console.log('Embed resize loop checks passed.')
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
