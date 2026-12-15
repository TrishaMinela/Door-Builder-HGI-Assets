import assert from 'node:assert/strict'
import { deliver, EUROTECH, mapLead } from '../server/leadPerfection'

const env = { LP_ONLY_SUBMISSION_ID: 'd13fe431-0f98-4ea0-a969-965542d163f6', LP_DELIVERY_ENABLED: 'true', SUPABASE_URL: 'https://udbcnpjtwhmjzpjjhoph.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'mock' }
const lead = { dealer_id: EUROTECH, submission_id: 'd13fe431-0f98-4ea0-a969-965542d163f6', first_name: 'Alex', last_name: 'Example',
  phone: '(202) 555-0142', zip: '01234', email: 'alex@example.invalid', comments: 'Call Friday', door_configuration: { doorStyle: 'Oak', hardware: { finish: 'Black' } } }
const settings = { enabled: true, srs_id: 1, utm_content: 'synthetic', utm_term: 'fixture' } // mock only
const mapped = mapLead(lead, settings)
assert.equal(mapped.phone1, '2025550142')
assert.equal(mapped.LogNumber, lead.submission_id)
assert.equal(mapped.zip, '01234')
assert.match(mapped.notes, /Call Friday[\s\S]*door style: Oak[\s\S]*finish: Black/)
assert.ok(mapLead({ ...lead, comments: 'a'.repeat(2100) }, settings).Comments?.includes('Black'))
assert.throws(() => mapLead({ ...lead, comments: 'a'.repeat(10001) }, settings))
for (const patch of [{ srs_id: 0 }, { srs_id: 1.5 }, { utm_term: '' }, { utm_content: ' ' }]) {
  assert.throws(() => mapLead(lead, { ...settings, ...patch }))
}
for (const patch of [{ phone: 'bad' }, { zip: '' }, { first_name: 'a'.repeat(26) }, { email: 'a'.repeat(101) }]) {
  assert.throws(() => mapLead({ ...lead, ...patch }, settings))
}
// Check the complete serialized snapshot, including nested arrays and the final option.
const prefix = 'Customer comments: Call Friday\nDoor configuration:\nfinish:\n  1: White\n  2: '
const suffix = '\nhardware:\n  option: Satin nickel'
for (const length of [1999, 2000, 2001, 8000, 8001, 9999, 10000, 10001]) {
  const choice = 'x'.repeat(length - prefix.length - suffix.length)
  const input = { ...lead, door_configuration: { finish: ['White', choice], hardware: { option: 'Satin nickel' } } }
  if (length > 10000) { assert.throws(() => mapLead(input, settings)); continue }
  const result = mapLead(input, settings)
  assert.ok(result.notes.length <= 2000 && (result.Comments?.length ?? 0) <= 8000)
  const restored = length <= 2000 ? result.notes : length <= 8000 ? result.Comments : result.notes + result.Comments
  assert.equal(restored, prefix + choice + suffix)
}
const emoji = 'x'.repeat(1999 - prefix.length) + '🚪' + 'z'.repeat(6500)
const unicode = mapLead({ ...lead, door_configuration: { finish: ['White', emoji] } }, settings)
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

console.log('Mock LP and submission checks passed')
