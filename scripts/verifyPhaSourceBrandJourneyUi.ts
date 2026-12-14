// Playwright: every PHA source_brand survives the whole PSW visitor journey.
// Local Vite dev server only. Every /api call is mocked in the browser, so no
// lead ever reaches a server; non-GET requests to any other host are aborted.
// Evidence (screenshots + JSON log) goes to SOURCE_BRAND_EVIDENCE (default /tmp/hgi-source-brand).
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Page } from 'playwright-core'
import { createServer } from 'vite'
import { PHA_SOURCE_BRANDS, sourceBrandStorageKey } from '../src/utils/sourceBrand'

const PORT = 5483
const ORIGIN = 'http://127.0.0.1:' + PORT
const evidenceDir = process.env.SOURCE_BRAND_EVIDENCE || '/tmp/hgi-source-brand'
await mkdir(evidenceDir, { recursive: true })
const photoDir = await mkdtemp(join(tmpdir(), 'hgi-src-'))
const photo = join(photoDir, 'house.png')
await writeFile(photo, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'))
const analysis = { photoUsable: true, confidence: 0.96, doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular', architecture: 'Colonial', siding: 'clapboard', trim: 'white', existingDoor: 'one door', summary: 'Single door.' }
const dealers: Record<string, { slug: string; companyName: string }> = {
  psw: { slug: 'psw', companyName: 'Peoria Siding & Window Co' },
  diligent: { slug: 'diligent', companyName: 'Diligent Exterior Remodeling' },
}
const KEY = sourceBrandStorageKey('psw')

const server = await createServer({ server: { host: '127.0.0.1', port: PORT, strictPort: true }, logLevel: 'silent' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
type Log = Record<string, unknown>
const log: Log[] = []

async function harness() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  await page.addInitScript('window.__name = (fn) => fn')
  const leads: Record<string, unknown>[] = []
  const aborted: string[] = []
  await context.route('**/*', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== ORIGIN && request.method() !== 'GET') { aborted.push(request.method() + ' ' + url.host); return route.abort() }
    return route.fallback()
  })
  await page.route('**/api/**', (route) => route.fulfill({ status: 404, json: { error: 'blocked' } }))
  await page.route('**/api/recommend-door', (route) => route.fulfill({ json: { analysis } }))
  await page.route('**/api/find-my-door-contact-form', (route) => route.fulfill({ json: { authorized: false, contactForm: 'required' } }))
  await page.route('**/api/dealer-session', (route) => route.fulfill({ json: { authenticated: false, expiresAt: 0 } }))
  await page.route('**/api/dealer-context**', (route) => {
    const slug = new URL(route.request().url()).searchParams.get('slug') ?? ''
    const dealer = dealers[slug]
    return route.fulfill({ json: dealer ? { available: true, dealer: { ...dealer, logoUrl: null, primaryColor: '#2456a6', secondaryColor: '#123044', websiteUrl: 'https://' + slug + '.example-dealer.com' } } : { available: false } })
  })
  await page.route('**/api/submit-door-builder', (route) => {
    // Mocked in the browser: the lead never leaves this machine.
    leads.push(route.request().postDataJSON() as Record<string, unknown>)
    return route.fulfill({ json: { ok: true, message: 'mocked' } })
  })
  return { context, page, leads, aborted }
}
const stored = (page: Page) => page.evaluate((key) => sessionStorage.getItem(key), KEY)

async function buildToReview(page: Page, reloadAt = 4) {
  await page.getByRole('button', { name: 'Start Building Your Door' }).click()
  let reloaded = false
  for (let step = 0; step < 20; step += 1) {
    const next = page.getByRole('button', { name: 'Next configuration step' })
    await page.waitForTimeout(250)
    if (!(await next.count())) return reloaded
    if (step === reloadAt && !reloaded) {
      await page.reload()
      reloaded = true
      const start = page.getByRole('button', { name: 'Start Building Your Door' })
      await page.waitForTimeout(800)
      if (await start.count()) await start.click()
      continue
    }
    if (!(await next.isEnabled())) await page.locator('.builder-panel .option-card').first().click()
    await next.click()
  }
  throw new Error('review not reached')
}

async function fillQuoteForm(page: Page) {
  await page.locator('input[name=fullName]').fill('Testy McSample')
  await page.locator('input[name=email]').fill('testy.sample@example.invalid')
  await page.locator('input[name=phone]').fill('(555) 010-0199')
  await page.locator('input[name=zip]').fill('61614')
}

try {
  for (const [index, brand] of PHA_SOURCE_BRANDS.entries()) {
    const { context, page, leads, aborted } = await harness()
    const entry: Log = { brand }
    // 1. Landing link from the brand's website.
    await page.goto(ORIGIN + '/psw?source=' + brand)
    await page.getByRole('button', { name: 'Start Building Your Door' }).waitFor()
    assert.equal(await stored(page), brand)
    entry.afterLanding = await stored(page)
    // 2. Same tab, URL without ?source, then a browser refresh.
    await page.goto(ORIGIN + '/psw')
    await page.reload()
    await page.getByRole('button', { name: 'Start Building Your Door' }).waitFor()
    assert.equal(await stored(page), brand, 'kept after leaving ?source and refreshing')
    entry.afterRefreshWithoutParam = await stored(page)
    // 3. Build the door (with a refresh part-way through) and open the quote form.
    entry.refreshedMidBuild = await buildToReview(page)
    assert.equal(await stored(page), brand)
    await page.getByRole('button', { name: 'Launch Visualizer' }).last().click()
    await page.locator('#quote-contact-form').waitFor()
    await fillQuoteForm(page)
    // PSW name and email: visible counters; over the limit cannot be submitted.
    assert.equal((await page.locator('#quote-fullName-count').innerText()).trim(), '14 / 100 characters')
    assert.equal((await page.locator('#quote-email-count').innerText()).trim(), '28 / 254 characters')
    await page.locator('input[name=fullName]').fill('A'.repeat(60) + ' ' + 'B'.repeat(60))
    assert.match(await page.locator('#quote-fullName-count').innerText(), /121 \/ 100 characters · 21 over the limit/)
    await page.getByRole('button', { name: 'Continue to Visualizer' }).click()
    await page.getByText('Please shorten your name to 100 characters or fewer.').waitFor()
    assert.equal(leads.length, 0, 'over-limit name is not submitted')
    await page.locator('input[name=fullName]').fill('Testy McSample')
    await page.locator('input[name=email]').fill('a'.repeat(250) + '@example.invalid')
    assert.match(await page.locator('#quote-email-count').innerText(), /266 \/ 254 characters · 12 over the limit/)
    await page.getByRole('button', { name: 'Continue to Visualizer' }).click()
    await page.getByText('Please shorten your email to 254 characters or fewer.').waitFor()
    assert.equal(leads.length, 0, 'over-limit email is not submitted')
    if (index === 0) await page.locator('#quote-contact-form').screenshot({ path: join(evidenceDir, 'psw-email-over-limit.png') })
    await fillQuoteForm(page)
    entry.pswNameEmailLimits = 'visible counters; 121-character name and 266-character email blocked in the browser'
    // PSW notes: visible counter; 501 characters cannot be submitted.
    const counter = page.locator('#quote-notes-count')
    assert.equal((await counter.innerText()).trim(), '0 / 500 characters')
    await page.locator('textarea[name=notes]').fill('n'.repeat(501))
    assert.match(await counter.innerText(), /501 \/ 500 characters · 1 over the limit/)
    await page.getByRole('button', { name: 'Continue to Visualizer' }).click()
    await page.getByText('Please shorten your notes to 500 characters or fewer.').waitFor()
    assert.equal(leads.length, 0, 'over-limit notes are not submitted')
    if (index === 0) await page.locator('#quote-contact-form').screenshot({ path: join(evidenceDir, 'psw-notes-over-limit.png') })
    await page.locator('textarea[name=notes]').fill('Synthetic test lead for ' + brand + '. ' + 'n'.repeat(400))
    assert.match(await counter.innerText(), /^\d+ \/ 500 characters$/)
    if (index === 0) await page.locator('#quote-contact-form').screenshot({ path: join(evidenceDir, 'psw-notes-within-limit.png') })
    await page.getByRole('button', { name: 'Continue to Visualizer' }).click()
    await page.waitForFunction(() => !document.querySelector('#quote-contact-form'), undefined, { timeout: 20000 }).catch(() => undefined)
    assert.equal(leads.length, 1)
    assert.equal(leads[0].sourceBrand, brand, 'builder lead carries the source')
    assert.equal(leads[0].dealerSlug, 'psw')
    entry.builderLeadSourceBrand = leads[0].sourceBrand
    await page.screenshot({ path: join(evidenceDir, brand + '-1-after-builder-submit.png') })
    // 4. Find My Door handoff in the same tab (no ?source on the finder URL).
    await page.goto(ORIGIN + '/findmydoor?dealer=psw')
    assert.equal(await stored(page), brand)
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Browse popular doors' }).click()
    await (await chooser).setFiles(photo)
    await page.getByRole('heading', { name: 'Start with a popular style.' }).waitFor()
    await page.getByRole('button', { name: /Modern Farmhouse/ }).click()
    await page.getByRole('button', { name: 'Visualize on my house' }).click()
    await page.getByRole('button', { name: 'Continue to Visualizer', exact: true }).waitFor()
    await page.getByLabel(/Full Name/i).fill('Testy McSample')
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill('finder.' + index + '@example.invalid')
    await page.getByLabel(/^Phone/i).fill('5550100199')
    await page.getByLabel(/ZIP/i).fill('61614')
    // PSW Find My Door handoff opens the PSW quote form: same visible name/email limits.
    assert.match(await page.locator('#quote-fullName-count').innerText(), /^14 \/ 100 characters$/)
    assert.match(await page.locator('#quote-email-count').innerText(), /^\d+ \/ 254 characters$/)
    await page.getByLabel(/Full Name/i).fill('N'.repeat(101))
    assert.match(await page.locator('#quote-fullName-count').innerText(), /101 \/ 100 characters · 1 over the limit/)
    await page.getByRole('button', { name: 'Continue to Visualizer', exact: true }).click()
    await page.getByText('Please shorten your name to 100 characters or fewer.').waitFor()
    assert.equal(leads.length, 1, 'Find My Door: over-limit name is not submitted')
    await page.getByLabel(/Full Name/i).fill('Testy McSample')
    if (index === 0) await page.locator('#quote-contact-form').screenshot({ path: join(evidenceDir, 'psw-find-my-door-handoff-name-email-counters.png') })
    await page.screenshot({ path: join(evidenceDir, brand + '-2-find-my-door-contact.png') })
    await page.getByRole('button', { name: 'Continue to Visualizer', exact: true }).click()
    await page.waitForURL('**/psw')
    await page.getByRole('heading', { name: 'See your entry in context' }).waitFor()
    assert.equal(leads.length, 2)
    assert.equal(leads[1].sourceBrand, brand, 'Find My Door lead carries the source')
    entry.findMyDoorLeadSourceBrand = leads[1].sourceBrand
    entry.findMyDoorLeadNotesChars = [...String(leads[1].notes ?? '')].length
    // 5. Refresh on the visualizer after the handoff.
    await page.reload()
    await page.waitForTimeout(1500)
    assert.equal(await stored(page), brand)
    entry.afterHandoffRefresh = await stored(page)
    await page.screenshot({ path: join(evidenceDir, brand + '-3-visualizer-after-refresh.png') })
    entry.abortedNonGetExternal = aborted
    assert.equal(leads.length, 2)
    log.push(entry)
    await context.close()
  }

  // Unapproved source: stored as nothing, sent as blank.
  {
    const { context, page, leads } = await harness()
    await page.goto(ORIGIN + '/psw?source=notabrand')
    await page.getByRole('button', { name: 'Start Building Your Door' }).waitFor()
    assert.equal(await stored(page), null)
    await buildToReview(page, 99)
    await page.getByRole('button', { name: 'Launch Visualizer' }).last().click()
    await fillQuoteForm(page)
    await page.getByRole('button', { name: 'Continue to Visualizer' }).click()
    await page.waitForTimeout(1500)
    log.push({ brand: 'notabrand', stored: null, leadSourceBrand: leads[0]?.sourceBrand ?? '(absent)' })
    assert.ok(!leads[0]?.sourceBrand)
    await context.close()
  }
  // Another dealer: no source tracking and no notes limit.
  {
    const { context, page, leads } = await harness()
    await page.goto(ORIGIN + '/diligent?source=peoriasiding')
    await page.getByRole('button', { name: 'Start Building Your Door' }).waitFor()
    assert.equal(await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.toLowerCase().includes('source')).length), 0)
    await buildToReview(page, 99)
    await page.getByRole('button', { name: 'Launch Visualizer' }).last().click()
    await fillQuoteForm(page)
    assert.equal(await page.locator('#quote-notes-count').count(), 0, 'no counter for other dealers')
    assert.equal(await page.locator('#quote-fullName-count, #quote-email-count').count(), 0, 'no name/email counters for other dealers')
    await page.locator('input[name=fullName]').fill('A'.repeat(300) + ' ' + 'B'.repeat(300))
    await page.locator('input[name=email]').fill('a'.repeat(300) + '@example.invalid')
    await page.locator('textarea[name=notes]').fill('z'.repeat(1200))
    await page.locator('#quote-contact-form').screenshot({ path: join(evidenceDir, 'diligent-notes-unlimited.png') })
    await page.getByRole('button', { name: 'Continue to Visualizer' }).click()
    await page.waitForTimeout(1500)
    assert.equal(leads.length, 1)
    assert.equal('sourceBrand' in leads[0], false)
    assert.ok(String(leads[0].notes).startsWith('z'.repeat(1200)))
    assert.equal(String(leads[0].full_name).length, 601, 'Diligent long name still submitted')
    assert.equal(String(leads[0].email), 'a'.repeat(300) + '@example.invalid', 'Diligent long email still submitted unchanged')
    log.push({ dealer: 'diligent', sourceBrandInLead: false, notesChars: [...String(leads[0].notes)].length, fullNameChars: String(leads[0].full_name).length, emailChars: String(leads[0].email).length })
    await context.close()
  }
  await writeFile(join(evidenceDir, 'journey-log.json'), JSON.stringify(log, null, 2))
  console.log(JSON.stringify(log))
  console.log('Source brand journey checks passed for ' + PHA_SOURCE_BRANDS.length + ' brands.')
} finally {
  await browser.close()
  await server.close()
}
process.exit(0)
