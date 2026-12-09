import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import dealerSession from '../api/dealer-session'
import contactGate from '../api/find-my-door-contact-form'
import submitDoorBuilder from '../api/submit-door-builder'
import { contactGateFromServer, defaultContactGate, FIND_MY_DOOR_PUBLIC_CONTACT_SWITCH, findMyDoorShowsContactForm, presentFindMyDoorAsDealer, resolveContactFormSkip, skipFindMyDoorContact } from '../src/features/find-my-door/contactFormGate'

const env = { ...process.env }
process.env.DEALER_MODE_PASSWORD = randomBytes(24).toString('hex')
process.env.DEALER_MODE_ORIGIN = 'https://builder.example.invalid'
process.env.DEALER_MODE_SESSION_SECRET = randomBytes(32).toString('hex')
const password = process.env.DEALER_MODE_PASSWORD
const origin = process.env.DEALER_MODE_ORIGIN

type ResponseLike = { status: (code: number) => ResponseLike; json: (body: unknown) => void; setHeader: (name: string, value: string) => void }
const invoke = async (handler: (req: { method?: string; body?: unknown; headers?: Record<string, string> }, res: ResponseLike) => Promise<void>, method: string, body?: unknown, cookie = '', requestOrigin = origin) => {
  let status = 0
  let data: unknown
  const headers: Record<string, string> = {}
  const res: ResponseLike = { status(code) { status = code; return res }, json(value) { data = value }, setHeader(name, value) { headers[name] = value } }
  await handler({ method, body, headers: { origin: requestOrigin, cookie, 'x-vercel-forwarded-for': '192.0.2.40' } }, res)
  assert.equal(JSON.stringify(data).includes(password), false)
  assert.equal(JSON.stringify(headers).includes(password), false)
  return { status, data, headers }
}

const originalFetch = globalThis.fetch
let leadCalls = 0
globalThis.fetch = async () => { leadCalls += 1; throw new Error('Lead destinations must not be called') }

try {
  assert.deepEqual(contactGateFromServer(null), defaultContactGate)
  assert.deepEqual(contactGateFromServer({ contactForm: 'skipped' }), defaultContactGate)
  assert.deepEqual(contactGateFromServer({ authorized: 'true', contactForm: 'skipped' }), defaultContactGate)
  assert.deepEqual(contactGateFromServer({ authorized: false, contactForm: 'skipped', skipLead: true }), defaultContactGate)
  const skipped = contactGateFromServer({ authorized: true, contactForm: 'skipped' })
  const required = contactGateFromServer({ authorized: true, contactForm: 'required' })
  assert.equal(FIND_MY_DOOR_PUBLIC_CONTACT_SWITCH, true)
  assert.equal(skipFindMyDoorContact(defaultContactGate), false)
  assert.equal(skipFindMyDoorContact(defaultContactGate, 'skipped'), true)
  assert.equal(findMyDoorShowsContactForm(false, defaultContactGate), true)
  assert.equal(findMyDoorShowsContactForm(false, defaultContactGate, 'skipped'), false)
  assert.equal(presentFindMyDoorAsDealer(false, defaultContactGate, 'skipped'), false)
  assert.equal(findMyDoorShowsContactForm(true, required), false, 'Dealer Mode still skips its own form')
  assert.equal(presentFindMyDoorAsDealer(true, required), true)
  assert.equal(presentFindMyDoorAsDealer(true, required, 'skipped'), false)
  assert.equal(resolveContactFormSkip(false, 'skipped', defaultContactGate), false, 'Turning the constant off ignores a stored Off choice')
  assert.equal(resolveContactFormSkip(false, 'required', skipped), true)
  const gateSource = readFileSync(new URL('../src/features/find-my-door/contactFormGate.ts', import.meta.url), 'utf8')
  const pageSource = readFileSync(new URL('../src/features/find-my-door/FindMyDoorPage.tsx', import.meta.url), 'utf8')
  assert.match(gateSource, /export const FIND_MY_DOOR_PUBLIC_CONTACT_SWITCH = true/)
  assert.equal(gateSource.includes('localStorage'), false)
  assert.match(gateSource, /sessionStorage/)
  assert.equal(/location\.search|URLSearchParams/.test(gateSource), false)
  assert.match(pageSource, /FIND_MY_DOOR_PUBLIC_CONTACT_SWITCH && step === 'photo'/)
  assert.equal(pageSource.includes('localStorage'), false)

  const anonymous = await invoke(contactGate, 'GET')
  assert.equal(anonymous.headers['Cache-Control'], 'no-store')
  assert.equal(anonymous.status, 200)
  assert.deepEqual(anonymous.data, { authorized: false, contactForm: 'required' })
  assert.equal(anonymous.headers['Set-Cookie'], undefined)
  const refused = await invoke(contactGate, 'POST', { contactForm: 'skipped', skipLead: true, contactFormOff: true })
  assert.equal(refused.status, 401)
  assert.deepEqual(refused.data, { error: 'Not authorized.' })
  assert.equal(await invoke(contactGate, 'POST', { contactForm: 'skipped' }, '', 'https://other.invalid').then((result) => result.status), 403)

  const login = await invoke(dealerSession, 'POST', { password })
  assert.equal(login.status, 200)
  const dealerCookie = login.headers['Set-Cookie'].split(';')[0]
  const enabled = await invoke(contactGate, 'GET', undefined, dealerCookie)
  assert.deepEqual(enabled.data, { authorized: true, contactForm: 'required' })
  const saved = await invoke(contactGate, 'POST', { contactForm: 'skipped', skipLead: true }, dealerCookie)
  assert.equal(saved.status, 200)
  assert.deepEqual(saved.data, { authorized: true, contactForm: 'skipped' })
  assert.match(saved.headers['Set-Cookie'], /^__Host-hgi-fmd-contact=v1\.\d{13}\.skipped\.[a-f0-9]{64}; Path=\/; HttpOnly; Secure; SameSite=Strict$/)
  assert.doesNotMatch(saved.headers['Set-Cookie'], /Max-Age|Domain=/i)
  const preference = saved.headers['Set-Cookie'].split(';')[0]
  assert.deepEqual((await invoke(contactGate, 'GET', undefined, `${dealerCookie}; ${preference}`)).data, { authorized: true, contactForm: 'skipped' })
  const tampered = `${preference.slice(0, -1)}${preference.endsWith('a') ? 'b' : 'a'}`
  assert.deepEqual((await invoke(contactGate, 'GET', undefined, `${dealerCookie}; ${tampered}`)).data, { authorized: true, contactForm: 'required' })
  const stripped = await invoke(contactGate, 'GET', undefined, preference)
  assert.deepEqual(stripped.data, { authorized: false, contactForm: 'required' })
  assert.match(stripped.headers['Set-Cookie'], /Max-Age=0/)
  assert.equal(leadCalls, 0)

  leadCalls = 0
  const skippedLead = await invoke(submitDoorBuilder, 'POST', {
    skipLead: true, contactForm: 'skipped', full_name: 'Ada Homeowner', email: 'ada@example.com', phone: '555-0100', postal_code: '46741',
    submissionId: 'c1950cf7-6273-4a5c-a0c8-4a531831d906', doorConfiguration: { schemaVersion: 1, configuration: {} },
  })
  assert.equal(skippedLead.status, 400)
  assert.deepEqual(skippedLead.data, { error: 'Customer information is required.' })
  assert.equal(leadCalls, 0)
  const flagged = await invoke(submitDoorBuilder, 'POST', { contactForm: 'off', bypassContact: true, full_name: 'Ada Homeowner', email: 'ada@example.com' })
  assert.equal(flagged.status, 400)
  assert.equal(leadCalls, 0)
  const ordinary = await invoke(submitDoorBuilder, 'POST', { full_name: '', email: '', phone: '', postal_code: '' })
  assert.equal(ordinary.status, 400)
  assert.deepEqual(ordinary.data, { error: 'Required customer information is missing.' })
  assert.equal(leadCalls, 0)
} finally {
  globalThis.fetch = originalFetch
  process.env = env
}

const directory = await mkdtemp(join(tmpdir(), 'hgi-fmd-gate-'))
const photo = join(directory, 'house.png')
await writeFile(photo, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'))
const server = await createServer({ server: { host: '127.0.0.1', port: 5391, strictPort: true } })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
page.setDefaultTimeout(30000)
const external: string[] = []
let dealerExpiry = 0
let contactForm: 'required' | 'skipped' = 'required'
let leads = 0
let recommendations = 0
page.on('request', (request) => { if (/openai\.com|hooks\.zapier|supabase|personify/i.test(request.url())) external.push(request.url()) })
try {
  await page.addInitScript(() => {
    localStorage.setItem('hgi-fmd-contact', 'skipped')
    localStorage.setItem('contactForm', 'off')
    sessionStorage.setItem('hgi-fmd-contact', 'skipped')
    sessionStorage.setItem('findMyDoorContactForm', 'off')
  })
  await page.route('**/api/**', (route) => route.fulfill({ status: 404, json: { error: 'blocked' } }))
  await page.route('**/api/recommend-door', (route) => {
    recommendations += 1
    return route.fulfill({ json: { photoRead: true, analysis: { photoUsable: true, confidence: 0.96, doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular', architecture: 'Colonial', siding: 'white clapboard', trim: 'white', existingDoor: 'one door', summary: 'Single door.' } } })
  })
  await page.route('**/api/submit-door-builder', (route) => { leads += 1; return route.fulfill({ status: 500, json: { error: 'Lead must not be sent' } }) })
  await page.route('**/api/dealer-session', async (route) => {
    if (route.request().method() === 'POST') {
      if (route.request().postDataJSON()?.password !== 'mock-only') { await route.fulfill({ status: 401, json: { error: 'Incorrect password' } }); return }
      dealerExpiry = Date.now() + 30 * 24 * 60 * 60 * 1000
    }
    if (route.request().method() === 'DELETE') dealerExpiry = 0
    const authenticated = dealerExpiry > Date.now()
    await route.fulfill({ json: { authenticated, expiresAt: authenticated ? dealerExpiry : 0 } })
  })
  await page.route('**/api/find-my-door-contact-form', async (route) => {
    const authenticated = dealerExpiry > Date.now()
    if (!authenticated) {
      contactForm = 'required'
      const status = route.request().method() === 'POST' ? 401 : 200
      await route.fulfill({ status, json: { authorized: false, contactForm: 'required' } })
      return
    }
    if (route.request().method() === 'POST') {
      const requested = route.request().postDataJSON()?.contactForm
      if (requested !== 'required' && requested !== 'skipped') { await route.fulfill({ status: 400, json: { error: 'Contact form setting is invalid.' } }); return }
      contactForm = requested
    }
    await route.fulfill({ json: { authorized: true, contactForm } })
  })

  await page.goto('http://127.0.0.1:5391/findmydoor?contactForm=off&skipLead=1')
  await page.getByRole('heading', { name: 'Find the right front door for your home.' }).waitFor()
  const contactSwitch = page.getByRole('group', { name: 'Contact form' })
  await contactSwitch.waitFor()
  assert.equal(await contactSwitch.getByRole('button', { name: 'On', exact: true }).getAttribute('aria-pressed'), 'true')
  assert.equal(await page.getByRole('region', { name: 'Dealer Mode status' }).count(), 0)
  await page.locator('input.find-door-file').setInputFiles(photo)
  await page.getByRole('button', { name: 'Continue' }).click()
  assert.equal(await contactSwitch.count(), 0, 'The switch stays on the landing screen')
  await page.getByRole('button', { name: /Bold Statement/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: /Lots of light/ }).click()
  await page.getByRole('button', { name: 'See my door' }).click()
  await page.getByRole('heading', { name: 'Where should we send it?' }).waitFor()
  await page.getByRole('button', { name: 'Show my door' }).click({ timeout: 20000 })
  await page.getByText('Please enter your name.').waitFor()
  assert.equal(leads, 0, 'Leaving the switch On still requires the contact form')
  await page.getByRole('button', { name: /Photo/ }).click()
  await contactSwitch.getByRole('button', { name: 'Off', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('[aria-label="Contact form"] button[aria-pressed="true"]')?.textContent === 'Off')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'See my door' }).click()
  await page.getByRole('group', { name: 'Recommended doors' }).waitFor()
  assert.equal(await page.getByRole('heading', { name: 'Where should we send it?' }).count(), 0)
  assert.equal(leads, 0, 'An anonymous visitor who turns the switch Off does not send a lead')
  assert.equal(await page.evaluate(() => sessionStorage.getItem('hgi-find-my-door-contact-switch')), 'skipped')
  const analysesBeforeRefresh = recommendations
  await page.reload()
  await page.getByRole('group', { name: 'Recommended doors' }).waitFor()
  assert.equal(await page.getByRole('heading', { name: 'Where should we send it?' }).count(), 0)
  assert.equal(recommendations, analysesBeforeRefresh, 'A refresh reuses the saved photo reading')
  await page.getByRole('button', { name: /Photo/ }).click()
  await contactSwitch.waitFor()
  assert.equal(await contactSwitch.getByRole('button', { name: 'Off', exact: true }).getAttribute('aria-pressed'), 'true')
  await contactSwitch.getByRole('button', { name: 'On', exact: true }).click()
  await page.getByRole('button', { name: 'Dealer Mode', exact: true }).click()
  await page.getByLabel('Dealer password', { exact: true }).fill('mock-only')
  await page.getByLabel('Dealer Mode').getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('region', { name: 'Dealer Mode status' }).waitFor()
  await page.getByText(/customer’s house/).waitFor()
  assert.equal(leads, 0)
  assert.ok(recommendations > 0)
  assert.deepEqual(external, [])
  console.log('PASS Find My Door contact gate: anonymous visitors see the switch, Off sends no lead, On still requires the form, and the lead endpoint refuses a client skip flag.')
} finally {
  await browser.close()
  await server.close()
}
