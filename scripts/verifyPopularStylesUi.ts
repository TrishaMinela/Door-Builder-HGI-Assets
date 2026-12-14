import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Page, type Route } from 'playwright-core'
import { createServer } from 'vite'

const directory = await mkdtemp(join(tmpdir(), 'hgi-popular-'))
const png = (name: string) => Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const photos = ['single.png', 'arch.png', 'low.png', 'lead.png', 'dealer.png']
for (const name of photos) await writeFile(join(directory, name), png(name))

const single = { photoUsable: true, confidence: 0.96, doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular', architecture: 'Colonial', siding: 'clapboard', trim: 'white', existingDoor: 'one door', summary: 'Single door.' }
const arched = { ...single, shape: 'arched', summary: 'That entrance looks arched. We don’t offer a round-top door for it. Try a clearer photo of a rectangular entry, or choose a different photo.' }
const dealerBrand = { slug: 'test-accent', companyName: 'TEST Accent Dealer', logoUrl: null, logoLightUrl: null, logoGeneratedLightUrl: null, logoGeneratedLightUsable: null, logoBlackUrl: null, logoGeneratedBlackUrl: null, logoGeneratedBlackUsable: null, logoHeaderVariant: null, logoPagesVariant: null, logoPlacement: 'header', primaryColor: '#0d666c', secondaryColor: '#c4a35a', appearance: null }

const server = await createServer({ server: { host: '127.0.0.1', port: 5396, strictPort: true } })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', headless: true })

async function harness(analysis: typeof single) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.setDefaultTimeout(30000)
  await page.addInitScript('window.__name = (fn) => fn')
  const counts = { recommend: 0, detect: 0, generate: 0, leads: 0, external: 0 }
  page.on('request', (request) => { if (/openai\.com|hooks\.zapier|supabase|personify/i.test(request.url())) counts.external += 1 })
  let dealerExpiry = 0
  await page.route('**/api/**', (route) => route.fulfill({ status: 404, json: { error: 'blocked' } }))
  await page.route('**/api/recommend-door', (route) => { counts.recommend += 1; return route.fulfill({ json: { analysis } }) })
  await page.route('**/api/detect-entrance-structure', (route) => { counts.detect += 1; return route.fulfill({ status: 500, json: { error: 'detect must not run' } }) })
  await page.route('**/api/generate-door-visualization', (route) => { counts.generate += 1; return route.fulfill({ json: { image: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAkGBxISEhUQEhIVFhUVFRUYFRUVFRUVFRUWFxUVFRUYHSggGBolGxUVITEhJSkrLi4uFx8zODMsNygtLisBCgoKDg0OGhAQGy0lHyUtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLf/AABEIAAEAAQMBIgACEQEDEQH/xAAbAAACAgMBAAAAAAAAAAAAAAADBAECBQcBAf/EABQBAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8A0pA//9k=', safeMode: true } }) })
  await page.route('**/api/submit-door-builder', (route) => { counts.leads += 1; return route.fulfill({ json: { message: 'ok' } }) })
  await page.route('**/api/dealer-session', async (route: Route) => {
    if (route.request().method() === 'POST' && route.request().postDataJSON()?.password === 'mock-only') dealerExpiry = Date.now() + 86_400_000
    const authenticated = dealerExpiry > Date.now()
    await route.fulfill({ json: { authenticated, expiresAt: authenticated ? dealerExpiry : 0 } })
  })
  await page.route('**/api/find-my-door-contact-form', (route) => route.fulfill({ json: { authorized: false, contactForm: 'required' } }))
  await page.route('**/api/dealer-context**', (route) => route.fulfill({ json: { dealer: dealerBrand } }))
  return { page, counts }
}

async function explore(page: Page, file: string) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Browse popular doors' }).click()
  await (await chooser).setFiles(file)
  await page.getByRole('heading', { name: 'Start with a popular style.' }).waitFor()
}

try {
  const first = await harness(single)
  await first.page.goto('http://127.0.0.1:5396/findmydoor')
  await first.page.getByRole('heading', { name: 'Start with one of our popular styles' }).waitFor()
  assert.equal(await first.page.getByRole('heading', { name: 'Start with a popular style.' }).count(), 0)
  await explore(first.page, join(directory, 'single.png'))
  await first.page.getByRole('button', { name: /Modern Farmhouse/ }).click()
  await first.page.getByRole('button', { name: 'Visualize on my house' }).click()
  await first.page.getByRole('button', { name: 'Continue to Visualizer', exact: true }).waitFor()
  assert.ok(first.counts.recommend >= 1 && first.counts.recommend <= 2, 'one photo is read once')
  await first.page.getByLabel(/Full Name/i).fill('Ada Homeowner')
  await first.page.getByRole('textbox', { name: 'Email', exact: true }).fill('ada@example.com')
  await first.page.getByLabel(/^Phone/i).fill('5551234567')
  await first.page.getByLabel(/ZIP/i).fill('46741')
  await first.page.getByRole('button', { name: 'Continue to Visualizer', exact: true }).click()
  await first.page.getByRole('heading', { name: 'See your entry in context' }).waitFor()
  await first.page.getByAltText(/Uploaded entrance photo/).waitFor()
  assert.equal(first.counts.leads, 1)
  assert.equal(first.counts.detect, 0)
  const beforeRefresh = first.counts.recommend
  await first.page.goto('http://127.0.0.1:5396/findmydoor')
  await first.page.getByRole('heading', { name: 'Start with a popular style.' }).waitFor()
  await first.page.getByRole('button', { name: /Modern Farmhouse/ }).click()
  await first.page.getByRole('button', { name: 'Visualize on my house' }).click()
  await first.page.getByRole('heading', { name: 'See your entry in context' }).waitFor()
  await first.page.getByAltText(/Uploaded entrance photo/).waitFor()
  assert.equal(first.counts.leads, 1, 'a sent form is not posted again')
  assert.equal(first.counts.recommend, beforeRefresh, 'refresh reuses the saved reading')
  assert.equal(first.counts.detect, 0)
  assert.equal(first.counts.external, 0)
  await first.page.getByRole('button', { name: 'Edit Door' }).click()
  await first.page.getByRole('heading', { name: 'Choose a Door Style', exact: true }).waitFor()
  assert.equal(new URL(first.page.url()).pathname, '/')
  await first.page.close()

  const mismatched = await harness({ ...single, doorStructure: 'double', summary: 'Two doors.' })
  await mismatched.page.goto('http://127.0.0.1:5396/findmydoor')
  await explore(mismatched.page, join(directory, 'single.png'))
  await mismatched.page.getByRole('button', { name: /Modern Farmhouse/ }).click()
  await mismatched.page.getByText('This design stays as it is.').waitFor()
  await mismatched.page.getByRole('button', { name: 'Open in the Door Builder' }).waitFor()
  assert.equal(await mismatched.page.getByRole('button', { name: 'Visualize on my house' }).isDisabled(), true)
  assert.equal(mismatched.counts.detect, 0)
  assert.equal(mismatched.counts.generate, 0)
  await mismatched.page.close()

  const arch = await harness(arched)
  await arch.page.goto('http://127.0.0.1:5396/findmydoor')
  await explore(arch.page, join(directory, 'arch.png'))
  await arch.page.getByRole('button', { name: /Modern Farmhouse/ }).click()
  await arch.page.getByText(/arched/).waitFor()
  assert.equal(await arch.page.getByRole('button', { name: 'Visualize on my house' }).isDisabled(), true)
  assert.equal(await arch.page.getByRole('button', { name: 'Open in the Door Builder' }).count(), 0)
  assert.equal(arch.counts.detect, 0)
  assert.equal(arch.counts.generate, 0)
  await arch.page.close()

  const low = await harness({ ...single, confidence: 0.2, doorStructure: 'unknown', sidelites: 'unknown', summary: 'We couldn’t clearly see the entrance.' })
  await low.page.goto('http://127.0.0.1:5396/findmydoor')
  await explore(low.page, join(directory, 'low.png'))
  await low.page.getByRole('button', { name: /^Shaker/ }).click()
  await low.page.getByRole('heading', { name: 'What is in the photo?' }).waitFor()
  assert.equal(low.counts.detect, 0)
  assert.ok(low.counts.recommend >= 1 && low.counts.recommend <= 2)
  const lowReads = low.counts.recommend
  await low.page.getByRole('button', { name: /^Single door/ }).click()
  await low.page.getByRole('button', { name: 'Visualize on my house' }).click()
  await low.page.getByRole('button', { name: 'Continue to Visualizer' }).waitFor()
  assert.equal(low.counts.recommend, lowReads)
  await low.page.close()

  const dealer = await harness(single)
  await dealer.page.goto('http://127.0.0.1:5396/findmydoor?dealer=test-accent')
  await dealer.page.getByRole('button', { name: 'Dealer Mode', exact: true }).click()
  await dealer.page.getByLabel('Dealer password', { exact: true }).fill('mock-only')
  await dealer.page.getByLabel('Dealer Mode').getByRole('button', { name: 'Continue' }).click()
  await dealer.page.getByRole('region', { name: 'Dealer Mode status' }).waitFor()
  await dealer.page.getByText(/customer’s house/).waitFor()
  await explore(dealer.page, join(directory, 'dealer.png'))
  await dealer.page.getByRole('button', { name: /Modern Farmhouse/ }).click()
  await dealer.page.getByRole('button', { name: 'Visualize on my house' }).click()
  await dealer.page.getByRole('heading', { name: 'See your entry in context' }).waitFor()
  assert.match(new URL(dealer.page.url()).pathname, /^\/test-accent\/?$/)
  assert.equal(dealer.counts.leads, 0)
  assert.equal(dealer.counts.detect, 0)
  await dealer.page.close()
  console.log('PASS popular styles UI')
} finally {
  await browser.close()
  await server.close()
}
