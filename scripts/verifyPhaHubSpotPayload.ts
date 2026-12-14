import assert from 'node:assert/strict'
import { createCipheriv, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import submitDoorBuilder, { settleHubSpotDeliveries } from '../api/submit-door-builder'
import {
  classifyHubSpotResponse, decryptHubSpotWebhook, deliverHubSpotPayload, HUBSPOT_BACKOFF_MS, HUBSPOT_MAX_ATTEMPTS, HUBSPOT_RETRY_BUDGET_MS, hubSpotDeliveryEnabled, resolveHubSpotDestination, setHubSpotRetrySleepForTests,
  setHubSpotTransportForTests, validateHubSpotWebhookUrl, type HubSpotDeliveryStore,
} from '../server/dealerHubSpotWebhook'
import { classifyTransportResult, MAX_RETRY_AFTER_MS, retryAfterMs, type PostWebhookInput, type TransportResult } from '../server/safeWebhookTransport'
import { customerEmailTooLong, customerNameTooLong, customerNotesLimit, customerNotesTooLong, EMAIL_TOO_LONG_MESSAGE, fitGeneratedNote, NAME_TOO_LONG_MESSAGE, NOTES_TOO_LONG_MESSAGE, pswContactLengthError, PSW_EMAIL_MAX_CHARS, PSW_NAME_MAX_CHARS, PSW_NOTES_MAX_CHARS } from '../src/utils/customerNotes'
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
// No host allowlist: the real endpoint is not known yet, so any public HTTPS host passes (full rules: scripts/verifySafeWebhookTransport.ts).
assert.equal(validateHubSpotWebhookUrl('https://hooks.zapier.com/hooks/catch/1/abcdefgh/'), 'https://hooks.zapier.com/hooks/catch/1/abcdefgh/')
assert.equal(validateHubSpotWebhookUrl('https://webhooks.some-crm.io/in/xyz'), 'https://webhooks.some-crm.io/in/xyz')
for (const bad of ['http://api.hubapi.com/x', 'https://user:pw@api.hubapi.com/x', 'https://api.hubapi.com:8443/x', 'https://127.0.0.1/x', 'https://localhost/x', 'https://169.254.169.254/x', 'https://[::1]/x', 'https://api.hubapi.com/x#frag', 'javascript:alert(1)', '', 7]) {
  assert.throws(() => validateHubSpotWebhookUrl(bad), String(bad))
}
// Retry table (HTTP part). 2xx accepted; 429 retried; 5xx/408/425 need review; redirects and other 4xx failed.
assert.deepEqual(classifyHubSpotResponse(202), { kind: 'succeeded', httpStatus: 202, errorCode: null })
assert.equal(classifyHubSpotResponse(200).kind, 'succeeded')
assert.equal(classifyHubSpotResponse(204).kind, 'succeeded')
for (const status of [408, 425, 500, 502, 503, 504]) assert.equal(classifyHubSpotResponse(status).kind, 'needs_review', String(status))
for (const status of [301, 302, 307, 400, 401, 403, 404, 410, 422]) assert.equal(classifyHubSpotResponse(status).kind, 'failed', String(status))
assert.deepEqual(classifyHubSpotResponse(429, '3'), { kind: 'retry', httpStatus: 429, errorCode: 'RATE_LIMITED', retryAfterMs: 3000 })
assert.equal((classifyHubSpotResponse(429, '999') as { retryAfterMs: number }).retryAfterMs, 10_000)
// Transport part: only "never sent" is retried; anything that may have reached HubSpot needs review.
for (const code of ['DNS_ERROR', 'CONNECT_ERROR', 'CONNECT_TIMEOUT'] as const) assert.equal(classifyTransportResult({ kind: 'not_sent', code }).kind, 'retry', code)
for (const code of ['TLS_ERROR', 'BLOCKED_ADDRESS', 'HOST_MISMATCH', 'INVALID_URL'] as const) assert.equal(classifyTransportResult({ kind: 'not_sent', code }).kind, 'failed', code)
for (const code of ['TIMEOUT', 'CONNECTION_RESET', 'NETWORK_ERROR'] as const) assert.equal(classifyTransportResult({ kind: 'ambiguous', code }).kind, 'needs_review', code)

const KEY = Buffer.alloc(32, 9)
const env = { DOOR_BUILDER_WEBHOOK_ENCRYPTION_KEY: KEY.toString('base64') }
function seal(plain: Record<string, unknown>) {
  const iv = Buffer.alloc(12, 4)
  const cipher = createCipheriv('aes-256-gcm', KEY, iv)
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(plain), 'utf8'), cipher.final()])
  return { webhook_ciphertext: ciphertext.toString('base64'), webhook_iv: iv.toString('base64'), webhook_auth_tag: cipher.getAuthTag().toString('base64'), credential_key_version: 1 }
}
const HUBSPOT_URL = 'https://api-na1.hubapi.com/automation/v4/webhook-triggers/000/synthetic-pha'
const HUBSPOT_HOST = 'api-na1.hubapi.com'
const goodRow = { id: 'dest-1', enabled: true, payload_format: 'hubspot_pha_v1', webhook_host: HUBSPOT_HOST, ...seal({ destinationType: 'hubspot_webhook', webhookUrl: HUBSPOT_URL }) }
assert.equal(resolveHubSpotDestination('psw', [goodRow], env).status, 'configured')
assert.equal(resolveHubSpotDestination('psw', [], env).status, 'absent')
assert.equal(resolveHubSpotDestination('psw', [{ ...goodRow, enabled: false }], env).status, 'disabled')
assert.equal(resolveHubSpotDestination('psw', [{ ...goodRow, payload_format: 'standard' }], env).status, 'unsupported')
assert.equal(resolveHubSpotDestination('diligent', [goodRow], env).status, 'unsupported', 'PHA format is refused for any other dealer even if configured')
assert.equal(resolveHubSpotDestination('psw', [{ ...goodRow, ...seal({ webhookUrl: HUBSPOT_URL }) }], env).status, 'unreadable', 'a Zapier-style secret is not accepted')
assert.equal(resolveHubSpotDestination('psw', [{ ...goodRow, ...seal({ destinationType: 'hubspot_webhook', webhookUrl: 'https://evil.example/x' }) }], env).status, 'unreadable')
assert.equal(resolveHubSpotDestination('psw', [goodRow], {}).status, 'unreadable', 'no key, no send')
assert.equal(resolveHubSpotDestination('psw', [{ ...goodRow, webhook_host: 'other.example-crm.com' }], env).status, 'unreadable', 'host must equal the pinned host')
assert.equal(resolveHubSpotDestination('psw', [{ ...goodRow, webhook_host: undefined }], env).status, 'unreadable', 'no pinned host, no send')
assert.equal(resolveHubSpotDestination('psw', [{ ...goodRow, webhook_host: 'webhooks.some-crm.io', ...seal({ destinationType: 'hubspot_webhook', webhookUrl: 'https://webhooks.some-crm.io/in/1' }) }], env).status, 'configured', 'any public host once pinned')
// Envelope written by the Portal (Home-Guard-Dealer-Portal tests/dealerHubSpotWebhook.test.ts PORTAL_HUBSPOT_VECTOR).
assert.equal(decryptHubSpotWebhook({
  webhook_ciphertext: 'IhHu40qBpmYJpcMNgUPCvLNvyLsCQB2s/D6wXfXqLN4KIKHxcoI1MH/YQs/MpPCDhLZDKHTvC2QTmNWRWUBpehISIgDsc/QWx0pXeno+2LnsxQE1Ihpq7O60OtCTKVjQQlkvs+ZZVkAikeKyOGlJ3jl4iPn02+n7aG7Gr7s168TpzwI=',
  webhook_iv: 'q9wmcbqGnlIRy+eO', webhook_auth_tag: 'UJ4ARWM4zHQB6L2u5SxdpA==', credential_key_version: 1,
}, { DOOR_BUILDER_WEBHOOK_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64') }), 'https://api-na1.hubapi.com/automation/v4/webhook-triggers/000/synthetic-vector')
assert.equal(hubSpotDeliveryEnabled({}), false, 'off by default')
assert.equal(hubSpotDeliveryEnabled({ DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED: '1' }), false)
assert.equal(hubSpotDeliveryEnabled({ DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED: 'true' }), true)

// ---------- 5. Delivery: 202, errors, timeouts, retries, dedupe ----------
/** Mirrors the proposed unique indexes: one success and one in-flight attempt per submission, attempt numbers once. */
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
type Step = number | TransportResult | Error
function scriptedPost(script: Step[], seen: PostWebhookInput[]) {
  return async (input: PostWebhookInput): Promise<TransportResult> => {
    seen.push(input)
    const step = script.shift() ?? 202
    if (step instanceof Error) throw step
    if (typeof step === 'number') return { kind: 'response', status: step, retryAfter: step === 429 ? '1' : null }
    return step
  }
}
const sleeps: number[] = []
const sleep = async (ms: number) => { sleeps.push(ms) }
const deliver = (id: string, book: ReturnType<typeof ledger>, script: Step[], seen: PostWebhookInput[], extra: Partial<Parameters<typeof deliverHubSpotPayload>[0]> = {}) =>
  deliverHubSpotPayload({ url: HUBSPOT_URL, pinnedHost: HUBSPOT_HOST, submissionId: id, payload: sample, store: book.storeFor(id), post: scriptedPost(script, seen), sleep, ...extra })

{
  const book = ledger(); const seen: PostWebhookInput[] = []
  const id = randomUUID()
  assert.equal(await deliver(id, book, [202], seen), 'succeeded')
  assert.equal(seen.length, 1)
  assert.equal(seen[0].url, HUBSPOT_URL)
  assert.equal(seen[0].pinnedHost, HUBSPOT_HOST)
  assert.equal(seen[0].headers['Content-Type'], 'application/json')
  assert.equal(seen[0].headers['Idempotency-Key'], id)
  const body = JSON.parse(seen[0].body) as Record<string, unknown>
  assert.deepEqual(Object.keys(body), EXPECTED_KEYS, 'exactly the 11 keys: the submission ID is NOT added to the body (it would make 12)')
  assert.ok(Object.values(body).every((value) => typeof value === 'string'))
  assert.deepEqual(body, sample)
  assert.deepEqual(book.rows.get(id)!.map((row) => row.status), ['succeeded'])
  // Same submission again (retry, double click, resubmitted form): never posted twice.
  assert.equal(await deliver(id, book, [202], seen), 'duplicate')
  assert.equal(seen.length, 1)
}
// Accepted-then-timeout and every other "may have arrived" outcome: one request, needs_review, no automatic retry.
for (const step of [
  { kind: 'ambiguous', code: 'TIMEOUT' }, { kind: 'ambiguous', code: 'CONNECTION_RESET' }, { kind: 'ambiguous', code: 'NETWORK_ERROR' },
  500, 502, 503, 504, 408, 425, new Error('sender threw'),
] as Step[]) {
  const book = ledger(); const seen: PostWebhookInput[] = []
  const id = randomUUID()
  assert.equal(await deliver(id, book, [step, 202, 202], seen), 'needs_review', JSON.stringify(step instanceof Error ? step.message : step))
  assert.equal(seen.length, 1, 'never retried automatically')
  assert.deepEqual(book.rows.get(id)!.map((row) => row.status), ['needs_review'])
  assert.deepEqual(book.destination, ['needs_review'])
  // A resubmitted form for the same lead cannot re-send it either (attempt 1 already recorded).
  assert.equal(await deliver(id, book, [202], seen), 'duplicate')
  assert.equal(seen.length, 1)
}
{
  // Never reached HubSpot (DNS failure, connection refused, connect timeout) then accepted: retried, same Idempotency-Key.
  const book = ledger(); const seen: PostWebhookInput[] = []
  const id = randomUUID(); sleeps.length = 0
  assert.equal(await deliver(id, book, [{ kind: 'not_sent', code: 'DNS_ERROR' }, { kind: 'not_sent', code: 'CONNECT_ERROR' }, 202], seen), 'succeeded')
  assert.equal(seen.length, 3)
  assert.deepEqual(sleeps, [2000, 6000])
  assert.deepEqual(book.rows.get(id)!.map((row) => [row.status, row.httpStatus, row.errorCode]), [['failed', null, 'DNS_ERROR'], ['failed', null, 'CONNECT_ERROR'], ['succeeded', 202, null]])
  assert.ok(new Set(seen.map((call) => call.headers['Idempotency-Key'])).size === 1, 'same idempotency key on every retry')
}
{
  // 429 is an explicit rejection: retried with Retry-After, at most three attempts in total, then failed (known not delivered).
  const book = ledger(); const seen: PostWebhookInput[] = []
  const id = randomUUID(); sleeps.length = 0
  assert.equal(await deliver(id, book, [429, { kind: 'not_sent', code: 'CONNECT_TIMEOUT' }, 429], seen), 'failed')
  assert.equal(seen.length, 3, 'stops after three attempts')
  assert.deepEqual(sleeps, [1000, 6000], 'Retry-After is honoured')
  assert.deepEqual(book.rows.get(id)!.map((row) => row.errorCode), ['RATE_LIMITED', 'CONNECT_TIMEOUT', 'RATE_LIMITED'])
  assert.deepEqual(book.destination, ['failed'])
}
{
  // A retry that then lands in "maybe arrived" stops there.
  const book = ledger(); const seen: PostWebhookInput[] = []
  const id = randomUUID()
  assert.equal(await deliver(id, book, [429, { kind: 'ambiguous', code: 'TIMEOUT' }, 202], seen), 'needs_review')
  assert.equal(seen.length, 2)
}
for (const step of [400, 401, 404, 302, { kind: 'not_sent', code: 'TLS_ERROR' }, { kind: 'not_sent', code: 'BLOCKED_ADDRESS' }, { kind: 'not_sent', code: 'HOST_MISMATCH' }] as Step[]) {
  const book = ledger(); const seen: PostWebhookInput[] = []
  const id = randomUUID()
  assert.equal(await deliver(id, book, [step, 202], seen), 'failed')
  assert.equal(seen.length, 1, `no retry after ${JSON.stringify(step)}`)
}
{
  const book = ledger(); const seen: PostWebhookInput[] = []
  const id = randomUUID()
  assert.equal(await deliver(id, book, [202], seen, { store: book.storeFor(id, false) }), 'unrecorded')
  assert.equal(seen.length, 0, 'no delivery ledger (e.g. migration not applied): nothing is sent')
}
{
  const book = ledger(); const seen: PostWebhookInput[] = []
  const id = randomUUID()
  assert.equal(await deliver(id, book, [202], seen, { payload: longNotes }), 'field_too_long')
  assert.equal(seen.length, 0, 'never truncated, never sent')
  assert.deepEqual(book.rows.get(id)!.map((row) => [row.status, row.errorCode]), [['failed', 'FIELD_TOO_LONG']])
}
{
  // Two workers racing on the same submission: only one posts.
  const book = ledger(); const seen: PostWebhookInput[] = []
  const id = randomUUID()
  let release!: () => void
  const gate = new Promise<void>((resolve) => { release = resolve })
  const slowPost = async (input: PostWebhookInput): Promise<TransportResult> => { seen.push(input); await gate; return { kind: 'response', status: 202, retryAfter: null } }
  const first = deliverHubSpotPayload({ url: HUBSPOT_URL, pinnedHost: HUBSPOT_HOST, submissionId: id, payload: sample, store: book.storeFor(id), post: slowPost, sleep })
  await new Promise((resolve) => setTimeout(resolve, 5))
  const second = await deliverHubSpotPayload({ url: HUBSPOT_URL, pinnedHost: HUBSPOT_HOST, submissionId: id, payload: sample, store: book.storeFor(id), post: slowPost, sleep })
  release()
  assert.equal(second, 'duplicate')
  assert.equal(await first, 'succeeded')
  assert.equal(seen.length, 1)
}


// ---------- 5b. HTTP 429 retries: bounded attempts, Retry-After honoured and capped, default back-off, time budget ----------
{
  assert.equal(HUBSPOT_MAX_ATTEMPTS, 3, 'at most 3 attempts in total')
  assert.equal(MAX_RETRY_AFTER_MS, 10_000, 'Retry-After wait capped at 10 s')
  assert.deepEqual([...HUBSPOT_BACKOFF_MS], [2000, 6000], 'default back-off when Retry-After is absent')
  assert.equal(retryAfterMs(null), null)
  assert.equal(retryAfterMs('soon'), null, 'unreadable Retry-After falls back to the default back-off')
  assert.equal(retryAfterMs('0'), 0)
  assert.equal(retryAfterMs('4'), 4000)
  assert.equal(retryAfterMs('3600'), 10_000)
  const nowMs = Date.parse('2026-12-15T00:00:00Z')
  assert.equal(retryAfterMs(new Date(nowMs + 5000).toUTCString(), nowMs), 5000, 'HTTP-date Retry-After')
  assert.equal(retryAfterMs(new Date(nowMs + 600_000).toUTCString(), nowMs), 10_000, 'HTTP-date Retry-After capped')
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as { functions: Record<string, { maxDuration: number }> }
  const maxDurationMs = vercel.functions['api/submit-door-builder.ts'].maxDuration * 1000
  assert.equal(maxDurationMs, 60_000)
  // Worst allowed background run: budget + one full attempt + one ledger claim timeout.
  assert.ok(HUBSPOT_RETRY_BUDGET_MS + 8_000 + 5_000 < maxDurationMs, 'retry budget fits inside maxDuration')

  type R429 = { status: number; retryAfter: string | null }
  const script429 = (steps: (R429 | number | TransportResult)[], seen: PostWebhookInput[], clock: { t: number }, perAttemptMs = 0) => async (input: PostWebhookInput): Promise<TransportResult> => {
    seen.push(input)
    clock.t += perAttemptMs
    const step = steps.shift() ?? 202
    if (typeof step === 'number') return { kind: 'response', status: step, retryAfter: null }
    if ('status' in step) return { kind: 'response', status: step.status, retryAfter: step.retryAfter }
    return step
  }
  const run429 = async (steps: (R429 | number | TransportResult)[], perAttemptMs = 0) => {
    const book = ledger(); const seen: PostWebhookInput[] = []
    const id = randomUUID()
    const clock = { t: 0 }
    const waited: number[] = []
    const result = await deliverHubSpotPayload({ url: HUBSPOT_URL, pinnedHost: HUBSPOT_HOST, submissionId: id, payload: sample, store: book.storeFor(id), post: script429([...steps], seen, clock, perAttemptMs), sleep: async (ms) => { waited.push(ms); clock.t += ms }, now: () => clock.t })
    return { result, posts: seen.length, waited, rows: book.rows.get(id)!.map((row) => row.status) }
  }
  const r429 = (retryAfter: string | null): R429 => ({ status: 429, retryAfter })
  // Retry-After honoured (seconds), then accepted.
  assert.deepEqual(await run429([r429('4'), 202]), { result: 'succeeded', posts: 2, waited: [4000], rows: ['failed', 'succeeded'] })
  // Retry-After capped at 10 s.
  assert.deepEqual((await run429([r429('120'), 202])).waited, [10_000])
  // No Retry-After, or unreadable: default back-off 2 s then 6 s.
  assert.deepEqual((await run429([r429(null), r429(null), 202])).waited, [2000, 6000])
  assert.deepEqual((await run429([r429('later'), r429('later'), 202])).waited, [2000, 6000])
  // Always 429: exactly 3 attempts, then failed (never more).
  assert.deepEqual(await run429([r429('1'), r429('1'), r429('1'), 202]), { result: 'failed', posts: 3, waited: [1000, 1000], rows: ['failed', 'failed', 'failed'] })
  // Time budget: slow attempts use up the budget, so the next retry is not started; recorded failed.
  const slow = await run429([r429('10'), r429('10'), 202], 20_000)
  assert.deepEqual(slow, { result: 'failed', posts: 2, waited: [10_000], rows: ['failed', 'failed'] })
  const exhausted = await run429([r429(null), 202], 46_000)
  assert.deepEqual(exhausted, { result: 'failed', posts: 1, waited: [], rows: ['failed'] })
  // The same budget also bounds retries for "never sent" failures.
  const dnsSlow = await run429([{ kind: 'not_sent', code: 'DNS_ERROR' }, 202], 44_000)
  assert.equal(dnsSlow.result, 'failed')
  assert.equal(dnsSlow.posts, 1)
  // Ambiguous outcomes are never retried, even with budget left.
  for (const step of [{ kind: 'ambiguous', code: 'TIMEOUT' }, 503, 408] as (TransportResult | number)[]) {
    const amb = await run429([step, 202])
    assert.equal(amb.result, 'needs_review')
    assert.equal(amb.posts, 1)
  }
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
let hubSpotScript: Step[] = []
let hubSpotGate: Promise<void> | null = null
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
        if (list.some((status) => status === 'succeeded' || status === 'attempting') || list.length >= Number(body.attempt_number)) return new Response(null, { status: 409 })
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
  if (url.hostname.endsWith('hubapi.com')) throw new Error('HubSpot must go through the SSRF-safe transport, never fetch')
  if (url.hostname === 'hooks.zapier.com') return new Response(null, { status: 200 })
  throw new Error(`Unexpected request to ${url.hostname}`)
}) as typeof fetch

// HubSpot requests go through the transport hook (never the network). Recorded like fetch calls.
setHubSpotTransportForTests(async (input) => {
  calls.push({ url: input.url, method: 'POST', body: JSON.parse(input.body) })
  if (hubSpotGate) await hubSpotGate
  const step = hubSpotScript.shift() ?? 202
  if (step instanceof Error) throw step
  if (typeof step === 'number') return { kind: 'response', status: step, retryAfter: null }
  return step
})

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
// 6d. HubSpot 500 / timeout after sending / sender throws / connection reset: the customer still gets success,
// the lead is saved, master + PSW Zapier still run with the unchanged payload, and HubSpot is NOT retried.
for (const step of [500, { kind: 'ambiguous', code: 'TIMEOUT' }, { kind: 'ambiguous', code: 'CONNECTION_RESET' }, new Error('transport crashed')] as Step[]) {
  hubSpotRows = [goodRow]; hubSpotScript = [step, 202, 202]
  const body = requestBody('psw', { sourceBrand: 'stjoesiding' })
  const baseline = await (async () => { delete process.env.DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED; const r = await submit({ ...body, submissionId: randomUUID() }); process.env.DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED = 'true'; return r })()
  const run = await submit(body)
  assert.equal(run.status, 200)
  assert.deepEqual(run.result, baseline.result, 'customer response identical to HubSpot-off')
  assert.equal(run.calls.filter((call) => call.url.endsWith('/leads')).length, 1)
  assert.deepEqual({ ...leadInsert(run), submission_id: null }, { ...leadInsert(baseline), submission_id: null }, 'lead row identical to HubSpot-off')
  assert.deepEqual(posts(run, 'https://hooks.zapier.com').map((call) => [call.url, call.body]), posts(baseline, 'https://hooks.zapier.com').map((call) => [call.url, call.body]), 'master + PSW Zapier identical to HubSpot-off')
  assert.equal(posts(run, 'https://api-na1.hubapi.com').length, 1, 'no automatic retry')
  assert.deepEqual(hubSpotLedger.get(String(body.submissionId)), ['needs_review'])
  hubSpotScript = []
}
// 6d-2. The customer's response and Zapier never wait for HubSpot: the handler returns while HubSpot is still hanging.
{
  hubSpotRows = [goodRow]
  let release!: () => void
  hubSpotGate = new Promise<void>((resolve) => { release = resolve })
  calls = []
  let status = 0
  await submitDoorBuilder({ method: 'POST', body: requestBody('psw', { sourceBrand: 'cramersiding' }) }, { setHeader() {}, status(value) { status = value; return this }, json() {} })
  assert.equal(status, 200, 'responded while the HubSpot request is still open')
  assert.equal(posts({ status, result: null, calls }, 'https://hooks.zapier.com').length, 2, 'both Zapier copies already sent')
  release(); hubSpotGate = null
  await settleHubSpotDeliveries()
}
// 6d-3. HubSpot lookup / ledger outages: Supabase errors on the HubSpot tables never touch the lead, Zapier or the response.
{
  hubSpotRows = [goodRow]
  const original = globalThis.fetch
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input).includes('dealer_lead_webhook_destination')) throw new TypeError('supabase down')
    return original(input, init)
  }) as typeof fetch
  const run = await submit(requestBody('psw', { sourceBrand: 'americansidingandwindow' }))
  globalThis.fetch = original
  assert.equal(run.status, 200)
  assert.equal(run.calls.filter((call) => call.url.endsWith('/leads')).length, 1)
  assert.deepEqual(posts(run, 'https://hooks.zapier.com').map((call) => call.url), [MASTER, PSW_ZAP])
  assert.equal(posts(run, 'https://api-na1.hubapi.com').length, 0)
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

// ---------- 8. PSW customer notes: 500-character limit (client helpers + server), other dealers unlimited ----------
assert.equal(customerNotesLimit('psw'), PSW_NOTES_MAX_CHARS)
for (const slug of ['diligent', 'wdm', 'americas-best-windows-and-doors', '', null, undefined]) assert.equal(customerNotesLimit(slug), null, String(slug))
assert.equal(customerNotesTooLong('x'.repeat(500), 'psw'), false)
assert.equal(customerNotesTooLong('x'.repeat(501), 'psw'), true)
assert.equal(customerNotesTooLong(`  ${'x'.repeat(500)}  `, 'psw'), false, 'trimmed like the submitted notes')
assert.equal(customerNotesTooLong('😀'.repeat(500), 'psw'), false, 'characters, not UTF-16 units or bytes')
assert.equal(customerNotesTooLong('x'.repeat(50_000), 'diligent'), false)
assert.equal([...fitGeneratedNote('y'.repeat(800), 'psw')].length, 500)
assert.equal(fitGeneratedNote('y'.repeat(800), 'diligent').length, 800, 'Find My Door note untouched for other dealers')
{
  delete process.env.DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED
  const withNotes = (slug: string, notes: string) => {
    const body = requestBody(slug, slug === 'psw' ? { sourceBrand: 'peoriasiding' } : {})
    return { ...body, ...buildDoorBuilderSubmissionPayload({ contact: { ...contact, notes }, configuration: frenchConfiguration, submittedAt: '2026-12-15T02:30:00.000Z' }) }
  }
  const over = await submit(withNotes('psw', 'n'.repeat(501)))
  assert.equal(over.status, 400)
  assert.deepEqual(over.result, { error: NOTES_TOO_LONG_MESSAGE })
  assert.equal(over.calls.filter((call) => call.url.endsWith('/leads') || call.url.startsWith('https://hooks.zapier.com')).length, 0, 'nothing saved or sent')
  const exact = await submit(withNotes('psw', 'n'.repeat(500)))
  assert.equal(exact.status, 200, '500 characters plus the automatic dealer line is accepted')
  assert.match(String((posts(exact, 'https://hooks.zapier.com')[0].body as Record<string, unknown>).notes), /^n{500}\nWorking with a dealer: Yes/)
  for (const slug of ['diligent', 'wdm', '']) {
    const body = withNotes(slug, 'z'.repeat(5000))
    if (!slug) delete (body as Record<string, unknown>).dealerSlug
    const run = await submit(body)
    assert.equal(run.status, 200, `${slug || 'main'} notes stay unlimited`)
    assert.ok(String((posts(run, 'https://hooks.zapier.com')[0].body as Record<string, unknown>).notes).startsWith('z'.repeat(5000)))
  }
}


// ---------- 9. PSW customer name and email limits (client helpers + server), other dealers unlimited ----------
assert.equal(PSW_NAME_MAX_CHARS, 100)
assert.equal(PSW_EMAIL_MAX_CHARS, 254)
assert.equal(customerNameTooLong('a'.repeat(100), 'psw'), false)
assert.equal(customerNameTooLong('a'.repeat(101), 'psw'), true)
assert.equal(customerEmailTooLong(`${'a'.repeat(242)}@example.com`, 'psw'), false, '254 characters')
assert.equal(customerEmailTooLong(`${'a'.repeat(243)}@example.com`, 'psw'), true, '255 characters')
for (const slug of ['diligent', 'wdm', '', null]) {
  assert.equal(customerNameTooLong('a'.repeat(900), slug), false, String(slug))
  assert.equal(customerEmailTooLong(`${'a'.repeat(900)}@example.com`, slug), false, String(slug))
  assert.equal(pswContactLengthError({ full_name: 'a'.repeat(900), email: 'b'.repeat(900) }, slug), null, String(slug))
}
assert.equal(pswContactLengthError({ first_name: 'x'.repeat(101), full_name: 'Jo' }, 'psw'), NAME_TOO_LONG_MESSAGE, 'crafted first_name')
assert.equal(pswContactLengthError({ last_name: 'x'.repeat(101), full_name: 'Jo' }, 'psw'), NAME_TOO_LONG_MESSAGE, 'crafted last_name')
{
  process.env.DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED = 'true'
  hubSpotRows = [goodRow]
  const withContact = (slug: string, fullName: string, email: string, extra: Record<string, unknown> = {}) => {
    const body = requestBody(slug, slug === 'psw' ? { sourceBrand: 'peoriasiding' } : {})
    return { ...body, ...buildDoorBuilderSubmissionPayload({ contact: { ...contact, fullName, email }, configuration: frenchConfiguration, submittedAt: '2026-12-15T02:30:00.000Z' }), ...extra }
  }
  const nothingSavedOrSent = (run: Awaited<ReturnType<typeof submit>>) => run.calls.filter((call) => call.method === 'POST').length === 0
  const longName = await submit(withContact('psw', `${'A'.repeat(60)} ${'B'.repeat(60)}`, 'ok@example.invalid'))
  assert.equal(longName.status, 400)
  assert.deepEqual(longName.result, { error: NAME_TOO_LONG_MESSAGE })
  assert.ok(nothingSavedOrSent(longName), 'nothing saved or sent')
  const longEmail = await submit(withContact('psw', 'Testy McSample', `${'a'.repeat(250)}@example.invalid`))
  assert.equal(longEmail.status, 400)
  assert.deepEqual(longEmail.result, { error: EMAIL_TOO_LONG_MESSAGE })
  assert.ok(nothingSavedOrSent(longEmail), 'nothing saved or sent')
  const crafted = await submit(withContact('psw', 'Testy McSample', 'ok@example.invalid', { last_name: 'L'.repeat(101) }))
  assert.equal(crafted.status, 400, 'crafted last_name refused')
  assert.ok(nothingSavedOrSent(crafted))
  const okName = `${'A'.repeat(49)} ${'B'.repeat(50)}`
  const okEmail = `${'a'.repeat(238)}@example.invalid`
  assert.equal([...okName].length, 100)
  assert.equal([...okEmail].length, 254)
  const ok = await submit(withContact('psw', okName, okEmail))
  assert.equal(ok.status, 200, 'exactly at the limits is accepted')
  const hub = posts(ok, 'https://api-na1.hubapi.com')[0].body as PhaHubSpotPayload
  assert.equal(hub.first_name, 'A'.repeat(49))
  assert.equal(hub.last_name, 'B'.repeat(50))
  assert.equal(hub.email, okEmail)
  for (const slug of ['diligent', 'wdm', '']) {
    const body = withContact(slug, `${'A'.repeat(300)} ${'B'.repeat(300)}`, `${'a'.repeat(300)}@example.invalid`)
    if (!slug) delete (body as Record<string, unknown>).dealerSlug
    const run = await submit(body)
    assert.equal(run.status, 200, `${slug || 'main'} names and emails stay unlimited`)
    assert.equal((posts(run, 'https://hooks.zapier.com')[0].body as Record<string, unknown>).first_name, 'A'.repeat(300))
  }
}

setHubSpotRetrySleepForTests()
setHubSpotTransportForTests()
console.log('Prairie Home Alliance HubSpot payload checks passed.')
console.log(JSON.stringify(sample, null, 2))
