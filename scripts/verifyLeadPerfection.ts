import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { deliver, EUROTECH, EUROTECH_LP, mapLead, visitTracking } from '../server/leadPerfection'
import { CONTACT_CONSENT_WORDING, MARKETING_OPT_IN_ENABLED } from '../src/utils/contactConsent'
import { captureLeadTracking, leadTrackingFields, storedLeadTracking } from '../src/utils/leadTracking'

const env = { LP_ONLY_SUBMISSION_ID: 'd13fe431-0f98-4ea0-a969-965542d163f6', LP_DELIVERY_ENABLED: 'true', SUPABASE_URL: 'https://udbcnpjtwhmjzpjjhoph.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'mock' }
const lead = { dealer_id: EUROTECH, submission_id: 'd13fe431-0f98-4ea0-a969-965542d163f6', first_name: 'Alex', last_name: 'Example',
  phone: '(202) 555-0142', zip: '01234', email: 'alex@example.invalid', comments: 'Call Friday', door_configuration: { doorStyle: 'Oak', hardware: { finish: 'Black' } } }
const settings = { enabled: true, srs_id: 1, utm_content: 'synthetic', utm_term: 'fixture' } // stale dealer values must not be sent
const mapped = mapLead(lead)
assert.equal(mapped.srs_id, EUROTECH_LP.srs_id)
assert.equal(mapped.srs_id, 710)
assert.equal(Object.hasOwn(mapped, 'utm_content'), false)
assert.equal(Object.hasOwn(mapped, 'utm_term'), false)
assert.equal(mapped.phone1, '2025550142')
assert.equal(mapped.LogNumber, lead.submission_id)
assert.equal(mapped.zip, '01234')
assert.match(mapped.notes, /Call Friday[\s\S]*door style: Oak[\s\S]*finish: Black/)
assert.ok(mapLead({ ...lead, comments: 'a'.repeat(2100) }).Comments?.includes('Black'))
assert.throws(() => mapLead({ ...lead, comments: 'a'.repeat(10001) }))
assert.throws(() => mapLead({ ...lead, dealer_id: 'other-dealer' }))
assert.throws(() => mapLead({ ...lead, utm_content: 'x'.repeat(1001) }))
assert.throws(() => mapLead({ ...lead, utm_term: 'y'.repeat(1001) }))
const consentKeys = ['HasConsent', 'ConsentDate', 'ConsentCapturedID', 'ConsentLanguage', 'ConsentMethod', 'CallOptIn', 'CallOptInDate', 'TextOptIn', 'TextOptInDate', 'EmailOptIn', 'EmailOptInDate', 'ContactPreference']
for (const supplied of [undefined, true, false, 'agreed', 'I agree to be contacted about this door configuration.']) {
  const result = mapLead({ ...lead, contactConsent: supplied } as typeof lead)
  for (const key of consentKeys) assert.equal(Object.hasOwn(result, key), false, key)
}
const recordedOnTheDoor = mapLead({ ...lead, door_configuration: { ...lead.door_configuration, contactConsent: { accepted: true, wording: CONTACT_CONSENT_WORDING, recordedAt: '2026-12-16T20:00:00.000Z' } } })
for (const key of consentKeys) assert.equal(Object.hasOwn(recordedOnTheDoor, key), false)
assert.equal(recordedOnTheDoor.notes.includes(CONTACT_CONSENT_WORDING), false)
assert.equal(recordedOnTheDoor.notes.includes('accepted'), false)
assert.equal(MARKETING_OPT_IN_ENABLED, false)
const quoteForm = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
assert.match(quoteForm, /const \[contactConsent, setContactConsent\] = useState\(false\)/)
assert.match(quoteForm, /checked=\{contactConsent\}/)
assert.doesNotMatch(quoteForm, /className="consent"><input type="checkbox" defaultChecked/)
const none = mapLead(lead)
assert.equal(Object.hasOwn(none, 'utm_content'), false)
assert.equal(Object.hasOwn(none, 'utm_term'), false)
const contentOnly = mapLead({ ...lead, utm_content: ' spring ', utm_term: '   ' })
assert.equal(contentOnly.utm_content, 'spring')
assert.equal(Object.hasOwn(contentOnly, 'utm_term'), false)
const termOnly = mapLead({ ...lead, utm_term: 'oak door' })
assert.equal(termOnly.utm_term, 'oak door')
assert.equal(Object.hasOwn(termOnly, 'utm_content'), false)
const both = mapLead({ ...lead, utm_content: 'banner', utm_term: 'custom entry' })
assert.equal(both.utm_content, 'banner')
assert.equal(both.utm_term, 'custom entry')
assert.equal(both.srs_id, 710)
assert.deepEqual(visitTracking({ utm_content: 'banner', utm_term: '', contactConsent: true, HasConsent: true }), { utm_content: 'banner', utm_term: '' })
for (const patch of [{ phone: 'bad' }, { zip: '' }, { first_name: 'a'.repeat(26) }, { email: 'a'.repeat(101) }]) {
  assert.throws(() => mapLead({ ...lead, ...patch }))
}
// Check the complete serialized snapshot, including nested arrays and the final option.
const prefix = 'Customer comments: Call Friday\nDoor configuration:\nfinish:\n  1: White\n  2: '
const suffix = '\nhardware:\n  option: Satin nickel'
for (const length of [1999, 2000, 2001, 8000, 8001, 9999, 10000, 10001]) {
  const choice = 'x'.repeat(length - prefix.length - suffix.length)
  const input = { ...lead, door_configuration: { finish: ['White', choice], hardware: { option: 'Satin nickel' } } }
  if (length > 10000) { assert.throws(() => mapLead(input)); continue }
  const result = mapLead(input)
  assert.ok(result.notes.length <= 2000 && (result.Comments?.length ?? 0) <= 8000)
  const restored = length <= 2000 ? result.notes : length <= 8000 ? result.Comments : result.notes + result.Comments
  assert.equal(restored, prefix + choice + suffix)
}
const emoji = 'x'.repeat(1999 - prefix.length) + '🚪' + 'z'.repeat(6500)
const unicode = mapLead({ ...lead, door_configuration: { finish: ['White', emoji] } })
assert.ok(unicode.Comments?.startsWith('🚪'))
assert.equal(unicode.notes + unicode.Comments, prefix + emoji)
const forbidden = async (): Promise<Response> => { throw Error('unexpected network') }
assert.equal(await deliver(lead, 'euro-tech', {}, forbidden), 'disabled')
assert.equal(await deliver(lead, 'psw', env, forbidden), 'disabled')
assert.equal(await deliver({ ...lead, dealer_id: 'other' }, 'euro-tech', env, forbidden), 'disabled')
for (const [expected, reply, code] of [
  ['succeeded', { status: 'OK', message: 'lead added: 1234' }, 200],
  ['failed', { status: 'fail' }, 200], ['review', { status: 'ok', message: 'lead added: 1234' }, 200],
  ['review', { status: 'OK' }, 200], ['review', { status: 'OK', message: 'lead added: 1234' }, 500],
  ['review', 'timeout', 200], ['review', 'html', 200],
] as const) {
  let claimed = false, posts = 0, recorded = false
  const mock: typeof fetch = async (url, init) => {
    if (String(url).includes('/lp_settings?')) return Response.json([settings])
    if (String(url).endsWith('/lp_deliveries')) {
      const status = claimed ? 409 : 201
      claimed = true
      return new Response(null, { status })
    }
    if (init?.method === 'PATCH') {
      const row = JSON.parse(String(init.body))
      assert.equal(row.status, expected)
      assert.equal(row.lead_id, expected === 'succeeded' ? '1234' : null)
      recorded = true
      return new Response(null, { status: 204 })
    }
    assert.equal(url, 'https://lppost.leadperfection.com/g234/addlead')
    assert.equal(init?.redirect, 'error')
    assert.deepEqual(JSON.parse(String(init?.body)), mapped)
    posts++
    if (reply === 'timeout') throw Error('timeout')
    return reply === 'html' ? new Response('<html>') : Response.json(reply, { status: code })
  }
  assert.equal(await deliver(lead, 'euro-tech', env, mock), expected)
  assert.equal(await deliver(lead, 'euro-tech', env, mock), 'duplicate')
  assert.ok(recorded)
  assert.equal(posts, 1)
}
assert.equal(await deliver(lead, 'euro-tech', { ...env, LP_ONLY_SUBMISSION_ID: 'other' }, forbidden), 'disabled')

for (const id of [undefined, '', '*', 'not-a-uuid', 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa']) {
  assert.equal(await deliver(lead, 'euro-tech', { ...env, LP_ONLY_SUBMISSION_ID: id }, forbidden), 'disabled')
}
assert.equal(await deliver(lead, 'euro-tech', { ...env, LP_DELIVERY_ENABLED: 'false' }, forbidden), 'disabled')
assert.equal(await deliver(lead, 'euro-tech', env, async () => Response.json([{ ...settings, enabled: false }])), 'disabled')

{
  let posts = 0
  const tracked = { ...lead, utm_content: 'banner', utm_term: 'custom entry' }
  const mock: typeof fetch = async (url, init) => {
    if (String(url).includes('/lp_settings?')) return Response.json([settings])
    if (init?.method === 'PATCH') return new Response(null, { status: 204 })
    if (String(url).endsWith('/lp_deliveries')) return new Response(null, { status: posts ? 409 : 201 })
    const body = JSON.parse(String(init?.body))
    assert.equal(body.srs_id, 710)
    assert.equal(body.utm_content, 'banner')
    assert.equal(body.utm_term, 'custom entry')
    assert.equal(body.utm_content === 'synthetic', false)
    for (const key of consentKeys) assert.equal(Object.hasOwn(body, key), false)
    posts++
    return Response.json({ status: 'OK', message: 'lead added: 1234' })
  }
  assert.equal(await deliver(tracked, 'euro-tech', env, mock), 'succeeded')
  assert.equal(await deliver({ ...tracked, contactConsent: true } as typeof tracked, 'euro-tech', env, mock), 'duplicate')
  assert.equal(posts, 1)
}

function memoryStore() {
  const data = new Map<string, string>()
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) }, removeItem: (key: string) => { data.delete(key) } }
}
const remembered = memoryStore()
assert.deepEqual(captureLeadTracking({ pathname: '/euro-tech', search: '' }, remembered), {})
captureLeadTracking({ pathname: '/euro-tech', search: '?utm_content=banner' }, remembered)
assert.deepEqual(storedLeadTracking('euro-tech', remembered), { utm_content: 'banner' })
captureLeadTracking({ pathname: '/euro-tech', search: '?utm_term=custom%20entry' }, remembered)
assert.deepEqual(storedLeadTracking('euro-tech', remembered), { utm_content: 'banner', utm_term: 'custom entry' })
captureLeadTracking({ pathname: '/euro-tech', search: '?utm_content=&utm_term=%20' }, remembered)
assert.deepEqual(storedLeadTracking('euro-tech', remembered), { utm_content: 'banner', utm_term: 'custom entry' })
assert.deepEqual(captureLeadTracking({ pathname: '/psw', search: '?utm_content=nope&utm_term=nope' }, remembered), {})
assert.deepEqual(storedLeadTracking('psw', remembered), {})
assert.deepEqual(leadTrackingFields('psw', { utm_content: 'nope', utm_term: 'nope' }), {})
assert.deepEqual(leadTrackingFields('wdm'), {})
const embed = memoryStore()
captureLeadTracking({ pathname: '/findmydoor', search: '?dealer=euro-tech&utm_content=embed&utm_term=finder' }, embed)
assert.deepEqual(leadTrackingFields('euro-tech', storedLeadTracking('euro-tech', embed)), { utm_content: 'embed', utm_term: 'finder' })

// Exercise the actual submission handler with every network boundary mocked.
const { default: submit } = await import('../api/submit-door-builder')
Object.assign(process.env, env, { NODE_ENV: 'production', VERCEL_ENV: 'production',
  ZAPIER_DOOR_BUILDER_WEBHOOK_URL: 'https://hooks.zapier.com/hooks/catch/1/mock/' })
let saved = false, lpCalls = 0, zapierCalls = 0, finalStatus = ''
globalThis.fetch = async (url, init) => {
  const path = new URL(String(url)).pathname
  if (path.endsWith('/dealers')) return Response.json([{ id: EUROTECH, slug: 'euro-tech', company_name: 'Euro-Tech', is_active: true }])
  if (path.endsWith('/dealer_door_builder_webhooks')) return Response.json([])
  if (path.endsWith('/leads')) {
    const rows = saved ? [] : [JSON.parse(String(init?.body))]
    const savedBody = JSON.parse(String(init?.body))
    assert.equal(Object.hasOwn(savedBody, 'utm_content'), false)
    assert.equal(Object.hasOwn(savedBody, 'utm_term'), false)
    assert.equal(Object.hasOwn(savedBody, 'srs_id'), false)
    assert.equal(Object.hasOwn(savedBody, 'HasConsent'), false)
    assert.equal(Object.hasOwn(savedBody.door_configuration, 'contactConsent'), false)
    saved = true
    return Response.json(rows, { status: 201 })
  }
  if (path.endsWith('/lp_settings')) return Response.json([settings])
  if (path.endsWith('/lp_deliveries')) {
    if (init?.method === 'PATCH') finalStatus = JSON.parse(String(init.body)).status
    return new Response(null, { status: 201 })
  }
  if (path === '/g234/addlead') {
    assert.ok(saved)
    lpCalls++
    throw Error('timeout')
  }
  if (path.startsWith('/hooks/catch/')) {
    zapierCalls++
    return new Response(null, { status: 200 })
  }
  throw Error('Unexpected request')
}
for (let i = 0; i < 2; i++) {
  let status = 0
  await submit({ method: 'POST', body: { submissionId: lead.submission_id, dealerSlug: 'euro-tech',
    full_name: 'Alex Example', email: lead.email, phone: lead.phone, postal_code: lead.zip,
    doorConfiguration: { schemaVersion: 1, configuration: { finish: { id: 'paint-white', finishType: 'paint' } } },
  } }, { setHeader() {}, status(value) { status = value; return this }, json() {} })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(status, 200)
}
assert.equal(finalStatus, 'review')
assert.equal(lpCalls, 1)
assert.equal(zapierCalls, 2)

const trackedId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
process.env.LP_ONLY_SUBMISSION_ID = trackedId
let trackedPosts = 0
let otherPosts = 0
let trackedZapier = ''
let otherSaved = ''
let eurotechConsent: { accepted?: boolean; wording?: string; recordedAt?: string } | null = null
const savedLeads: { id: string; door: { contactConsent?: { accepted: boolean; wording: string; recordedAt: string }; schemaVersion?: number; configuration?: object } }[] = []
globalThis.fetch = async (url, init) => {
  const path = new URL(String(url)).pathname
  const requestBody = init?.body ? JSON.parse(String(init.body)) : {}
  if (path.endsWith('/dealers')) {
    const slug = new URL(String(url)).searchParams.get('slug')?.replace(/^eq\./, '')
    if (slug === 'psw') return Response.json([{ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', slug: 'psw', company_name: 'Prairie Home Alliance', is_active: true }])
    return Response.json([{ id: EUROTECH, slug: 'euro-tech', company_name: 'Euro-Tech', is_active: true }])
  }
  if (path.endsWith('/dealer_door_builder_webhooks')) return Response.json([])
  if (path.endsWith('/leads')) {
    assert.equal(Object.hasOwn(requestBody, 'utm_content'), false)
    assert.equal(Object.hasOwn(requestBody, 'utm_term'), false)
    assert.equal(Object.hasOwn(requestBody, 'srs_id'), false)
    assert.equal(Object.hasOwn(requestBody, 'HasConsent'), false)
    assert.equal(Object.hasOwn(requestBody, 'contactConsent'), false)
    if (requestBody.dealer_id === EUROTECH) {
      savedLeads.push({ id: requestBody.submission_id, door: requestBody.door_configuration })
      eurotechConsent = requestBody.door_configuration.contactConsent ?? null
    }
    if (requestBody.dealer_id !== EUROTECH) otherSaved = JSON.stringify(requestBody)
    return Response.json([requestBody], { status: 201 })
  }
  if (path.endsWith('/lp_settings')) return Response.json([settings])
  if (path.endsWith('/lp_deliveries')) return new Response(null, { status: init?.method === 'PATCH' ? 204 : 201 })
  if (path === '/g234/addlead') {
    assert.equal(requestBody.srs_id, 710)
    assert.equal(requestBody.utm_content, 'banner')
    assert.equal(requestBody.utm_term, 'custom entry')
    assert.equal(requestBody.utm_content === settings.utm_content, false)
    for (const key of consentKeys) assert.equal(Object.hasOwn(requestBody, key), false)
    assert.equal(String(requestBody.notes).includes(CONTACT_CONSENT_WORDING), false)
    assert.equal(String(requestBody.notes).includes('accepted'), false)
    trackedPosts++
    return Response.json({ status: 'OK', message: 'lead added: 7100' })
  }
  if (path.startsWith('/hooks/catch/')) {
    if (requestBody.dealer_slug === 'psw') {
      otherPosts++
      assert.equal(Object.hasOwn(requestBody, 'utm_content'), false)
      assert.equal(Object.hasOwn(requestBody, 'srs_id'), false)
    } else trackedZapier = JSON.stringify(requestBody)
    return new Response(null, { status: 200 })
  }
  throw Error('Unexpected request ' + path)
}
const quote = {
  full_name: 'Alex Example', email: lead.email, phone: lead.phone, postal_code: lead.zip,
  utm_content: 'banner', utm_term: 'custom entry', contactConsent: true, HasConsent: true,
  doorConfiguration: { schemaVersion: 1, configuration: { finish: { id: 'paint-white', finishType: 'paint' } } },
}
let trackedStatus = 0
await submit({ method: 'POST', body: { ...quote, submissionId: trackedId, dealerSlug: 'euro-tech' } }, { setHeader() {}, status(value) { trackedStatus = value; return this }, json() {} })
await new Promise(resolve => setImmediate(resolve))
assert.equal(trackedStatus, 200)
assert.equal(trackedPosts, 1)
assert.equal(eurotechConsent?.accepted, true)
assert.equal(eurotechConsent?.wording, CONTACT_CONSENT_WORDING)
assert.match(eurotechConsent?.recordedAt ?? '', /^\d{4}-\d{2}-\d{2}T/)
assert.equal(JSON.parse(trackedZapier).dealer_slug, 'euro-tech')
assert.equal(Object.hasOwn(JSON.parse(trackedZapier), 'utm_content'), false)
assert.equal(Object.hasOwn(JSON.parse(trackedZapier), 'contactConsent'), false)
const uncheckedId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
process.env.LP_ONLY_SUBMISSION_ID = uncheckedId
let uncheckedStatus = 0
await submit({ method: 'POST', body: { ...quote, contactConsent: false, submissionId: uncheckedId, dealerSlug: 'euro-tech' } }, { setHeader() {}, status(value) { uncheckedStatus = value; return this }, json() {} })
await new Promise(resolve => setImmediate(resolve))
assert.equal(uncheckedStatus, 200)
assert.equal(trackedPosts, 2)
assert.equal(eurotechConsent?.accepted, false)
assert.equal(eurotechConsent?.wording, CONTACT_CONSENT_WORDING)
function savedConsent(id: string) {
  const door = savedLeads.findLast(row => row.id === id)?.door
  assert.ok(door)
  return door
}
function assertStoredConsent(id: string, accepted: boolean) {
  const door = savedConsent(id)
  const record = door.contactConsent
  assert.ok(record)
  assert.deepEqual(Object.keys(record).sort(), ['accepted', 'recordedAt', 'wording'])
  assert.equal(record.accepted, accepted)
  assert.equal(record.wording, CONTACT_CONSENT_WORDING)
  assert.equal(Number.isNaN(Date.parse(record.recordedAt)), false)
  assert.equal(door.schemaVersion, 1)
  assert.ok(door.configuration)
}
assertStoredConsent(trackedId, true)
assertStoredConsent(uncheckedId, false)
const absentId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
let absentStatus = 0
await submit({ method: 'POST', body: { full_name: 'Alex Example', email: lead.email, phone: lead.phone, postal_code: lead.zip, HasConsent: true, doorConfiguration: quote.doorConfiguration, submissionId: absentId, dealerSlug: 'euro-tech' } }, { setHeader() {}, status(value) { absentStatus = value; return this }, json() {} })
await new Promise(resolve => setImmediate(resolve))
assert.equal(absentStatus, 200)
const absentDoor = savedConsent(absentId)
assert.equal(Object.hasOwn(absentDoor, 'contactConsent'), false)
assert.equal(absentDoor.schemaVersion, 1)
assert.equal(trackedPosts, 2)
const postsWhileOff = trackedPosts
process.env.LP_DELIVERY_ENABLED = 'false'
let blockedStatus = 0
await submit({ method: 'POST', body: { ...quote, contactConsent: true, submissionId: uncheckedId, dealerSlug: 'euro-tech' } }, { setHeader() {}, status(value) { blockedStatus = value; return this }, json() {} })
await new Promise(resolve => setImmediate(resolve))
delete process.env.LP_DELIVERY_ENABLED
let missingFlagStatus = 0
await submit({ method: 'POST', body: { ...quote, contactConsent: false, submissionId: uncheckedId, dealerSlug: 'euro-tech' } }, { setHeader() {}, status(value) { missingFlagStatus = value; return this }, json() {} })
await new Promise(resolve => setImmediate(resolve))
process.env.LP_DELIVERY_ENABLED = 'true'
assert.equal(blockedStatus, 200)
assert.equal(missingFlagStatus, 200)
assert.equal(trackedPosts, postsWhileOff)
let otherStatus = 0
await submit({ method: 'POST', body: { ...quote, submissionId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', dealerSlug: 'psw' } }, { setHeader() {}, status(value) { otherStatus = value; return this }, json() {} })
await new Promise(resolve => setImmediate(resolve))
assert.equal(otherStatus, 200)
assert.equal(trackedPosts, postsWhileOff)
assert.equal(otherPosts, 1)
assert.equal(otherSaved.includes('utm_content'), false)
assert.equal(otherSaved.includes('710'), false)

console.log('Mock LP and submission checks passed')
