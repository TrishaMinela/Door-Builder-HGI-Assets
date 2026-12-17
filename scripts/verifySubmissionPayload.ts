import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import submitDoorBuilder from '../api/submit-door-builder'
import { buildDoorBuilderSubmissionPayload } from '../src/utils/submission'
import { dealerSlugFromPath } from '../src/utils/dealerSlug'
import type { DoorConfiguration, DoorConfigurationType, SideliteConfiguration } from '../src/types'

const baseConfiguration: DoorConfiguration = {
  doorConfigurationType: 'single',
  product: { doorTypeLabel: 'Door Line', doorType: '22 Gauge Steel', doorTypes: ['22 Gauge Steel'], matchingVariants: [], styleCodes: ['F764'] },
  doorLine: '22 Gauge Steel',
  style: { id: 'f764', code: 'F764', name: 'FULL TWIN LITE', description: '', eyebrow: '', image: '', hasGlass: true, allowedGrains: [], allowsColors: true, variants: [], panel: 'modern' },
  grain: null,
  finish: { id: 'paint-white', name: 'White', description: '', image: '', color: '#ffffff', accent: '#eeeeee', category: 'paint', finishType: 'paint', proMatch: true },
  doorFinishType: 'paint', doorFinishColor: 'White', jambType: 'timber', jambFinishType: 'paint', jambFinishColor: 'Terratone',
  glass: { id: 'clear', name: 'Clear Glass', thumbnailPath: '', overlaysByDoorStyle: {} },
  mainDoorGlass: { id: 'clear', name: 'Clear Glass', thumbnailPath: '', overlaysByDoorStyle: {} },
  grid: null,
  hardware: { id: 'test', manufacturer: 'Schlage', style: 'Century Handleset', finish: 'Matte Black', handing: 'Left', view: 'Exterior', asset: '', color: '#000000', type: 'long' },
  doorSwing: { id: 'LHI', name: 'Left Hand Inswing', image: '' },
  sidelites: 'none', sidelitePlacement: 'none',
}

const contact = { fullName: 'Jane Marie Smith', email: ' jane@example.com ', phone: ' (555) 123-4567 ', zip: ' 46741 ', notes: 'Call after 5.' }
const unanswered = buildDoorBuilderSubmissionPayload({ contact, configuration: baseConfiguration })
assert.equal(unanswered.working_with_dealer, '')
assert.equal(unanswered.working_dealer_name, '')
assert.equal(unanswered.notes, 'Call after 5.')
const withDealer = buildDoorBuilderSubmissionPayload({ contact: { ...contact, workingWithDealer: 'yes', dealerName: '  North  Side  Doors ' }, configuration: baseConfiguration })
assert.equal(withDealer.working_with_dealer, 'yes')
assert.equal(withDealer.working_dealer_name, 'North Side Doors')
assert.equal(withDealer.notes, 'Call after 5.\nWorking with a dealer: Yes — Dealer: North Side Doors')
const declined = buildDoorBuilderSubmissionPayload({ contact: { ...contact, notes: '', workingWithDealer: 'no', dealerName: 'Should not be sent' }, configuration: baseConfiguration })
assert.equal(declined.working_with_dealer, 'no')
assert.equal(declined.working_dealer_name, '')
assert.equal(declined.notes, 'Working with a dealer: No')
const linked = buildDoorBuilderSubmissionPayload({ contact: { ...contact, workingWithDealer: 'no', dealerName: 'Someone Else' }, configuration: baseConfiguration, linkedDealerName: ' Unified  Home Remodeling ' })
assert.equal(linked.working_with_dealer, 'yes')
assert.equal(linked.working_dealer_name, 'Unified Home Remodeling')
assert.equal(linked.notes, 'Call after 5.\nWorking with a dealer: Yes — Dealer: Unified Home Remodeling')
const unlinked = buildDoorBuilderSubmissionPayload({ contact, configuration: baseConfiguration, linkedDealerName: null })
assert.equal(unlinked.working_with_dealer, '')
assert.equal(unlinked.notes, 'Call after 5.')
const placements: SideliteConfiguration[] = ['none', 'hinge-side', 'lock-side', 'both-sides']
const configurationTypes: DoorConfigurationType[] = ['single', 'french', 'savannah']

for (const doorConfigurationType of configurationTypes) {
  for (const placement of placements) {
    const payload = buildDoorBuilderSubmissionPayload({
      submittedAt: '2026-08-29T00:00:00.000Z', contact,
      configuration: {
        ...baseConfiguration, doorConfigurationType,
        doubleDoorLockPrep: doorConfigurationType === 'single' ? undefined : 'DDLLBO',
        sidelites: placement, sidelitePlacement: placement, sideliteStyle: 'FSL',
        sideliteGlass: { glass: 'Clear Glass with Grids', glassCategory: 'Clear Glass', gridLocation: 'Internal', gridStyle: 'Flat', gridPattern: '4 Lite', gridColor: 'White', gridWidth: '5/8"' },
      },
    })
    assert.equal(payload.first_name, 'Jane')
    assert.equal(payload.last_name, 'Marie Smith')
    assert.equal(payload.email, 'jane@example.com')
    assert.equal(payload.door_configuration, doorConfigurationType === 'single' ? 'Single Door' : doorConfigurationType === 'french' ? 'French Door' : 'Savannah Door')
    assert.equal(payload.lock_setup, doorConfigurationType === 'single' ? 'Not applicable'
      : doorConfigurationType === 'savannah' ? 'Lock on Main Door Only' : 'Locks on Both Doors')
    assert.equal(payload.hinge_option, 'Not applicable')
    assert.equal(payload.sidelite_slab, placement === 'none' ? 'Not applicable' : 'FSL')
  }
}

const configuration: DoorConfiguration = {
  ...baseConfiguration,
  finish: { ...baseConfiguration.finish, id: 'stain-auburn', name: 'Auburn', category: 'stain', finishType: 'stain' },
  doorFinishType: 'stain', doorFinishColor: 'Auburn', jambFinishType: 'stain', jambFinishColor: 'Cinnamon',
  hardware: { ...baseConfiguration.hardware, manufacturer: 'Baldwin', style: 'Seattle', finish: 'Satin Nickel' },
  grid: { glassCoating: 'Low-E', gridLocation: 'Internal', gridStyle: 'Prairie', gridPattern: '5 Lite', gridColor: 'White', gridWidth: '7/8"' },
  glassFrameColorMode: 'custom', glassFrameFinishId: 'paint-black', glassFrameFinishColor: 'Black', jambFinishOverridden: true,
}
const zapierPayload = buildDoorBuilderSubmissionPayload({ contact, configuration })
const submissionId = 'c1950cf7-6273-4a5c-a0c8-4a531831d906'
const snapshot = { schemaVersion: 1 as const, configuration }
const validRequest = { ...zapierPayload, submissionId, doorConfiguration: snapshot }

// The server validates the host. All requests are intercepted by invoke().
process.env.ZAPIER_DOOR_BUILDER_WEBHOOK_URL = 'https://hooks.zapier.com/hooks/catch/mock/test-only/'
process.env.SUPABASE_URL = 'https://dealer-portal.supabase.invalid'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'

type Outcome = { supabase: boolean; zapier: boolean; dealer?: 'active' | 'inactive' | 'missing' }
type Captures = { supabaseBodies: Record<string, unknown>[]; zapierBodies: Record<string, unknown>[]; supabaseUrls: string[]; supabaseHeaders: Headers[]; dealerUrls: string[]; callOrder: string[] }

async function invoke(body: unknown, outcome: Outcome, seenIds = new Set<string>()) {
  const captures: Captures = { supabaseBodies: [], zapierBodies: [], supabaseUrls: [], supabaseHeaders: [], dealerUrls: [], callOrder: [] }
  let fetchCount = 0
  globalThis.fetch = async (url, options) => {
    fetchCount += 1
    const target = String(url)
    if (target.includes('/dealer_door_builder_webhooks')) return Response.json([])
    if (target.includes('.supabase.invalid/rest/v1/dealers')) {
      captures.callOrder.push('dealer-lookup')
      captures.dealerUrls.push(target)
      if (outcome.dealer === 'missing') return Response.json([])
      return Response.json([{ id: '11111111-1111-4111-8111-111111111111', slug: 'beewindow', company_name: 'Bee Window', is_active: outcome.dealer !== 'inactive' }])
    }
    const parsed = JSON.parse(String(options?.body)) as Record<string, unknown>
    if (target.includes('.supabase.invalid/rest/v1/leads')) {
      captures.callOrder.push('supabase')
      captures.supabaseUrls.push(target); captures.supabaseHeaders.push(new Headers(options?.headers)); captures.supabaseBodies.push(parsed)
      if (!outcome.supabase) return new Response(null, { status: 500 })
      const id = String(parsed.submission_id)
      if (!seenIds.has(id)) seenIds.add(id)
      return new Response(null, { status: 201 })
    }
    assert.equal(target, process.env.ZAPIER_DOOR_BUILDER_WEBHOOK_URL)
    captures.callOrder.push('zapier')
    captures.zapierBodies.push(parsed)
    return new Response(null, { status: outcome.zapier ? 200 : 500 })
  }
  let status = 0
  let responseBody: unknown
  await submitDoorBuilder(
    { method: 'POST', body },
    { setHeader: () => undefined, status(code: number) { status = code; return this }, json(value: unknown) { responseBody = value } },
  )
  return { status, responseBody, captures, fetchCount }
}

const bothSucceed = await invoke(validRequest, { supabase: true, zapier: true })
assert.equal(bothSucceed.status, 200)
assert.deepEqual(bothSucceed.responseBody, { ok: true, destinations: { supabase: 'succeeded', zapier: 'succeeded' } })
assert.deepEqual(bothSucceed.captures.callOrder, ['supabase', 'zapier'])
assert.equal(bothSucceed.captures.supabaseBodies[0].dealer_id, null)
assert.equal(bothSucceed.captures.supabaseBodies[0].submission_id, submissionId)
assert.deepEqual(bothSucceed.captures.supabaseBodies[0].door_configuration, snapshot)
assert.equal(bothSucceed.captures.supabaseBodies[0].first_name, 'Jane')
assert.equal(bothSucceed.captures.supabaseBodies[0].last_name, 'Marie Smith')
assert.equal(bothSucceed.captures.supabaseBodies[0].source, 'door_builder')
assert.equal(bothSucceed.captures.supabaseBodies[0].status, 'new')
assert.match(bothSucceed.captures.supabaseUrls[0], /on_conflict=submission_id/)
assert.match(bothSucceed.captures.supabaseHeaders[0].get('prefer') ?? '', /resolution=ignore-duplicates/)
assert.equal(bothSucceed.captures.supabaseHeaders[0].get('apikey'), process.env.SUPABASE_SERVICE_ROLE_KEY)

// The existing Zapier contract remains exactly the same flat allowlisted payload.
assert.deepEqual(bothSucceed.captures.zapierBodies[0], { ...zapierPayload, lead_source: 'HGI', dealer_name: 'Home Guard Industries', dealer_slug: '' })
assert.equal('submissionId' in bothSucceed.captures.zapierBodies[0], false)
assert.equal('doorConfiguration' in bothSucceed.captures.zapierBodies[0], false)
assert.equal('dealerSlug' in bothSucceed.captures.zapierBodies[0], false)

const supabaseOnly = await invoke(validRequest, { supabase: true, zapier: false })
assert.equal(supabaseOnly.status, 502)
assert.deepEqual(supabaseOnly.responseBody, { error: 'Submission could not be completed. Please try again.', destinations: { supabase: 'succeeded', zapier: 'failed' } })
assert.equal(supabaseOnly.captures.supabaseBodies.length, 1)
assert.equal(supabaseOnly.captures.zapierBodies.length, 1)
const zapierOnly = await invoke(validRequest, { supabase: false, zapier: true })
assert.equal(zapierOnly.status, 502)
assert.deepEqual(zapierOnly.responseBody, { error: 'Submission could not be completed. Please try again.', destinations: { supabase: 'failed', zapier: 'skipped' } })
assert.equal(zapierOnly.captures.supabaseBodies.length, 1)
assert.equal(zapierOnly.captures.zapierBodies.length, 0)
const bothFail = await invoke(validRequest, { supabase: false, zapier: false })
assert.equal(bothFail.status, 502)
assert.deepEqual(bothFail.responseBody, { error: 'Submission could not be completed. Please try again.', destinations: { supabase: 'failed', zapier: 'skipped' } })
assert.equal(bothFail.captures.zapierBodies.length, 0)

const seenIds = new Set<string>()
const failedZapierAttempt = await invoke(validRequest, { supabase: true, zapier: false }, seenIds)
const successfulRetry = await invoke(validRequest, { supabase: true, zapier: true }, seenIds)
assert.equal(failedZapierAttempt.status, 502)
assert.equal(successfulRetry.status, 200)
assert.equal(seenIds.size, 1)

const invalidId = await invoke({ ...validRequest, submissionId: 'not-a-uuid' }, { supabase: true, zapier: true })
assert.equal(invalidId.status, 400); assert.equal(invalidId.fetchCount, 0)
const invalidConfiguration = await invoke({ ...validRequest, doorConfiguration: [] }, { supabase: true, zapier: true })
assert.equal(invalidConfiguration.status, 400); assert.equal(invalidConfiguration.fetchCount, 0)
const oversizedConfiguration = await invoke({ ...validRequest, doorConfiguration: { value: 'x'.repeat(129 * 1024) } }, { supabase: true, zapier: true })
assert.equal(oversizedConfiguration.status, 413); assert.equal(oversizedConfiguration.fetchCount, 0)

assert.equal(dealerSlugFromPath('/'), null)
assert.equal(dealerSlugFromPath('/beewindow'), 'beewindow')
assert.equal(dealerSlugFromPath('/beewindow/'), 'beewindow')
assert.equal(dealerSlugFromPath('/api'), null)
assert.equal(dealerSlugFromPath('/assets'), null)

const dealerRequest = { ...validRequest, dealerSlug: 'beewindow' }
const activeDealer = await invoke(dealerRequest, { supabase: true, zapier: true, dealer: 'active' })
assert.equal(activeDealer.status, 200)
assert.deepEqual(activeDealer.captures.callOrder, ['dealer-lookup', 'supabase', 'zapier'])
assert.equal(activeDealer.captures.supabaseBodies[0].dealer_id, '11111111-1111-4111-8111-111111111111')
assert.match(activeDealer.captures.dealerUrls[0], /slug=eq%2Ebeewindow|slug=eq\.beewindow/)

const missingDealer = await invoke(dealerRequest, { supabase: true, zapier: true, dealer: 'missing' })
assert.equal(missingDealer.status, 404)
assert.deepEqual(missingDealer.captures.callOrder, ['dealer-lookup'])
assert.equal(missingDealer.captures.supabaseBodies.length, 0)
assert.equal(missingDealer.captures.zapierBodies.length, 0)

const inactiveDealer = await invoke(dealerRequest, { supabase: true, zapier: true, dealer: 'inactive' })
assert.equal(inactiveDealer.status, 403)
assert.deepEqual(inactiveDealer.captures.callOrder, ['dealer-lookup'])
assert.equal(inactiveDealer.captures.supabaseBodies.length, 0)
assert.equal(inactiveDealer.captures.zapierBodies.length, 0)

const spoofedDealerId = await invoke({ ...validRequest, dealer_id: 'attacker-controlled' }, { supabase: true, zapier: true })
assert.equal(spoofedDealerId.status, 200)
assert.equal(spoofedDealerId.captures.supabaseBodies[0].dealer_id, null)

const dealerSeenIds = new Set<string>()
await invoke(dealerRequest, { supabase: true, zapier: false, dealer: 'active' }, dealerSeenIds)
await invoke(dealerRequest, { supabase: true, zapier: true, dealer: 'active' }, dealerSeenIds)
assert.equal(dealerSeenIds.size, 1)

const vercelConfiguration = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8')) as { rewrites: Array<{ source: string; destination: string }> }
for (const source of ['/embed/:slug([a-z0-9-]+)', '/findmydoor', '/:dealerSlug([a-z0-9-]+)']) {
  assert.equal(vercelConfiguration.rewrites.find(rule => rule.source === source)?.destination, '/index.html')
}
assert.equal(vercelConfiguration.rewrites.some(rule => new RegExp('^' + rule.source.replace(/:\w+/g, '') + '$').test('/api/submit-door-builder')), false)

console.info('Verified dealer slug routing/resolution, ownership security, SPA routing, Zapier compatibility, Supabase-first sequencing/idempotency, and API validation.')
