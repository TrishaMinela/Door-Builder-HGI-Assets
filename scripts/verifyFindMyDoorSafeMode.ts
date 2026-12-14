import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import recommendDoor from '../api/recommend-door'
import detectEntrance from '../api/detect-entrance-structure'
import generateVisualization from '../api/generate-door-visualization'
import submitDoorBuilder from '../api/submit-door-builder'
import { assembleRecommendations } from '../src/features/find-my-door/assembleRecommendations'
import { buildDoorBuilderSubmissionPayload } from '../src/utils/submission'
import { findMyDoorLeadDeliveryBlocked, findMyDoorSafeModeEnabled, safeImageDelayMs, SAFE_MODE_BLOCKED_DESTINATIONS } from '../server/findMyDoorSafeModeFlag'
import { SAFE_HOUSE_READING, safeRecommendations } from '../server/findMyDoorSafeMode'

const savedEnv = [
  'FIND_MY_DOOR_SAFE_MODE', 'FIND_MY_DOOR_BLOCK_LEADS', 'VERCEL_ENV', 'OPENAI_API_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY',
  'ZAPIER_DOOR_BUILDER_WEBHOOK_URL', 'ZAPIER_AB_DOOR_BUILDER_WEBHOOK_URL', 'ZAPIER_WDM_DOOR_BUILDER_WEBHOOK_URL', 'ZAPIER_UHR_DOOR_BUILDER_WEBHOOK_URL',
  'PERSONIFY_FIELD_WORKING_WITH_DEALER', 'PERSONIFY_FIELD_DEALER_NAME', 'CRM_DELIVERY_TRIGGER_SECRET',
] as const
const previousEnv = Object.fromEntries(savedEnv.map((key) => [key, process.env[key]]))

function setEnv(values: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
}

function restoreEnv() {
  setEnv(previousEnv)
}

type Reply = { status: number; body: unknown; headers: Record<string, string> }
function reply(): { response: { setHeader: (name: string, value: string) => void; status: (code: number) => { json: (body: unknown) => void }; json: (body: unknown) => void }; result: Reply } {
  const result: Reply = { status: 0, body: undefined, headers: {} }
  const response = {
    setHeader(name: string, value: string) { result.headers[name] = value },
    status(code: number) { result.status = code; return response },
    json(value: unknown) { result.body = value },
  }
  return { response, result }
}

function installFetch(impl?: (url: string) => Promise<Response> | Response) {
  const calls: string[] = []
  const original = globalThis.fetch
  globalThis.fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    calls.push(url)
    if (!impl) throw new Error(`unexpected outbound ${url}`)
    return impl(url)
  }
  return { calls, restore() { globalThis.fetch = original } }
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesUnder(path) : [path]
  })
}

const armed = {
  SUPABASE_URL: 'https://safe-mode-test.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role',
  ZAPIER_DOOR_BUILDER_WEBHOOK_URL: 'https://hooks.zapier.com/hooks/catch/000/master',
  ZAPIER_AB_DOOR_BUILDER_WEBHOOK_URL: 'https://hooks.zapier.com/hooks/catch/000/ab',
  ZAPIER_WDM_DOOR_BUILDER_WEBHOOK_URL: 'https://hooks.zapier.com/hooks/catch/000/wdm',
  ZAPIER_UHR_DOOR_BUILDER_WEBHOOK_URL: 'https://hooks.zapier.com/hooks/catch/000/uhr',
  PERSONIFY_FIELD_WORKING_WITH_DEALER: 'test-working-with-dealer',
  PERSONIFY_FIELD_DEALER_NAME: 'contact.dealer_name',
  CRM_DELIVERY_TRIGGER_SECRET: 'test-crm-secret',
  OPENAI_API_KEY: 'sk-test-not-real',
}

const [door] = assembleRecommendations({ mood: 'timeless', light: 'some', house: SAFE_HOUSE_READING })
assert.ok(door)
const lead = buildDoorBuilderSubmissionPayload({
  contact: { fullName: 'Ada Homeowner', email: 'ada@example.com', phone: '555-010-1234', zip: '46741', notes: 'HGI Door Finder test', workingWithDealer: 'yes', dealerName: 'Example Doors' },
  configuration: door.configuration,
})
const submission = {
  ...lead,
  submissionId: 'c1950cf7-6273-4a5c-a0c8-4a531831d906',
  doorConfiguration: { schemaVersion: 1, configuration: door.configuration },
  dealerSlug: 'americas-best-windows-and-doors',
  safeMode: '1',
}

try {
  delete process.env.FIND_MY_DOOR_SAFE_MODE
  delete process.env.VERCEL_ENV
  assert.equal(findMyDoorSafeModeEnabled(), false)
  assert.equal(findMyDoorSafeModeEnabled({ FIND_MY_DOOR_SAFE_MODE: 'true' }), false)
  assert.equal(findMyDoorSafeModeEnabled({ FIND_MY_DOOR_SAFE_MODE: 'yes' }), false)
  assert.equal(findMyDoorSafeModeEnabled({ FIND_MY_DOOR_SAFE_MODE: '0' }), false)
  assert.equal(findMyDoorSafeModeEnabled({ FIND_MY_DOOR_SAFE_MODE: '' }), false)
  assert.equal(findMyDoorSafeModeEnabled({ FIND_MY_DOOR_SAFE_MODE: '1', VERCEL_ENV: 'production' }), false)
  assert.equal(findMyDoorSafeModeEnabled({ FIND_MY_DOOR_SAFE_MODE: '1', VERCEL_ENV: 'preview' }), true)
  assert.equal(findMyDoorSafeModeEnabled({ FIND_MY_DOOR_SAFE_MODE: '1' }), true)
  assert.equal(safeImageDelayMs({ FIND_MY_DOOR_SAFE_MODE: '1', FIND_MY_DOOR_SAFE_IMAGE_DELAY_MS: '2500' }), 2500)
  assert.equal(safeImageDelayMs({ FIND_MY_DOOR_SAFE_MODE: '1', VERCEL_ENV: 'production', FIND_MY_DOOR_SAFE_IMAGE_DELAY_MS: '2500' }), 0)
  assert.equal(safeImageDelayMs({ FIND_MY_DOOR_SAFE_IMAGE_DELAY_MS: '2500' }), 0)
  assert.equal(safeImageDelayMs({ FIND_MY_DOOR_SAFE_MODE: '1', FIND_MY_DOOR_SAFE_IMAGE_DELAY_MS: '999999' }), 10_000)
  assert.equal(safeImageDelayMs({ FIND_MY_DOOR_SAFE_MODE: '1' }), 0)

  const flagSource = readFileSync(new URL('../server/findMyDoorSafeModeFlag.ts', import.meta.url), 'utf8')
  assert.equal(/searchParams|VITE_|req\.headers|request\.url/.test(flagSource), false)
  for (const file of filesUnder(new URL('../src', import.meta.url).pathname)) {
    if (!/\.(ts|tsx)$/.test(file)) continue
    const text = readFileSync(file, 'utf8')
    assert.equal(text.includes('FIND_MY_DOOR_SAFE_MODE'), false, file)
    assert.equal(text.includes('FIND_MY_DOOR_BLOCK_LEADS'), false, file)
    assert.equal(text.includes('FIND_MY_DOOR_SAFE_IMAGE_DELAY_MS'), false, file)
    assert.equal(text.includes('local-dealer'), false, file)
  }

  const png = await sharp({ create: { width: 32, height: 24, channels: 3, background: '#c4b7a6' } }).png().toBuffer()
  const photo = `data:image/png;base64,${png.toString('base64')}`

  setEnv({ ...armed, FIND_MY_DOOR_SAFE_MODE: '1', VERCEL_ENV: 'preview' })
  const blocked = installFetch()
  try {
    const recommended = reply()
    await recommendDoor({ method: 'POST', body: { photo: 'not-a-photo', mood: 'timeless', light: 'some', safeMode: '1' } }, recommended.response)
    assert.equal(blocked.calls.length, 0)
    assert.equal(recommended.result.status, 200)
    const picks = recommended.result.body as { photoRead: boolean; safeMode: boolean; recommendations: { id: string; finishId: string; reason: string }[] }
    assert.equal(picks.photoRead, true)
    assert.equal(picks.safeMode, true)
    assert.equal(picks.recommendations.length, 3)
    const resolved = assembleRecommendations({ mood: 'timeless', light: 'some', house: SAFE_HOUSE_READING, picks: picks.recommendations })
    assert.equal(resolved.length, 3)
    assert.equal(new Set(resolved.map((item) => `${item.title}|${item.finish.id}`)).size, 3)
    assert.deepEqual(safeRecommendations('bold', 'lots').recommendations.length, 3)

    const detected = reply()
    await detectEntrance({ method: 'POST', headers: { 'x-find-my-door-safe-mode': '1' }, body: { safeMode: '1' } }, detected.response)
    assert.equal(blocked.calls.length, 0)
    assert.equal(detected.result.status, 200)
    const detection = detected.result.body as { detection: { doorStructure: string; confidence: number }; safeMode: boolean }
    assert.equal(detection.safeMode, true)
    assert.equal(detection.detection.doorStructure, 'single')
    assert.equal(detection.detection.confidence, 0.96)

    const generated = reply()
    await generateVisualization({ method: 'POST', body: { safeMode: '1', photo: 'not-a-photo' } }, generated.response)
    assert.equal(blocked.calls.length, 0)
    assert.equal(generated.result.status, 200)
    const image = (generated.result.body as { image: string; safeMode: boolean }).image
    assert.match(image, /^data:image\/jpeg;base64,/)
    const jpeg = Buffer.from(image.slice(image.indexOf(',') + 1), 'base64')
    assert.equal(jpeg[0], 0xff)
    assert.equal(jpeg[1], 0xd8)
    assert.ok(jpeg.length > 500)

    const logged: unknown[][] = []
    const originalInfo = console.info
    console.info = (...args: unknown[]) => { logged.push(args) }
    try {
      const submitted = reply()
      await submitDoorBuilder({ method: 'POST', body: submission }, submitted.response)
      assert.equal(blocked.calls.length, 0)
      assert.equal(submitted.result.status, 200)
      const saved = submitted.result.body as { ok: boolean; safeMode: boolean; destinations: Record<string, string>; wouldHaveSent: { dealerSlug: string; lead: { email: string }; personifyCustomFields: unknown[] } }
      assert.equal(saved.ok, true)
      assert.equal(saved.safeMode, true)
      assert.deepEqual(saved.destinations, SAFE_MODE_BLOCKED_DESTINATIONS)
      assert.equal(saved.wouldHaveSent.dealerSlug, 'americas-best-windows-and-doors')
      assert.equal(saved.wouldHaveSent.lead.email, 'ada@example.com')
      assert.deepEqual(saved.wouldHaveSent.personifyCustomFields, [
        { id: 'test-working-with-dealer', field_value: 'Yes' },
        { key: 'contact.dealer_name', field_value: 'Example Doors' },
      ])
      assert.equal(logged.some((entry) => entry[0] === '[find-my-door:safe-mode] lead blocked'), true)
    } finally { console.info = originalInfo }

    const invalid = reply()
    await submitDoorBuilder({ method: 'POST', body: { ...submission, email: '' } }, invalid.response)
    assert.equal(blocked.calls.length, 0)
    assert.equal(invalid.result.status, 400)
  } finally { blocked.restore() }

  setEnv({ ...armed, FIND_MY_DOOR_SAFE_MODE: undefined, VERCEL_ENV: undefined })
  const live = installFetch(async (url) => {
    if (url.includes('supabase.co')) return new Response(null, { status: 201 })
    if (url.includes('api.openai.com')) return new Response(JSON.stringify({ error: { code: 'invalid_api_key', type: 'authentication_error' } }), { status: 401, headers: { 'Content-Type': 'application/json' } })
    if (url.includes('hooks.zapier.com')) return new Response('ok', { status: 200 })
    throw new Error(`unexpected outbound ${url}`)
  })
  try {
    const bypass = reply()
    await recommendDoor({ method: 'POST', body: { photo: 'not-a-photo', mood: 'timeless', light: 'some', safeMode: '1', findMyDoorSafeMode: '1' } }, bypass.response)
    assert.equal(live.calls.length, 0)
    assert.equal(bypass.result.status, 400)

    const recommended = reply()
    await recommendDoor({ method: 'POST', body: { photo, mood: 'timeless', light: 'some', safeMode: '1' } }, recommended.response)
    assert.equal(recommended.result.status, 200)
    assert.equal((recommended.result.body as { photoRead?: boolean }).photoRead, false)
    assert.equal(live.calls.some((url) => url.startsWith('https://api.openai.com/')), true)

    const detected = reply()
    await detectEntrance({ method: 'POST', headers: { 'x-find-my-door-safe-mode': '1' }, body: { photo, safeMode: '1' } }, detected.response)
    assert.equal(live.calls.some((url) => url.includes('safe-mode-test.supabase.co')), true)
    assert.equal(live.calls.some((url) => url.startsWith('https://api.openai.com/')), true)
    assert.notEqual((detected.result.body as { safeMode?: boolean }).safeMode, true)

    const workflow = '11111111-1111-4111-8111-111111111111'
    const token = '22222222-2222-4222-8222-222222222222'
    const before = live.calls.length
    const generated = reply()
    await generateVisualization({ method: 'POST', body: { photo, safeMode: '1', workflow_request_id: workflow, workflow_completion_token: token, configuration: {} } }, generated.response)
    assert.ok(live.calls.slice(before).some((url) => url.includes('safe-mode-test.supabase.co')))
    assert.equal(typeof (generated.result.body as { image?: unknown }).image, 'undefined')

    const submitted = reply()
    const beforeLead = live.calls.length
    await submitDoorBuilder({ method: 'POST', body: { ...submission, dealerSlug: null, safeMode: '1' } }, submitted.response)
    const leadCalls = live.calls.slice(beforeLead)
    assert.equal(submitted.result.status, 200)
    assert.deepEqual(submitted.result.body, { ok: true, destinations: { supabase: 'succeeded', zapier: 'succeeded' } })
    assert.equal(leadCalls.some((url) => url.includes('safe-mode-test.supabase.co/rest/v1/leads')), true)
    assert.equal(leadCalls.some((url) => url.startsWith('https://hooks.zapier.com/')), true)
    assert.equal(leadCalls.some((url) => url.includes('crm-delivery-trigger')), false)
  } finally { live.restore() }

  setEnv({ ...armed, FIND_MY_DOOR_SAFE_MODE: '1', FIND_MY_DOOR_BLOCK_LEADS: '1', VERCEL_ENV: 'production' })
  assert.equal(findMyDoorSafeModeEnabled(), false)
  assert.equal(findMyDoorLeadDeliveryBlocked(), false)
  const production = installFetch(async (url) => {
    if (url.includes('supabase.co')) return new Response(null, { status: 201 })
    if (url.includes('hooks.zapier.com')) return new Response('ok', { status: 200 })
    throw new Error(`unexpected outbound ${url}`)
  })
  try {
    const submitted = reply()
    await submitDoorBuilder({ method: 'POST', body: { ...submission, dealerSlug: null } }, submitted.response)
    assert.equal(submitted.result.status, 200)
    assert.deepEqual(submitted.result.body, { ok: true, destinations: { supabase: 'succeeded', zapier: 'succeeded' } })
    assert.equal(production.calls.some((url) => url.includes('/rest/v1/leads')), true)
    assert.equal(production.calls.some((url) => url.startsWith('https://hooks.zapier.com/')), true)
  } finally { production.restore() }

  setEnv({ ...armed, FIND_MY_DOOR_SAFE_MODE: undefined, FIND_MY_DOOR_BLOCK_LEADS: '1', VERCEL_ENV: 'preview' })
  assert.equal(findMyDoorSafeModeEnabled(), false)
  assert.equal(findMyDoorLeadDeliveryBlocked(), true)
  const held = installFetch(async (url) => {
    if (url.startsWith('https://api.openai.com/')) return new Response(JSON.stringify({ error: { code: 'invalid_api_key' } }), { status: 401, headers: { 'Content-Type': 'application/json' } })
    throw new Error(`lead path should not call ${url}`)
  })
  try {
    const submitted = reply()
    await submitDoorBuilder({ method: 'POST', body: { ...submission, dealerSlug: null } }, submitted.response)
    assert.equal(held.calls.length, 0)
    assert.equal(submitted.result.status, 200)
    assert.equal(submitted.result.headers['X-Find-My-Door-Leads'], 'blocked')
    assert.deepEqual(submitted.result.body, { ok: true, safeMode: false, leadsBlocked: true, destinations: SAFE_MODE_BLOCKED_DESTINATIONS })
    const recommended = reply()
    await recommendDoor({ method: 'POST', body: { photo, mood: 'timeless', light: 'some' } }, recommended.response)
    assert.equal(recommended.result.headers['X-Find-My-Door-Leads'], 'blocked')
    assert.notEqual((recommended.result.body as { safeMode?: boolean }).safeMode, true)
    assert.equal(held.calls.some((url) => url.startsWith('https://api.openai.com/')), true)
    assert.equal(held.calls.some((url) => url.includes('supabase.co') || url.includes('zapier.com') || url.includes('leadconnectorhq.com')), false)
  } finally { held.restore() }

  console.info('Find My Door safe mode blocks leads and AI calls when on, and stays off unless FIND_MY_DOOR_SAFE_MODE is exactly 1 outside production. A preview can block leads while the photo and image calls stay real.')
} finally {
  restoreEnv()
}
