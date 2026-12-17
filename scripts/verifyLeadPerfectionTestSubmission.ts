import assert from 'node:assert/strict'
import { createCipheriv } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { EUROTECH, resolveApprovedTestSubmissionId } from '../server/leadPerfection'

const APPROVED = 'd13fe431-0f98-4ea0-a969-965542d163f6'
const CLIENT_A = '11111111-1111-4111-8111-111111111111'
const CLIENT_B = '22222222-2222-4222-8222-222222222222'
const PSW = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const PROD = 'https://udbcnpjtwhmjzpjjhoph.supabase.co'
const TEST_EMAIL = 'lp-only@example.invalid'
const MASTER = 'https://hooks.zapier.com/hooks/catch/1/masterk/'
const DEALER_HOOK = 'https://hooks.zapier.com/hooks/catch/2/dealerhook/'
const eurotech = { id: EUROTECH, slug: 'euro-tech' }

globalThis.fetch = async () => {
  throw new Error('Live network is not allowed in this test')
}

function gateEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    LP_DELIVERY_ENABLED: 'true',
    LP_ONLY_SUBMISSION_ID: APPROVED,
    LP_ONLY_TEST_EMAIL: TEST_EMAIL,
    SUPABASE_URL: PROD,
    ...overrides,
  }
}

function resolve(submissionId: string, dealer: { id?: string | null; slug?: string | null } | null, email: string, overrides?: Record<string, string | undefined>) {
  return resolveApprovedTestSubmissionId(submissionId, dealer, email, gateEnv(overrides))
}

test('LP_ONLY_TEST_EMAIL unset keeps the client submission id', () => {
  for (const LP_ONLY_TEST_EMAIL of [undefined, '', '   ', '\n']) {
    assert.equal(resolve(CLIENT_A, eurotech, TEST_EMAIL, { LP_ONLY_TEST_EMAIL }), CLIENT_A)
    assert.equal(resolve(CLIENT_B, eurotech, `  ${TEST_EMAIL.toUpperCase()}  `, { LP_ONLY_TEST_EMAIL }), CLIENT_B)
  }
})

test('wrong email keeps the client submission id', () => {
  for (const email of ['other@example.invalid', '', `not-${TEST_EMAIL}`, 'lp-only@example.invalid.extra']) {
    assert.equal(resolve(CLIENT_A, eurotech, email), CLIENT_A)
  }
  const uppercaseClient = CLIENT_A.toUpperCase()
  assert.equal(resolve(uppercaseClient, eurotech, 'other@example.invalid'), uppercaseClient)
})

test('non-Eurotech dealer with a matching test email keeps the client submission id', () => {
  const email = `  ${TEST_EMAIL.toUpperCase()}  `
  for (const dealer of [
    { id: PSW, slug: 'psw' },
    { id: EUROTECH, slug: 'psw' },
    { id: PSW, slug: 'euro-tech' },
    { id: EUROTECH.toUpperCase(), slug: 'euro-tech' },
    { id: EUROTECH, slug: 'Euro-Tech' },
    null,
  ]) {
    assert.equal(resolve(CLIENT_A, dealer, email), CLIENT_A)
  }
})

test('LP_DELIVERY_ENABLED unset or false keeps the client submission id', () => {
  for (const LP_DELIVERY_ENABLED of [undefined, 'false', 'TRUE', '1', ' true', '']) {
    assert.equal(resolve(CLIENT_A, eurotech, TEST_EMAIL, { LP_DELIVERY_ENABLED }), CLIENT_A)
  }
})

test('non-prod or missing SUPABASE_URL keeps the client submission id', () => {
  for (const SUPABASE_URL of [undefined, '', 'https://example.supabase.co', `${PROD}/rest`, 'https://udbcnpjtwhmjzpjjhoph.supabase.co.evil.example']) {
    assert.equal(resolve(CLIENT_A, eurotech, TEST_EMAIL, { SUPABASE_URL }), CLIENT_A)
  }
})

test('uppercase or invalid LP_ONLY_SUBMISSION_ID keeps the client submission id', () => {
  for (const LP_ONLY_SUBMISSION_ID of [
    undefined,
    '',
    APPROVED.toUpperCase(),
    'd13fe431-0f98-4ea0-A969-965542d163f6',
    `  ${APPROVED}  `,
    'not-a-uuid',
    'd13fe431-0f98-0ea0-a969-965542d163f6',
    'd13fe431-0f98-4ea0-c969-965542d163f6',
  ]) {
    assert.equal(resolve(CLIENT_A, eurotech, TEST_EMAIL, { LP_ONLY_SUBMISSION_ID }), CLIENT_A)
  }
})

test('matching email with every guard swaps to LP_ONLY_SUBMISSION_ID', () => {
  assert.equal(resolve(CLIENT_A, eurotech, `  ${TEST_EMAIL.toUpperCase()}  `), APPROVED)
  assert.equal(resolve(CLIENT_B, eurotech, TEST_EMAIL, { LP_ONLY_TEST_EMAIL: `  ${TEST_EMAIL.toUpperCase()}  ` }), APPROVED)
  assert.equal(resolve(CLIENT_A, { ...eurotech, companyName: 'Euro-Tech' } as typeof eurotech, TEST_EMAIL, { SUPABASE_URL: `${PROD}/` }), APPROVED)
  assert.equal(resolve(CLIENT_A, eurotech, TEST_EMAIL, { SUPABASE_URL: `${PROD}///` }), APPROVED)
})

test('the swap is server-only and is not a public submission id parameter', () => {
  const handler = readFileSync(new URL('../api/submit-door-builder.ts', import.meta.url), 'utf8')
  const server = readFileSync(new URL('../server/leadPerfection.ts', import.meta.url), 'utf8')
  const callAt = handler.indexOf('resolveApprovedTestSubmissionId(')
  const branchAt = handler.indexOf("if (plan.kind === 'legacy-env')")
  assert.ok(callAt > handler.indexOf('resolveDealerIdentity('))
  assert.ok(branchAt > callAt)
  assert.equal(handler.includes('crypto.randomUUID'), false)
  assert.equal(server.includes('crypto.randomUUID'), false)
  assert.equal(server.includes('searchParams'), false)
  assert.equal(handler.includes('LP_ONLY_SUBMISSION_ID'), false)
  assert.equal(handler.includes('LP_ONLY_TEST_EMAIL'), false)
  const idCheck = '/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/'
  assert.equal(server.split(idCheck).length - 1, 2)
  assert.equal(server.split("=== 'https://udbcnpjtwhmjzpjjhoph.supabase.co'").length - 1, 2)
})

type Submit = (request: { method?: string; body?: unknown }, response: { setHeader: () => void; status: (code: number) => { json: (body: unknown) => void }; json: (body: unknown) => void }) => Promise<void>
type Recorded = { url: string; method: string; body: Record<string, unknown> | null; prefer: string | null }

function seal(url: string) {
  const iv = Buffer.from('AwMDAwMDAwMDAwMD', 'base64')
  const cipher = createCipheriv('aes-256-gcm', Buffer.alloc(32, 7), iv)
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify({ webhookUrl: url }), 'utf8'), cipher.final()])
  return {
    webhook_ciphertext: ciphertext.toString('base64'),
    webhook_iv: iv.toString('base64'),
    webhook_auth_tag: cipher.getAuthTag().toString('base64'),
    credential_key_version: 1,
  }
}

function quote(submissionId: string, email: string, dealerSlug = 'euro-tech') {
  return {
    submissionId,
    dealerSlug,
    full_name: 'Alex Example',
    email,
    phone: '(202) 555-0142',
    postal_code: '01234',
    doorConfiguration: { schemaVersion: 1, configuration: { finish: { id: 'paint-white', finishType: 'paint' } } },
  }
}

const HANDLER_KEYS = [
  'NODE_ENV', 'VERCEL_ENV', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'ZAPIER_DOOR_BUILDER_WEBHOOK_URL',
  'LP_DELIVERY_ENABLED', 'LP_ONLY_SUBMISSION_ID', 'LP_ONLY_TEST_EMAIL', 'DOOR_BUILDER_WEBHOOK_ENCRYPTION_KEY',
  'DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED', 'FIND_MY_DOOR_SAFE_MODE', 'FIND_MY_DOOR_BLOCK_LEADS',
  'CRM_DELIVERY_TRIGGER_SECRET', 'PERSONIFY_FIELD_WORKING_WITH_DEALER', 'PERSONIFY_FIELD_DEALER_NAME',
] as const

function applyEnv(overrides: Record<string, string | undefined>) {
  const values: Record<string, string | undefined> = {
    NODE_ENV: 'production',
    VERCEL_ENV: 'production',
    SUPABASE_URL: PROD,
    SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role',
    ZAPIER_DOOR_BUILDER_WEBHOOK_URL: MASTER,
    LP_DELIVERY_ENABLED: 'true',
    LP_ONLY_SUBMISSION_ID: APPROVED,
    LP_ONLY_TEST_EMAIL: TEST_EMAIL,
    DOOR_BUILDER_WEBHOOK_ENCRYPTION_KEY: undefined,
    DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED: undefined,
    FIND_MY_DOOR_SAFE_MODE: undefined,
    FIND_MY_DOOR_BLOCK_LEADS: undefined,
    CRM_DELIVERY_TRIGGER_SECRET: undefined,
    PERSONIFY_FIELD_WORKING_WITH_DEALER: undefined,
    PERSONIFY_FIELD_DEALER_NAME: undefined,
    ...overrides,
  }
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
}

function posted(recorded: Recorded[], suffix: string, method = 'POST') {
  return recorded.filter(call => new URL(call.url).pathname.endsWith(suffix) && call.method === method)
}

async function postQuote(submit: Submit, body: ReturnType<typeof quote>, overrides: Record<string, string | undefined>, options?: { hooks?: 'saved'; seenLeads?: Set<string>; leadOutcomes?: string[] }) {
  const recorded: Recorded[] = []
  const seenLeads = options?.seenLeads ?? new Set<string>()
  const previous = globalThis.fetch
  applyEnv(overrides)
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()
    const parsed = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : null
    recorded.push({ url, method, body: parsed, prefer: new Headers(init?.headers).get('prefer') })
    const target = new URL(url)
    if (target.pathname.endsWith('/dealers')) {
      const slug = target.searchParams.get('slug')?.replace(/^eq\./, '')
      if (slug === 'euro-tech') return Response.json([{ id: EUROTECH, slug: 'euro-tech', company_name: 'Euro-Tech', is_active: true }])
      if (slug === 'psw') return Response.json([{ id: PSW, slug: 'psw', company_name: 'Prairie Home Alliance', is_active: true }])
      return Response.json([])
    }
    if (target.pathname.endsWith('/dealer_door_builder_webhooks')) {
      if (method === 'PATCH') return new Response(null, { status: 204 })
      if (options?.hooks === 'saved' && target.searchParams.get('dealer_id')?.includes(EUROTECH)) {
        return Response.json([{ id: '77777777-7777-4777-8777-777777777777', verified: true, ...seal(DEALER_HOOK) }])
      }
      return Response.json([])
    }
    if (target.pathname.endsWith('/dealer_door_builder_webhook_deliveries')) {
      if (method === 'PATCH') return new Response(null, { status: 204 })
      return new Response(null, { status: 201 })
    }
    if (target.pathname.endsWith('/leads')) {
      const id = String(parsed?.submission_id)
      if (seenLeads.has(id)) {
        options?.leadOutcomes?.push('ignored')
        return Response.json([], { status: 201 })
      }
      seenLeads.add(id)
      options?.leadOutcomes?.push('inserted')
      return Response.json([parsed], { status: 201 })
    }
    if (target.pathname.endsWith('/lp_settings')) return Response.json([{ enabled: true }])
    if (target.pathname.endsWith('/lp_deliveries')) {
      if (method === 'PATCH') return new Response(null, { status: 204 })
      return new Response(null, { status: 201 })
    }
    if (target.hostname === 'lppost.leadperfection.com' && target.pathname === '/g234/addlead') {
      return Response.json({ status: 'OK', message: 'lead added: 7100' })
    }
    if (target.hostname === 'hooks.zapier.com' && method === 'POST') return new Response(null, { status: 200 })
    throw new Error(`Unexpected request ${method} ${url}`)
  }
  let status = 0
  let responseBody: unknown
  try {
    await submit({ method: 'POST', body }, {
      setHeader() {},
      status(code: number) { status = code; return this },
      json(value: unknown) { responseBody = value },
    })
    await new Promise(resolveBackground => setImmediate(resolveBackground))
    return { status, responseBody, recorded }
  } finally {
    globalThis.fetch = previous
  }
}

function leadRow(recorded: Recorded[]) {
  const leads = posted(recorded, '/leads')
  assert.equal(leads.length, 1)
  return leads[0]
}

test('quote submission keeps or swaps the id only inside the server flow', async (t) => {
  const saved: Record<string, string | undefined> = {}
  for (const key of HANDLER_KEYS) saved[key] = process.env[key]
  const { default: submit } = await import('../api/submit-door-builder') as unknown as { default: Submit }
  const matchingEmail = `  ${TEST_EMAIL.toUpperCase()}  `
  try {
    await t.test('unset test email keeps the client submission id', async () => {
      const result = await postQuote(submit, quote(CLIENT_A, matchingEmail), { LP_ONLY_TEST_EMAIL: undefined })
      assert.equal(result.status, 200)
      assert.equal(leadRow(result.recorded).body?.submission_id, CLIENT_A)
      assert.equal(posted(result.recorded, '/g234/addlead').length, 0)
      assert.equal(posted(result.recorded, '/lp_deliveries').length, 0)
    })

    await t.test('wrong email keeps the client submission id', async () => {
      const result = await postQuote(submit, quote(CLIENT_A, 'other@example.invalid'), {})
      assert.equal(result.status, 200)
      assert.equal(leadRow(result.recorded).body?.submission_id, CLIENT_A)
      assert.equal(posted(result.recorded, '/g234/addlead').length, 0)
    })

    await t.test('non-Eurotech dealer with a matching test email keeps the client submission id', async () => {
      const result = await postQuote(submit, quote(CLIENT_A, matchingEmail, 'psw'), {})
      assert.equal(result.status, 200)
      assert.equal(leadRow(result.recorded).body?.submission_id, CLIENT_A)
      assert.equal(leadRow(result.recorded).body?.dealer_id, PSW)
      assert.equal(posted(result.recorded, '/g234/addlead').length, 0)
    })

    await t.test('LP_DELIVERY_ENABLED unset or false keeps the client submission id', async () => {
      for (const LP_DELIVERY_ENABLED of [undefined, 'false']) {
        const result = await postQuote(submit, quote(CLIENT_A, matchingEmail), { LP_DELIVERY_ENABLED })
        assert.equal(result.status, 200)
        assert.equal(leadRow(result.recorded).body?.submission_id, CLIENT_A)
        assert.equal(posted(result.recorded, '/g234/addlead').length, 0)
      }
    })

    await t.test('non-prod or missing SUPABASE_URL keeps the client submission id', async () => {
      const nonProd = await postQuote(submit, quote(CLIENT_A, matchingEmail), { SUPABASE_URL: 'https://example.supabase.co' })
      assert.equal(nonProd.status, 200)
      assert.equal(leadRow(nonProd.recorded).body?.submission_id, CLIENT_A)
      assert.equal(posted(nonProd.recorded, '/g234/addlead').length, 0)
      const missing = await postQuote(submit, quote(CLIENT_A, matchingEmail), { SUPABASE_URL: undefined })
      assert.equal(missing.status, 502)
      assert.equal(posted(missing.recorded, '/leads').length, 0)
      assert.equal(posted(missing.recorded, '/g234/addlead').length, 0)
      assert.equal(JSON.stringify(missing.recorded).includes(APPROVED), false)
    })

    await t.test('uppercase or invalid LP_ONLY_SUBMISSION_ID keeps the client submission id', async () => {
      for (const LP_ONLY_SUBMISSION_ID of [APPROVED.toUpperCase(), 'not-a-uuid']) {
        const result = await postQuote(submit, quote(CLIENT_A, matchingEmail), { LP_ONLY_SUBMISSION_ID })
        assert.equal(result.status, 200)
        assert.equal(leadRow(result.recorded).body?.submission_id, CLIENT_A)
        assert.equal(posted(result.recorded, '/g234/addlead').length, 0)
      }
    })

    await t.test('matching email swaps the id for Supabase, Lead Perfection, and Zapier', async () => {
      const result = await postQuote(submit, quote(CLIENT_A, matchingEmail), {})
      assert.equal(result.status, 200)
      assert.deepEqual(result.responseBody, { ok: true, destinations: { supabase: 'succeeded', zapier: 'succeeded' } })
      const lead = leadRow(result.recorded)
      assert.equal(lead.body?.submission_id, APPROVED)
      assert.match(lead.url, /on_conflict=submission_id/)
      assert.match(lead.prefer ?? '', /resolution=ignore-duplicates/)
      assert.match(lead.prefer ?? '', /return=representation/)
      const claim = posted(result.recorded, '/lp_deliveries')
      assert.equal(claim.length, 1)
      assert.equal(claim[0].body?.submission_id, APPROVED)
      const added = posted(result.recorded, '/g234/addlead')
      assert.equal(added.length, 1)
      assert.equal(added[0].url, 'https://lppost.leadperfection.com/g234/addlead')
      assert.equal(added[0].body?.LogNumber, APPROVED)
      assert.equal(added[0].body?.srs_id, 710)
      const hooks = result.recorded.filter(call => call.url.startsWith(MASTER) && call.method === 'POST')
      assert.equal(hooks.length, 1)
      assert.equal(Object.hasOwn(hooks[0].body ?? {}, 'submissionId'), false)
      assert.equal(JSON.stringify(result.recorded).includes(CLIENT_A), false)
    })

    await t.test('a duplicate test email reuses the approved id and does not deliver twice', async () => {
      const seenLeads = new Set<string>()
      const leadOutcomes: string[] = []
      const first = await postQuote(submit, quote(CLIENT_A, matchingEmail), {}, { seenLeads, leadOutcomes })
      const second = await postQuote(submit, quote(CLIENT_B, matchingEmail), {}, { seenLeads, leadOutcomes })
      assert.equal(first.status, 200)
      assert.equal(second.status, 200)
      assert.deepEqual(leadOutcomes, ['inserted', 'ignored'])
      assert.equal(leadRow(first.recorded).body?.submission_id, APPROVED)
      assert.equal(leadRow(second.recorded).body?.submission_id, APPROVED)
      assert.match(leadRow(second.recorded).prefer ?? '', /resolution=ignore-duplicates/)
      const recorded = [...first.recorded, ...second.recorded]
      assert.equal(posted(recorded, '/g234/addlead').length, 1)
      assert.equal(posted(recorded, '/lp_deliveries').length, 1)
      assert.equal(posted(recorded, '/g234/addlead')[0].body?.LogNumber, APPROVED)
      assert.equal(resultSucceeded(first.responseBody) && resultSucceeded(second.responseBody), true)
    })

    await t.test('master and dealer Zapier posts belong to the same approved submission id', async () => {
      const result = await postQuote(submit, quote(CLIENT_B, matchingEmail), {
        DOOR_BUILDER_WEBHOOK_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
      }, { hooks: 'saved' })
      assert.equal(result.status, 200)
      assert.deepEqual(result.responseBody, { ok: true, destinations: { supabase: 'succeeded', zapier: 'succeeded', dealerWebhook: 'succeeded' } })
      assert.equal(leadRow(result.recorded).body?.submission_id, APPROVED)
      const claim = posted(result.recorded, '/dealer_door_builder_webhook_deliveries')
      assert.equal(claim.length, 1)
      assert.equal(claim[0].body?.submission_id, APPROVED)
      const hooks = result.recorded.filter(call => call.method === 'POST' && call.url.startsWith('https://hooks.zapier.com/')).map(call => call.url).sort()
      assert.deepEqual(hooks, [DEALER_HOOK, MASTER].sort())
      assert.equal(posted(result.recorded, '/g234/addlead')[0].body?.LogNumber, APPROVED)
      assert.equal(posted(result.recorded, '/lp_deliveries')[0].body?.submission_id, APPROVED)
    })
  } finally {
    for (const key of HANDLER_KEYS) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
    globalThis.fetch = async () => { throw new Error('Live network is not allowed in this test') }
  }
})

function resultSucceeded(body: unknown) {
  return JSON.stringify(body) === JSON.stringify({ ok: true, destinations: { supabase: 'succeeded', zapier: 'succeeded' } })
}
