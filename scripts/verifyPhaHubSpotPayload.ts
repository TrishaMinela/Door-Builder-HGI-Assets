import assert from 'node:assert/strict'
import { createCipheriv, randomUUID } from 'node:crypto'
import submitDoorBuilder, { settleHubSpotDeliveries } from '../api/submit-door-builder'
import {
  classifyHubSpotResponse, decryptHubSpotWebhook, deliverHubSpotPayload, hubSpotDeliveryEnabled, resolveHubSpotDestination, setHubSpotRetrySleepForTests,
  validateHubSpotWebhookUrl, type HubSpotDeliveryStore,
} from '../server/dealerHubSpotWebhook'
import { buildPhaHubSpotPayload, customerComments, HUBSPOT_FIELD_MAX_CHARS, hubSpotFieldViolations, PHA_HUBSPOT_FIELDS, type PhaHubSpotPayload, type StandardLeadFields } from '../server/phaHubSpotPayload'
import { captureSourceBrand, PHA_SOURCE_BRANDS, storedSourceBrand, validSourceBrand, type SourceBrandStorage } from '../src/utils/sourceBrand'
import { buildDoorBuilderSubmissionPayload, withSourceBrand, type DoorBuilderSubmissionRequest } from '../src/utils/submission'
import type { DoorConfiguration } from '../src/types'
import { phaFieldLengthReport } from './phaHubSpotFieldLengths'

// All data here is synthetic. No real HubSpot, Zapier or Supabase endpoint is contacted:
// globalThis.fetch is replaced below and every URL uses an .invalid or test host.

const EXPECTED_KEYS = ['submitted_at', 'first_name', 'last_name', 'email', 'phone', 'postal_code', 'notes', 'source_brand', 'door_configuration', 'door_finish', 'door_hardware']

// ---------- 1. Formatter: 11 string fields, exact names, multiline layout ----------
const frenchConfiguration: DoorConfiguration = {
  doorConfigurationType: 'french',
  doubleDoorLockPrep: 'DDLLAC',
  product: { doorTypeLabel: 'Door Line', doorType: 'Paintable and Stainable Steel', doorTypes: ['Paintable and Stainable Steel'], matchingVariants: [], styleCodes: ['F764'] },
  doorLine: 'Paintable and Stainable Steel',
  style: { id: 'f764', code: 'F764', name: 'FULL TWIN LITE', description: '', eyebrow: '', image: '', hasGlass: true, allowedGrains: [], allowsColors: true, variants: [], panel: 'modern' },
  grain: null,
  finish: { id: 'paint-white', name: 'White', description: '', image: '', color: '#ffffff', accent: '#eeeeee', category: 'paint', finishType: 'paint', proMatch: true },
  doorFinishType: 'paint', doorFinishColor: 'White', jambType: 'timber', jambFinishType: 'paint', jambFinishColor: 'White',
  glass: { id: 'clear', name: 'Clear Glass', thumbnailPath: '', overlaysByDoorStyle: {} },
  mainDoorGlass: { id: 'clear', name: 'Clear Glass', thumbnailPath: '', overlaysByDoorStyle: {} },
  grid: null,
  hardware: { id: 'synthetic', manufacturer: 'Schlage', style: 'Century Handleset', finish: 'Matte Black', handing: 'Left', view: 'Exterior', asset: '', color: '#000000', type: 'long' },
  doorSwing: { id: 'LHI', name: 'Left Hand Inswing', image: '' },
  sidelites: 'both-sides', sidelitePlacement: 'both-sides', sideliteStyle: 'FSL - Full Sidelite',
  sideliteGlass: { glass: 'Clear Glass', glassCategory: 'Clear Glass' },
}
const contact = { fullName: 'Testy McSample', email: 'testy.sample@example.invalid', phone: '(555) 010-0199', zip: '61614', notes: 'Please call after 5pm. Front door only.' }
const standard = buildDoorBuilderSubmissionPayload({ contact, configuration: frenchConfiguration, submittedAt: '2026-12-15T02:30:00.000Z', linkedDealerName: 'Peoria Siding & Window Co' })
const sample = buildPhaHubSpotPayload(standard, 'peoriasiding')
assert.deepEqual(Object.keys(sample), EXPECTED_KEYS)
assert.deepEqual([...PHA_HUBSPOT_FIELDS], EXPECTED_KEYS)
assert.equal(Object.keys(sample).length, 11)
for (const key of EXPECTED_KEYS) assert.equal(typeof sample[key as keyof PhaHubSpotPayload], 'string', key)
assert.equal(sample.door_configuration, [
  'Door Configuration: French Door',
  'Door Line: Paintable and Stainable Steel',
  'Door Style: F764 - FULL TWIN LITE',
  'Sidelite Placement: Sidelites on Both Sides',
  'Sidelite Slab: FSL - Full Sidelite',
  'Sidelite Glass: Clear Glass',
  'Main Door Glass: Clear Glass',
].join('\n'))
assert.equal(sample.door_finish, 'Door Finish Type: Paint\nDoor Finish Color: White\nJamb Type: Timber\nJamb Finish Type: Paint\nJamb Finish Color: White')
assert.equal(sample.door_hardware, 'Hardware: Schlage Century Handleset - Matte Black\nLock Setup: Lock on Main Door Only\nDoor Swing: Both slabs operable\nHinge Option: Not applicable')
// Notes: the customer's words only. The standard notes carry a generated dealer line, HubSpot does not.
assert.match(standard.notes, /Working with a dealer: Yes/)
assert.equal(sample.notes, 'Please call after 5pm. Front door only.')
assert.ok(!/Door Configuration|Door Style|Hardware/.test(sample.notes))
assert.equal(customerComments('Line one\nWorking with a dealer: No\nLine two'), 'Line one\nLine two')
assert.equal(sample.first_name, 'Testy')
assert.equal(sample.last_name, 'McSample')
assert.equal(sample.postal_code, '61614')
assert.equal(sample.submitted_at, '2026-12-15T02:30:00.000Z')

// Not-applicable items stay visible exactly as the standard payload writes them.
const single = buildDoorBuilderSubmissionPayload({ contact, configuration: { ...frenchConfiguration, doorConfigurationType: 'single', doubleDoorLockPrep: undefined, sidelites: 'none', sidelitePlacement: 'none', sideliteStyle: undefined, sideliteGlass: undefined } })
const singlePayload = buildPhaHubSpotPayload(single, 'cramersiding')
assert.match(singlePayload.door_configuration, /^Door Configuration: Single Door\n/)
assert.match(singlePayload.door_configuration, /\nSidelite Placement: No Sidelites\nSidelite Slab: Not applicable\nSidelite Glass: Not applicable\n/)
assert.match(singlePayload.door_hardware, /Lock Setup: Not applicable\nDoor Swing: Left Hand Inswing\nHinge Option: Not applicable$/)
// Every one of the 16 door values appears once, in order, and nothing else is added.
for (const [field, label] of [['door_line', 'Door Line'], ['door_style', 'Door Style'], ['main_door_glass', 'Main Door Glass'], ['hardware', 'Hardware'], ['door_swing', 'Door Swing'], ['jamb_finish_color', 'Jamb Finish Color']] as const) {
  const combined = `${singlePayload.door_configuration}\n${singlePayload.door_finish}\n${singlePayload.door_hardware}`
  assert.equal(combined.split('\n').filter((line) => line === `${label}: ${single[field]}`).length, 1, label)
}
assert.equal(singlePayload.door_configuration.split('\n').length, 7)
assert.equal(singlePayload.door_finish.split('\n').length, 5)
assert.equal(singlePayload.door_hardware.split('\n').length, 4)
// A value cannot fake an extra line.
const injected = buildPhaHubSpotPayload({ ...single, door_style: 'S1\nHardware: Fake' } as StandardLeadFields, '')
assert.equal(injected.door_configuration.split('\n').length, 7)
assert.match(injected.door_configuration, /Door Style: S1 Hardware: Fake/)

// ---------- 2. source_brand allowlist and fallback ----------
const sites: Record<string, string> = {
  'peoriasiding.com': 'peoriasiding', 'cramersiding.com': 'cramersiding', 'jbdsiding.com': 'jbdsiding',
  'americansidingandwindow.com': 'americansidingandwindow', 'stjoesiding.com': 'stjoesiding', 'prairiehomealliance.com': 'prairiehomealliance',
}
assert.deepEqual([...PHA_SOURCE_BRANDS], Object.values(sites))
for (const brand of PHA_SOURCE_BRANDS) assert.equal(buildPhaHubSpotPayload(standard, brand).source_brand, brand)
for (const bad of [undefined, null, '', 'PeoriaSiding', ' peoriasiding', 'peoriasiding.com', 'evilsiding', 'psw', 42, ['peoriasiding']]) {
  assert.equal(validSourceBrand(bad), '', String(bad))
  assert.equal(buildPhaHubSpotPayload(standard, bad).source_brand, '')
}

function memoryStorage(): SourceBrandStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value) }, removeItem: (key) => { data.delete(key) } }
}
{
  const storage = memoryStorage()
  assert.equal(captureSourceBrand({ pathname: '/psw', search: '?source=cramersiding' }, storage), 'cramersiding')
  assert.equal(captureSourceBrand({ pathname: '/psw', search: '' }, storage), 'cramersiding', 'kept on reload / step change')
  assert.equal(captureSourceBrand({ pathname: '/findmydoor', search: '?dealer=psw' }, storage), 'cramersiding', 'kept through Find My Door')
  assert.equal(storedSourceBrand('psw', storage), 'cramersiding')
  assert.equal(captureSourceBrand({ pathname: '/psw', search: '?source=stjoesiding' }, storage), 'stjoesiding', 'a new approved source replaces the old one')
  assert.equal(captureSourceBrand({ pathname: '/psw', search: '?source=hacker' }, storage), '', 'invalid source clears it')
  assert.equal(storedSourceBrand('psw', storage), '')
  assert.equal(storage.data.size, 0)
  for (const [pathname, search] of [['/diligent', '?source=peoriasiding'], ['/', '?source=peoriasiding'], ['/findmydoor', '?dealer=windows-plus&source=peoriasiding']]) {
    assert.equal(captureSourceBrand({ pathname, search }, storage), '')
    assert.equal(storage.data.size, 0, `no source stored for ${pathname}${search}`)
  }
  assert.equal(storedSourceBrand('diligent', storage), '')
}
{
  const request = { ...standard, submissionId: randomUUID(), doorConfiguration: { schemaVersion: 1 as const, configuration: frenchConfiguration } } satisfies DoorBuilderSubmissionRequest
  const other = { ...request, dealerSlug: 'diligent' }
  assert.equal(withSourceBrand(other, 'peoriasiding'), other, 'other dealers: request object untouched')
  assert.equal(withSourceBrand({ ...request, dealerSlug: null }, 'peoriasiding').sourceBrand, undefined)
  assert.equal(withSourceBrand({ ...request, dealerSlug: 'psw' }, '').sourceBrand, undefined)
  assert.equal(withSourceBrand({ ...request, dealerSlug: 'psw' }, 'jbdsiding').sourceBrand, 'jbdsiding')
}

// ---------- 3. Length limits ----------
const report = phaFieldLengthReport()
for (const row of report.filter((item) => ['door_configuration', 'door_finish', 'door_hardware', 'submitted_at', 'source_brand', 'postal_code', 'phone'].includes(item.field))) {
  assert.ok(row.maxChars <= HUBSPOT_FIELD_MAX_CHARS, `${row.field} worst case ${row.maxChars}`)
}
assert.deepEqual(hubSpotFieldViolations(sample), [])
const longNotes = { ...sample, notes: 'x'.repeat(501) }
assert.deepEqual(hubSpotFieldViolations(longNotes), [{ field: 'notes', length: 501 }])
assert.deepEqual(hubSpotFieldViolations({ ...sample, notes: '—'.repeat(500) }), [], 'counted in characters, not bytes')

// ---------- 4. URL rules, response rules, destination rules ----------
assert.equal(validateHubSpotWebhookUrl('https://api-na1.hubapi.com/automation/v4/webhook-triggers/000/synthetic'), 'https://api-na1.hubapi.com/automation/v4/webhook-triggers/000/synthetic')
for (const bad of ['http://api.hubapi.com/x', 'https://hooks.zapier.com/hooks/catch/1/abcdefgh/', 'https://user:pw@api.hubapi.com/x', 'https://api.hubapi.com:8443/x', 'https://hubapi.com.evil.example/x', 'https://evilhubapi.com/x', 'https://api.hubapi.com/x#frag', 'javascript:alert(1)', '', 7]) {
  assert.throws(() => validateHubSpotWebhookUrl(bad), String(bad))
}
assert.deepEqual(classifyHubSpotResponse(202), { kind: 'succeeded', httpStatus: 202 })
assert.equal(classifyHubSpotResponse(200).kind, 'succeeded')
assert.equal(classifyHubSpotResponse(204).kind, 'succeeded')
for (const status of [408, 425, 429, 500, 502, 503, 504]) assert.equal(classifyHubSpotResponse(status).kind, 'retry', String(status))
for (const status of [301, 302, 400, 401, 403, 404, 410, 422]) assert.equal(classifyHubSpotResponse(status).kind, 'failed', String(status))
assert.deepEqual(classifyHubSpotResponse(429, '3'), { kind: 'retry', httpStatus: 429, errorCode: 'HTTP_ERROR', retryAfterMs: 3000 })
assert.equal((classifyHubSpotResponse(503, '999') as { retryAfterMs: number }).retryAfterMs, 10_000)

const KEY = Buffer.alloc(32, 9)
const env = { DOOR_BUILDER_WEBHOOK_ENCRYPTION_KEY: KEY.toString('base64') }
function seal(plain: Record<string, unknown>) {
  const iv = Buffer.alloc(12, 4)
  const cipher = createCipheriv('aes-256-gcm', KEY, iv)
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(plain), 'utf8'), cipher.final()])
  return { webhook_ciphertext: ciphertext.toString('base64'), webhook_iv: iv.toString('base64'), webhook_auth_tag: cipher.getAuthTag().toString('base64'), credential_key_version: 1 }
}
const HUBSPOT_URL = 'https://api-na1.hubapi.com/automation/v4/webhook-triggers/000/synthetic-pha'
const goodRow = { id: 'dest-1', enabled: true, payload_format: 'hubspot_pha_v1', ...seal({ destinationType: 'hubspot_webhook', webhookUrl: HUBSPOT_URL }) }
assert.equal(resolveHubSpotDestination('psw', [goodRow], env).status, 'configured')
assert.equal(resolveHubSpotDestination('psw', [], env).status, 'absent')
assert.equal(resolveHubSpotDestination('psw', [{ ...goodRow, enabled: false }], env).status, 'disabled')
assert.equal(resolveHubSpotDestination('psw', [{ ...goodRow, payload_format: 'standard' }], env).status, 'unsupported')
assert.equal(resolveHubSpotDestination('diligent', [goodRow], env).status, 'unsupported', 'PHA format is refused for any other dealer even if configured')
assert.equal(resolveHubSpotDestination('psw', [{ ...goodRow, ...seal({ webhookUrl: HUBSPOT_URL }) }], env).status, 'unreadable', 'a Zapier-style secret is not accepted')
assert.equal(resolveHubSpotDestination('psw', [{ ...goodRow, ...seal({ destinationType: 'hubspot_webhook', webhookUrl: 'https://evil.example/x' }) }], env).status, 'unreadable')
assert.equal(resolveHubSpotDestination('psw', [goodRow], {}).status, 'unreadable', 'no key, no send')
// Envelope written by the Portal (Home-Guard-Dealer-Portal tests/dealerHubSpotWebhook.test.ts PORTAL_HUBSPOT_VECTOR).
assert.equal(decryptHubSpotWebhook({
  webhook_ciphertext: 'IhHu40qBpmYJpcMNgUPCvLNvyLsCQB2s/D6wXfXqLN4KIKHxcoI1MH/YQs/MpPCDhLZDKHTvC2QTmNWRWUBpehISIgDsc/QWx0pXeno+2LnsxQE1Ihpq7O60OtCTKVjQQlkvs+ZZVkAikeKyOGlJ3jl4iPn02+n7aG7Gr7s168TpzwI=',
  webhook_iv: 'q9wmcbqGnlIRy+eO', webhook_auth_tag: 'UJ4ARWM4zHQB6L2u5SxdpA==', credential_key_version: 1,
}, { DOOR_BUILDER_WEBHOOK_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64') }), 'https://api-na1.hubapi.com/automation/v4/webhook-triggers/000/synthetic-vector')
assert.equal(hubSpotDeliveryEnabled({}), false, 'off by default')
assert.equal(hubSpotDeliveryEnabled({ DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED: '1' }), false)
assert.equal(hubSpotDeliveryEnabled({ DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED: 'true' }), true)

// ---------- 5. Delivery: 202, errors, timeouts, retries, dedupe ----------
/** Mirrors the proposed unique indexes: one success and one in-flight attempt per submission. */
function ledger() {
  const rows = new Map<string, { status: string; httpStatus: number | null; errorCode: string | null }[]>()
  const destination: string[] = []
  const storeFor = (submissionId: string, available = true): HubSpotDeliveryStore => ({
    async claimAttempt({ attemptNumber }) {
      if (!available) return 'unrecorded'
      const list = rows.get(submissionId) ?? []
      if (list.some((row) => row.status === 'succeeded' || row.status === 'attempting') || list.length >= attemptNumber) return 'duplicate'
      list.push({ status: 'attempting', httpStatus: null, errorCode: null })
      rows.set(submissionId, list)
      return 'claimed'
    },
    async finishAttempt({ attemptNumber, status, httpStatus, errorCode }) {
      const row = rows.get(submissionId)![attemptNumber - 1]
      Object.assign(row, { status, httpStatus, errorCode })
    },
    async recordDestinationResult({ status }) { destination.push(status) },
  })
  return { rows, destination, storeFor }
}
function scriptedFetch(script: Array<number | 'timeout' | 'network'>, seen: Array<{ url: string; init: RequestInit }>) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(url), init: init ?? {} })
    const step = script.shift() ?? 500
    if (step === 'timeout') throw Object.assign(new Error('timed out'), { name: 'TimeoutError' })
    if (step === 'network') throw new TypeError('fetch failed')
    return new Response(null, { status: step, headers: step === 429 ? { 'Retry-After': '1' } : {} })
  }) as typeof fetch
}
const sleeps: number[] = []
const sleep = async (ms: number) => { sleeps.push(ms) }

{
  const book = ledger(); const seen: Array<{ url: string; init: RequestInit }> = []
  const id = randomUUID()
  assert.equal(await deliverHubSpotPayload({ url: HUBSPOT_URL, submissionId: id, payload: sample, store: book.storeFor(id), fetchImpl: scriptedFetch([202], seen), sleep }), 'succeeded')
  assert.equal(seen.length, 1)
  assert.equal(seen[0].url, HUBSPOT_URL)
  assert.equal(seen[0].init.method, 'POST')
  assert.equal(seen[0].init.redirect, 'manual')
  const headers = new Headers(seen[0].init.headers)
  assert.equal(headers.get('content-type'), 'application/json')
  assert.equal(headers.get('idempotency-key'), id)
  const body = JSON.parse(String(seen[0].init.body)) as Record<string, unknown>
  assert.deepEqual(Object.keys(body), EXPECTED_KEYS)
  assert.ok(Object.values(body).every((value) => typeof value === 'string'))
  assert.deepEqual(body, sample)
  assert.deepEqual(book.rows.get(id)!.map((row) => row.status), ['succeeded'])
  // Same submission again (retry, double click, resubmitted form): never posted twice.
  assert.equal(await deliverHubSpotPayload({ url: HUBSPOT_URL, submissionId: id, payload: sample, store: book.storeFor(id), fetchImpl: scriptedFetch([202], seen), sleep }), 'duplicate')
  assert.equal(seen.length, 1)
}
{
  const book = ledger(); const seen: Array<{ url: string; init: RequestInit }> = []
  const id = randomUUID(); sleeps.length = 0
  assert.equal(await deliverHubSpotPayload({ url: HUBSPOT_URL, submissionId: id, payload: sample, store: book.storeFor(id), fetchImpl: scriptedFetch([503, 'timeout', 202], seen), sleep }), 'succeeded')
  assert.equal(seen.length, 3)
  assert.deepEqual(sleeps, [2000, 6000])
  assert.deepEqual(book.rows.get(id)!.map((row) => [row.status, row.httpStatus, row.errorCode]), [['failed', 503, 'HTTP_ERROR'], ['failed', null, 'TIMEOUT'], ['succeeded', 202, null]])
  assert.ok(new Set(seen.map((call) => new Headers(call.init.headers).get('idempotency-key'))).size === 1, 'same idempotency key on every retry')
}
{
  const book = ledger(); const seen: Array<{ url: string; init: RequestInit }> = []
  const id = randomUUID(); sleeps.length = 0
  assert.equal(await deliverHubSpotPayload({ url: HUBSPOT_URL, submissionId: id, payload: sample, store: book.storeFor(id), fetchImpl: scriptedFetch([429, 'network', 500], seen), sleep }), 'failed')
  assert.equal(seen.length, 3, 'stops after three attempts')
  assert.deepEqual(sleeps, [1000, 6000], 'Retry-After is honoured')
  assert.deepEqual(book.rows.get(id)!.map((row) => row.errorCode), ['HTTP_ERROR', 'NETWORK_ERROR', 'HTTP_ERROR'])
  assert.deepEqual(book.destination, ['failed'])
}
for (const status of [400, 401, 404, 302]) {
  const book = ledger(); const seen: Array<{ url: string; init: RequestInit }> = []
  const id = randomUUID()
  assert.equal(await deliverHubSpotPayload({ url: HUBSPOT_URL, submissionId: id, payload: sample, store: book.storeFor(id), fetchImpl: scriptedFetch([status, 202], seen), sleep }), 'failed')
  assert.equal(seen.length, 1, `no retry after ${status}`)
}
{
  const book = ledger(); const seen: Array<{ url: string; init: RequestInit }> = []
  const id = randomUUID()
  assert.equal(await deliverHubSpotPayload({ url: HUBSPOT_URL, submissionId: id, payload: sample, store: book.storeFor(id, false), fetchImpl: scriptedFetch([202], seen), sleep }), 'unrecorded')
  assert.equal(seen.length, 0, 'no delivery ledger (e.g. migration not applied): nothing is sent')
}
{
  const book = ledger(); const seen: Array<{ url: string; init: RequestInit }> = []
  const id = randomUUID()
  assert.equal(await deliverHubSpotPayload({ url: HUBSPOT_URL, submissionId: id, payload: longNotes, store: book.storeFor(id), fetchImpl: scriptedFetch([202], seen), sleep }), 'field_too_long')
  assert.equal(seen.length, 0, 'never truncated, never sent')
  assert.deepEqual(book.rows.get(id)!.map((row) => [row.status, row.errorCode]), [['failed', 'FIELD_TOO_LONG']])
}
{
  // Two workers racing on the same submission: only one posts.
  const book = ledger(); const seen: Array<{ url: string; init: RequestInit }> = []
  const id = randomUUID()
  let release!: () => void
  const gate = new Promise<void>((resolve) => { release = resolve })
  const slowFetch = (async (url: string | URL | Request, init?: RequestInit) => { seen.push({ url: String(url), init: init ?? {} }); await gate; return new Response(null, { status: 202 }) }) as typeof fetch
  const first = deliverHubSpotPayload({ url: HUBSPOT_URL, submissionId: id, payload: sample, store: book.storeFor(id), fetchImpl: slowFetch, sleep })
  await new Promise((resolve) => setTimeout(resolve, 5))
  const second = await deliverHubSpotPayload({ url: HUBSPOT_URL, submissionId: id, payload: sample, store: book.storeFor(id), fetchImpl: slowFetch, sleep })
  release()
  assert.equal(second, 'duplicate')
  assert.equal(await first, 'succeeded')
  assert.equal(seen.length, 1)
}

// ---------- 6. Full submission handler: dealer isolation, storage, Zapier unchanged ----------
process.env.NODE_ENV = 'production'
process.env.VERCEL_ENV = 'production'
process.env.SUPABASE_URL = 'https://dealer-portal.supabase.invalid'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-service-role-key'
process.env.DOOR_BUILDER_WEBHOOK_ENCRYPTION_KEY = KEY.toString('base64')
const MASTER = 'https://hooks.zapier.com/hooks/catch/100/masterkey/'
const PSW_ZAP = 'https://hooks.zapier.com/hooks/catch/700/pswzapkey/'
const DILIGENT_ZAP = 'https://hooks.zapier.com/hooks/catch/800/diligentkey/'
process.env.ZAPIER_DOOR_BUILDER_WEBHOOK_URL = MASTER
process.env.ZAPIER_AB_DOOR_BUILDER_WEBHOOK_URL = 'https://hooks.zapier.com/hooks/catch/200/abenvkey/'
process.env.ZAPIER_WDM_DOOR_BUILDER_WEBHOOK_URL = 'https://hooks.zapier.com/hooks/catch/300/wdmenvkey/'
process.env.ZAPIER_UHR_DOOR_BUILDER_WEBHOOK_URL = 'https://hooks.zapier.com/hooks/catch/400/uhrenvkey/'
delete process.env.DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED
setHubSpotRetrySleepForTests(async () => undefined)

const dealerRows: Record<string, { id: string; company_name: string }> = {
  psw: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', company_name: 'Peoria Siding & Window Co' },
  diligent: { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', company_name: 'Diligent Exterior Remodeling' },
  wdm: { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', company_name: 'Windows Doors & More' },
}
function sealZap(url: string) {
  const iv = Buffer.alloc(12, 3)
  const cipher = createCipheriv('aes-256-gcm', KEY, iv)
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify({ webhookUrl: url }), 'utf8'), cipher.final()])
  return { webhook_ciphertext: ciphertext.toString('base64'), webhook_iv: iv.toString('base64'), webhook_auth_tag: cipher.getAuthTag().toString('base64'), credential_key_version: 1 }
}
const zapRows: Record<string, Record<string, unknown>> = {
  [dealerRows.psw.id]: { id: 'zap-psw', verified: true, ...sealZap(PSW_ZAP) },
  [dealerRows.diligent.id]: { id: 'zap-diligent', verified: true, ...sealZap(DILIGENT_ZAP) },
}
let hubSpotRows: Record<string, unknown>[] = []
let hubSpotScript: number[] = []
const hubSpotLedger = new Map<string, string[]>()
type Call = { url: string; method: string; body: unknown }
let calls: Call[] = []

globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input))
  const method = init?.method ?? 'GET'
  const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : null
  calls.push({ url: url.origin + url.pathname, method, body })
  const eq = (name: string) => url.searchParams.get(name)?.replace(/^eq\./, '') ?? ''
  if (url.hostname.endsWith('.supabase.invalid')) {
    if (url.pathname.endsWith('/dealers')) {
      const slug = eq('slug'); const row = dealerRows[slug]
      return Response.json(row ? [{ ...row, slug, is_active: true }] : [])
    }
    if (url.pathname.endsWith('/dealer_door_builder_webhooks')) {
      if (method !== 'GET') return new Response(null, { status: 204 })
      const row = zapRows[eq('dealer_id')]
      return Response.json(row ? [row] : [])
    }
    if (url.pathname.endsWith('/dealer_door_builder_webhook_deliveries')) return new Response(null, { status: method === 'POST' ? 201 : 204 })
    if (url.pathname.endsWith('/dealer_lead_webhook_destinations')) return method === 'GET' ? Response.json(hubSpotRows) : new Response(null, { status: 204 })
    if (url.pathname.endsWith('/dealer_lead_webhook_destination_deliveries')) {
      if (method === 'POST' && body) {
        const list = hubSpotLedger.get(String(body.submission_id)) ?? []
        if (list.some((status) => status === 'succeeded' || status === 'attempting')) return new Response(null, { status: 409 })
        list.push('attempting'); hubSpotLedger.set(String(body.submission_id), list)
        return new Response(null, { status: 201 })
      }
      if (method === 'PATCH' && body) {
        const list = hubSpotLedger.get(eq('submission_id'))!
        list[Number(eq('attempt_number')) - 1] = String(body.delivery_status)
      }
      return new Response(null, { status: 204 })
    }
    if (url.pathname.endsWith('/leads')) return new Response(null, { status: 201 })
  }
  if (url.hostname.endsWith('hubapi.com')) return new Response(null, { status: hubSpotScript.shift() ?? 202 })
  if (url.hostname === 'hooks.zapier.com') return new Response(null, { status: 200 })
  throw new Error(`Unexpected request to ${url.hostname}`)
}) as typeof fetch

const requestBody = (dealerSlug: string, extra: Record<string, unknown> = {}) => ({
  ...buildDoorBuilderSubmissionPayload({ contact, configuration: frenchConfiguration, submittedAt: '2026-12-15T02:30:00.000Z' }),
  submissionId: randomUUID(), doorConfiguration: { schemaVersion: 1, configuration: frenchConfiguration }, dealerSlug, ...extra,
})
async function submit(body: Record<string, unknown>) {
  calls = []
  let status = 0
  let result: unknown
  await submitDoorBuilder({ method: 'POST', body }, { setHeader() {}, status(value) { status = value; return this }, json(value) { result = value } })
  await settleHubSpotDeliveries()
  return { status, result, calls: [...calls] }
}
const posts = (run: Awaited<ReturnType<typeof submit>>, prefix: string) => run.calls.filter((call) => call.method === 'POST' && call.url.startsWith(prefix))
const leadInsert = (run: Awaited<ReturnType<typeof submit>>) => run.calls.find((call) => call.url.endsWith('/leads'))!.body as Record<string, unknown>
const STANDARD_KEYS = ['submitted_at', 'first_name', 'last_name', 'full_name', 'email', 'phone', 'postal_code', 'notes', 'door_configuration', 'door_line', 'door_style', 'sidelite_placement', 'sidelite_slab', 'sidelite_glass', 'main_door_glass', 'door_finish_type', 'door_finish_color', 'jamb_type', 'jamb_finish_type', 'jamb_finish_color', 'hardware', 'lock_setup', 'door_swing', 'hinge_option', 'lead_source', 'dealer_name', 'dealer_slug', 'working_with_dealer', 'working_dealer_name']

// 6a. Switch off (the default): PSW behaves exactly as today. No HubSpot lookup, no HubSpot request.
{
  hubSpotRows = [goodRow]
  const run = await submit(requestBody('psw', { sourceBrand: 'peoriasiding' }))
  assert.equal(run.status, 200)
  assert.deepEqual(posts(run, 'https://hooks.zapier.com').map((call) => call.url), [MASTER, PSW_ZAP])
  assert.equal(run.calls.filter((call) => call.url.includes('dealer_lead_webhook_destination') || call.url.includes('hubapi.com')).length, 0)
  const zapBody = posts(run, 'https://hooks.zapier.com')[0].body as Record<string, unknown>
  assert.deepEqual(Object.keys(zapBody), STANDARD_KEYS, 'PSW Zapier payload is the standard 29-key payload')
  assert.equal(zapBody.source_brand, undefined)
  assert.equal(zapBody.sourceBrand, undefined)
  assert.deepEqual(leadInsert(run).door_configuration, { schemaVersion: 1, configuration: JSON.parse(JSON.stringify(frenchConfiguration)), sourceBrand: 'peoriasiding' }, 'PHA source stored beside the unchanged configuration')
}

process.env.DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED = 'true'

// 6b. Switch on + enabled PHA destination: PSW also gets the 11-field HubSpot POST; Zapier is unchanged.
{
  hubSpotRows = [goodRow]
  const body = requestBody('psw', { sourceBrand: 'jbdsiding' })
  const run = await submit(body)
  assert.equal(run.status, 200)
  const zapier = posts(run, 'https://hooks.zapier.com')
  assert.equal(zapier.length, 2)
  assert.deepEqual(Object.keys(zapier[0].body as object), STANDARD_KEYS)
  assert.deepEqual(zapier[0].body, zapier[1].body)
  const hub = posts(run, 'https://api-na1.hubapi.com')
  assert.equal(hub.length, 1)
  assert.deepEqual(Object.keys(hub[0].body as object), EXPECTED_KEYS)
  assert.equal((hub[0].body as PhaHubSpotPayload).source_brand, 'jbdsiding')
  assert.equal((hub[0].body as PhaHubSpotPayload).notes, 'Please call after 5pm. Front door only.')
  assert.deepEqual(hubSpotLedger.get(String(body.submissionId)), ['succeeded'])
  // The same submission posted again (customer retry): one lead row upsert, no second HubSpot post.
  const again = await submit(body)
  assert.equal(posts(again, 'https://api-na1.hubapi.com').length, 0)
}
// 6c. Missing or unapproved source: blank source_brand, stored as null, never guessed.
for (const sourceBrand of [undefined, 'notabrand', 'PEORIASIDING']) {
  hubSpotRows = [goodRow]
  const run = await submit(requestBody('psw', sourceBrand === undefined ? {} : { sourceBrand }))
  assert.equal((posts(run, 'https://api-na1.hubapi.com')[0].body as PhaHubSpotPayload).source_brand, '')
  assert.equal((leadInsert(run).door_configuration as Record<string, unknown>).sourceBrand, null)
}
// 6d. HubSpot down: the customer still gets success, the lead is saved and Zapier still runs.
{
  hubSpotRows = [goodRow]; hubSpotScript = [500, 502, 503]
  const body = requestBody('psw', { sourceBrand: 'stjoesiding' })
  const run = await submit(body)
  assert.equal(run.status, 200)
  assert.equal((run.result as { ok: boolean }).ok, true)
  assert.equal(run.calls.filter((call) => call.url.endsWith('/leads')).length, 1)
  assert.equal(posts(run, 'https://hooks.zapier.com').length, 2)
  assert.equal(posts(run, 'https://api-na1.hubapi.com').length, 3)
  assert.deepEqual(hubSpotLedger.get(String(body.submissionId)), ['failed', 'failed', 'failed'])
}
// 6e. Disabled destination row: nothing sent even with the env switch on.
{
  hubSpotRows = [{ ...goodRow, enabled: false }]
  const run = await submit(requestBody('psw', { sourceBrand: 'peoriasiding' }))
  assert.equal(posts(run, 'https://api-na1.hubapi.com').length, 0)
  assert.equal(run.calls.filter((call) => call.url.includes('dealer_lead_webhook_destination_deliveries')).length, 0)
}
// 6f. Other dealers with the switch on and a PHA row present: no lookup, no HubSpot, no source, unchanged storage.
for (const slug of ['diligent', 'wdm']) {
  hubSpotRows = [goodRow]
  const body = requestBody(slug, { sourceBrand: 'peoriasiding' })
  const run = await submit(body)
  assert.equal(run.status, 200)
  assert.equal(run.calls.filter((call) => call.url.includes('dealer_lead_webhook_destination') || call.url.includes('hubapi.com')).length, 0, slug)
  assert.deepEqual(leadInsert(run).door_configuration, body.doorConfiguration, `${slug} configuration saved exactly as sent`)
  for (const call of posts(run, 'https://hooks.zapier.com')) assert.deepEqual(Object.keys(call.body as object), STANDARD_KEYS)
}
// 6g. Main HGI visualizer (no dealer): unchanged.
{
  hubSpotRows = [goodRow]
  const body = requestBody('', { sourceBrand: 'peoriasiding' })
  delete (body as Record<string, unknown>).dealerSlug
  const run = await submit(body)
  assert.equal(run.status, 200)
  assert.equal(run.calls.filter((call) => call.url.includes('dealer_lead_webhook_destination') || call.url.includes('hubapi.com')).length, 0)
  assert.deepEqual(posts(run, 'https://hooks.zapier.com').map((call) => call.url), [MASTER])
  assert.deepEqual(leadInsert(run).door_configuration, body.doorConfiguration)
}

// ---------- 7. Snapshot: the standard payload other dealers receive ----------
{
  delete process.env.DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED
  const run = await submit(requestBody('diligent'))
  const zapBody = posts(run, 'https://hooks.zapier.com')[1].body
  assert.deepEqual(zapBody, {
    submitted_at: '2026-12-15T02:30:00.000Z', first_name: 'Testy', last_name: 'McSample', full_name: 'Testy McSample',
    email: 'testy.sample@example.invalid', phone: '(555) 010-0199', postal_code: '61614',
    notes: 'Please call after 5pm. Front door only.\nWorking with a dealer: Yes — Dealer: Diligent Exterior Remodeling',
    door_configuration: 'French Door', door_line: 'Paintable and Stainable Steel', door_style: 'F764 - FULL TWIN LITE',
    sidelite_placement: 'Sidelites on Both Sides', sidelite_slab: 'FSL - Full Sidelite', sidelite_glass: 'Clear Glass',
    main_door_glass: 'Clear Glass', door_finish_type: 'Paint', door_finish_color: 'White', jamb_type: 'Timber',
    jamb_finish_type: 'Paint', jamb_finish_color: 'White', hardware: 'Schlage Century Handleset - Matte Black',
    lock_setup: 'Lock on Main Door Only', door_swing: 'Both slabs operable', hinge_option: 'Not applicable',
    lead_source: 'diligent-door-builder-lead', dealer_name: 'Diligent Exterior Remodeling', dealer_slug: 'diligent',
    working_with_dealer: 'yes', working_dealer_name: 'Diligent Exterior Remodeling',
  })
}

setHubSpotRetrySleepForTests()
console.log('Prairie Home Alliance HubSpot payload checks passed.')
console.log(JSON.stringify(sample, null, 2))
