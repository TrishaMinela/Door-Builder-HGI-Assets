import { recordedContactConsent } from '../src/utils/contactConsent.js'
import { deliver, eligible, resolveApprovedTestSubmissionId, visitTracking, type LpTracking } from '../server/leadPerfection.js'
import { waitUntil } from '@vercel/functions'
import { DealerResolutionError, resolveDealerIdentity } from '../server/dealerResolution.js'
import { deliverDealerWebhookCopy, lookupStoredDealerWebhook, recordDealerWebhookFailure, resolveDealerCopyPlan } from '../server/doorBuilderLeadWebhook.js'
import { dealerMayUseHubSpotPha, deliverDealerHubSpotLead, hubSpotDeliveryEnabled } from '../server/dealerHubSpotWebhook.js'
import { dealerUsesSourceBrand, validSourceBrand } from '../src/utils/sourceBrand.js'
import { customerNotesTooLong, NOTES_TOO_LONG_MESSAGE, pswContactLengthError } from '../src/utils/customerNotes.js'
import { customerComments } from '../server/phaHubSpotPayload.js'
import { isHiddenDecorativeGlass } from '../src/data/customerGlassAvailability.js'
import { assertCustomerFinish } from '../src/utils/customerFinish.js'
import type { Finish } from '../src/types.js'
import { findMyDoorLeadDeliveryBlocked, findMyDoorSafeModeEnabled, SAFE_MODE_BLOCKED_DESTINATIONS } from '../server/findMyDoorSafeModeFlag.js'

type ApiRequest = { method?: string; body?: unknown }
declare const process: { env: Record<string, string | undefined> }
type ApiResponse = { status: (code: number) => ApiResponse; json: (body: unknown) => void; setHeader: (name: string, value: string) => void }

const SUBMISSION_FIELDS = [
  'submitted_at', 'first_name', 'last_name', 'full_name', 'email', 'phone', 'postal_code', 'notes',
  'door_configuration', 'door_line', 'door_style', 'sidelite_placement', 'sidelite_slab', 'sidelite_glass',
  'main_door_glass', 'door_finish_type', 'door_finish_color', 'jamb_type', 'jamb_finish_type',
  'jamb_finish_color', 'hardware', 'lock_setup', 'door_swing', 'hinge_option',
  'lead_source', 'dealer_name', 'dealer_slug',
  'working_with_dealer', 'working_dealer_name',
] as const

const MAX_CONFIGURATION_BYTES = 128 * 1024
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
type SubmissionField = typeof SUBMISSION_FIELDS[number]
type ZapierPayload = Record<SubmissionField, string>
type JsonObject = Record<string, unknown>

function parseBody(body: unknown): JsonObject {
  if (typeof body === 'string') {
    try { const parsed = JSON.parse(body); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as JsonObject : {} } catch { return {} }
  }
  return body && typeof body === 'object' && !Array.isArray(body) ? body as JsonObject : {}
}

const LEAD_SKIP_FIELDS = ['skipLead', 'skipContact', 'bypassContact', 'skipSubmission', 'omitLead', 'noLead'] as const

/** A client flag cannot suppress Supabase, Zapier, Personify, or CRM. The request is refused. */
function clientAskedToSkipLead(source: JsonObject) {
  if (LEAD_SKIP_FIELDS.some((field) => source[field] === true || source[field] === 'true' || source[field] === 1)) return true
  return source.contactForm === 'skipped' || source.contactForm === 'off' || source.contactForm === false
}

function normalizePayload(source: JsonObject): ZapierPayload {
  return Object.fromEntries(SUBMISSION_FIELDS.map((field) => [field, typeof source[field] === 'string' ? source[field].trim() : ''])) as ZapierPayload
}

function workingWithDealerAnswer(value: string): '' | 'yes' | 'no' {
  const answer = value.trim().toLowerCase()
  return answer === 'yes' || answer === 'no' ? answer : ''
}

function workingWithDealerNote(answer: '' | 'yes' | 'no', dealerName: string) {
  if (answer === 'yes' && dealerName) return `Working with a dealer: Yes — Dealer: ${dealerName}`
  if (answer === 'yes') return 'Working with a dealer: Yes'
  if (answer === 'no') return 'Working with a dealer: No'
  return ''
}

function notesWithDealerAnswer(notes: string, answer: '' | 'yes' | 'no', dealerName: string) {
  const line = workingWithDealerNote(answer, dealerName)
  if (!line || notes.includes(line)) return notes
  return notes ? `${notes}\n${line}` : line
}

function applyDealerLinkAnswer<T extends ZapierPayload>(payload: T, dealer: { companyName: string } | null): T {
  if (!dealer) return payload
  const dealerName = dealer.companyName.replace(/\s+/g, ' ').trim()
  const notes = payload.notes.split('\n').filter((line) => !line.startsWith('Working with a dealer:')).join('\n').trim()
  return { ...payload, working_with_dealer: 'yes', working_dealer_name: dealerName, notes: notesWithDealerAnswer(notes, 'yes', dealerName) }
}

/** dealer_name stays the attributed dealer. The homeowner's answer is separate. */
function applyHomeownerDealer(payload: ZapierPayload): ZapierPayload {
  const answer = workingWithDealerAnswer(payload.working_with_dealer)
  const dealerName = answer === 'yes' ? payload.working_dealer_name.replace(/\s+/g, ' ').trim() : ''
  return {
    ...payload,
    working_with_dealer: answer,
    working_dealer_name: dealerName,
    notes: notesWithDealerAnswer(payload.notes, answer, dealerName),
  }
}

type PersonifyCustomField = { id: string; field_value: string } | { key: string; field_value: string }

function personifyField(token: string | undefined, fieldValue: string): PersonifyCustomField | null {
  const value = token?.trim()
  if (!value || !fieldValue) return null
  return value.includes('.') ? { key: value, field_value: fieldValue } : { id: value, field_value: fieldValue }
}

function personifyCustomFields(payload: ZapierPayload) {
  const answer = payload.working_with_dealer === 'yes' ? 'Yes' : payload.working_with_dealer === 'no' ? 'No' : ''
  return [
    personifyField(process.env.PERSONIFY_FIELD_WORKING_WITH_DEALER, answer),
    personifyField(process.env.PERSONIFY_FIELD_DEALER_NAME, payload.working_dealer_name),
  ].filter((field): field is PersonifyCustomField => field !== null)
}

function zapierBody(payload: ZapierPayload) {
  const customFields = personifyCustomFields(payload)
  return customFields.length ? { ...payload, customFields } : payload
}

function configurationSnapshot(value: unknown): JsonObject | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : null
}

function byteLength(value: unknown) {
  try { return new TextEncoder().encode(JSON.stringify(value)).byteLength } catch { return Number.POSITIVE_INFINITY }
}

function splitName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  return { firstName: parts[0] ?? '', lastName: parts.slice(1).join(' ') }
}

const DEALER_LEAD_SOURCES: Record<string, string> = {
  'americas-best-windows-and-doors': 'AB',
  wdm: 'WDM',
}

function leadAttribution(dealer: Awaited<ReturnType<typeof resolveDealerIdentity>>) {
  if (!dealer) return { lead_source: 'HGI', dealer_name: 'Home Guard Industries', dealer_slug: '' }
  return {
    lead_source: DEALER_LEAD_SOURCES[dealer.slug] ?? `${dealer.slug}-door-builder-lead`,
    dealer_name: dealer.companyName,
    dealer_slug: dealer.slug,
  }
}

function logDevelopmentSubmission(payload: ZapierPayload) {
  if (process.env.NODE_ENV === 'production' && process.env.VERCEL_ENV === 'production') return
  console.info('HGI Door Builder submission', {
    Name: payload.full_name, Email: payload.email, 'Door Configuration': payload.door_configuration,
    'Door Line': payload.door_line, 'Door Style': payload.door_style, 'Sidelite Placement': payload.sidelite_placement,
    'Sidelite Slab': payload.sidelite_slab, 'Sidelite Glass': payload.sidelite_glass,
    'Main Door Glass': payload.main_door_glass, 'Door Finish Type': payload.door_finish_type,
    'Door Finish Color': payload.door_finish_color, 'Jamb Type': payload.jamb_type,
    'Jamb Finish Type': payload.jamb_finish_type, 'Jamb Finish Color': payload.jamb_finish_color,
    Hardware: payload.hardware, 'Lock Setup': payload.lock_setup, 'Door Swing': payload.door_swing,
    'Hinge Option': payload.hinge_option, 'Working with a dealer': payload.working_with_dealer,
    'Working dealer name': payload.working_dealer_name,
  })
}

function validatedZapierUrl(value: string | undefined) {
  if (!value) throw new Error('Zapier destination is not configured.')
  let url: URL
  try { url = new URL(value) } catch { throw new Error('Zapier destination is invalid.') }
  if (url.protocol !== 'https:' || url.hostname !== 'hooks.zapier.com') throw new Error('Zapier destination is invalid.')
  return url.href
}

function zapierDestinations(dealerSlug: string) {
  const destinations = [validatedZapierUrl(process.env.ZAPIER_DOOR_BUILDER_WEBHOOK_URL)]
  if (dealerSlug === 'americas-best-windows-and-doors') destinations.push(validatedZapierUrl(process.env.ZAPIER_AB_DOOR_BUILDER_WEBHOOK_URL))
  if (dealerSlug === 'wdm') destinations.push(validatedZapierUrl(process.env.ZAPIER_WDM_DOOR_BUILDER_WEBHOOK_URL))
  if (dealerSlug === 'uhr') destinations.push(validatedZapierUrl(process.env.ZAPIER_UHR_DOOR_BUILDER_WEBHOOK_URL))
  if (new Set(destinations).size !== destinations.length) throw new Error('Zapier destinations must be unique.')
  return destinations
}

async function submitToZapier(payload: ZapierPayload, destinations: string[]) {
  const body = JSON.stringify(zapierBody(payload))
  const results = await Promise.all(destinations.map(webhookUrl => fetch(webhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })))
  if (results.some(result => !result.ok)) throw new Error('One or more Zapier destinations rejected the submission.')
}

async function submitToSupabase(submissionId: string, payload: ZapierPayload, doorConfiguration: JsonObject, dealerId: string | null, tracking?: LpTracking) {
  const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '')
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) throw new Error('Supabase destination is not configured.')
  const { firstName, lastName } = splitName(payload.full_name)
  const lp = eligible(dealerId, payload.dealer_slug, process.env, submissionId.toLowerCase())
  const result = await fetch(`${supabaseUrl}/rest/v1/leads?on_conflict=submission_id`, {
    method: 'POST',
    headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json', Prefer: lp ? 'resolution=ignore-duplicates,return=representation' : 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({
      submission_id: submissionId, dealer_id: dealerId, first_name: firstName, last_name: lastName,
      email: payload.email, phone: payload.phone || null, zip: payload.postal_code || null,
      comments: payload.notes || null, status: 'new', source: 'door_builder', door_configuration: doorConfiguration,
    }),
  })
  if (!result.ok) throw new Error(`Supabase returned HTTP ${result.status}.`)
  scheduleOptaNotification(submissionId, payload.dealer_slug)
  if (lp) {
    // PostgREST returns [] for an ignored duplicate. Only use the newly persisted row.
    const task = result.json().then(async rows => {
      if (rows.length === 1 && rows[0].submission_id === submissionId.toLowerCase()) {
        await deliver(tracking ? { ...rows[0], ...tracking } : rows[0], payload.dealer_slug, process.env, fetch)
      }
    }).catch(() => console.warn('Lead Perfection delivery needs review.'))
    try { waitUntil(task) } catch { /* Local runtimes still run the promise. */ }
  }
}

function scheduleOptaNotification(submissionId: string, dealerSlug: string) {
  const secret = process.env.CRM_DELIVERY_TRIGGER_SECRET
  if (dealerSlug !== 'americas-best-windows-and-doors' || !secret) return
  // The scheduler keeps the task alive after the HTTP response; the daily sweep
  // recovers failures. Never include lead details or credentials in this request.
  try {
    waitUntil(fetch('https://home-guard-dealer-portal.vercel.app/api/crm-delivery-trigger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-crm-delivery-secret': secret },
      body: JSON.stringify({ submissionId }),
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    }).then(result => { if (!result.ok) console.warn('CRM delivery notification failed.') }).catch(() => { console.warn('CRM delivery notification failed.') }))
  } catch {
    console.warn('CRM delivery notification could not be scheduled.')
  }
}


type ResolvedDealer = NonNullable<Awaited<ReturnType<typeof resolveDealerIdentity>>>

/**
 * Prairie Home Alliance only: the approved website source sent by the browser,
 * checked again against the allowlist. Every other dealer gets '' and nothing
 * is stored or sent for them.
 */
function verifiedSourceBrand(dealer: ResolvedDealer | null, source: JsonObject) {
  return dealer && dealerUsesSourceBrand(dealer.slug) ? validSourceBrand(source.sourceBrand) : ''
}

/**
 * The Supabase copy of the configuration. For PHA it also records the website
 * source (null when missing or not approved) beside the unchanged
 * configuration. Other dealers' saved configuration is byte-for-byte unchanged.
 */
function storedDoorConfiguration(dealer: ResolvedDealer | null, doorConfiguration: JsonObject, sourceBrand: string): JsonObject {
  if (!dealer || !dealerUsesSourceBrand(dealer.slug)) return doorConfiguration
  return { ...doorConfiguration, sourceBrand: sourceBrand || null }
}

const hubSpotDeliveries = new Set<Promise<unknown>>()

/** Test hook: waits for background HubSpot deliveries started by this process. */
export async function settleHubSpotDeliveries() {
  while (hubSpotDeliveries.size) await Promise.allSettled([...hubSpotDeliveries])
}

/**
 * Starts PHA's direct HubSpot delivery after the lead is saved. It runs in the
 * background, so it never delays or fails the customer's submission and never
 * changes the Zapier deliveries. Off unless DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED
 * is true and PHA's destination row is enabled.
 */
function scheduleHubSpotDelivery(dealer: ResolvedDealer | null, submissionId: string, lead: ZapierPayload, sourceBrand: string) {
  if (!dealer || !hubSpotDeliveryEnabled() || !dealerMayUseHubSpotPha(dealer.slug)) return
  const task = deliverDealerHubSpotLead({ dealer: { id: dealer.id, slug: dealer.slug }, submissionId, lead, sourceBrand })
    .then((result) => { if (result !== 'succeeded' && result !== 'skipped' && result !== 'duplicate') console.warn('Door Builder HubSpot delivery did not complete.', result) })
    .catch(() => { console.warn('Door Builder HubSpot delivery did not complete.') })
    .finally(() => { hubSpotDeliveries.delete(task) })
  hubSpotDeliveries.add(task)
  try { waitUntil(task) } catch { /* Outside Vercel the promise simply runs. */ }
}

function errorMessage(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Unknown destination error.'
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  response.setHeader('Content-Type', 'application/json')
  if (findMyDoorSafeModeEnabled()) response.setHeader('X-Find-My-Door-Safe-Mode', '1')
  else if (findMyDoorLeadDeliveryBlocked()) response.setHeader('X-Find-My-Door-Leads', 'blocked')
  if (request.method !== 'POST') { response.setHeader('Allow', 'POST'); response.status(405).json({ error: 'Method not allowed.' }); return }

  const source = parseBody(request.body)
  if (clientAskedToSkipLead(source)) { response.status(400).json({ error: 'Customer information is required.' }); return }
  const payload = applyHomeownerDealer(normalizePayload(source))
  if (!payload.full_name || !payload.email || !payload.phone || !payload.postal_code) {
    response.status(400).json({ error: 'Required customer information is missing.' }); return
  }
  let submissionId = typeof source.submissionId === 'string' ? source.submissionId.trim() : ''
  if (!UUID_PATTERN.test(submissionId)) { response.status(400).json({ error: 'Submission ID is invalid.' }); return }
  const doorConfiguration = configurationSnapshot(source.doorConfiguration)
  if (!doorConfiguration) { response.status(400).json({ error: 'Door configuration is invalid.' }); return }
  if (byteLength(doorConfiguration) > MAX_CONFIGURATION_BYTES) { response.status(413).json({ error: 'Door configuration is too large.' }); return }
  const configuration = configurationSnapshot(doorConfiguration.configuration) ?? doorConfiguration
  try { assertCustomerFinish(configuration.finish as Finish | undefined) }
  catch { response.status(400).json({ error: 'Please select a door finish before submitting.' }); return }
  const mainGlass = configurationSnapshot(configuration.mainDoorGlass)
  const glass = configurationSnapshot(configuration.glass)
  const sideliteGlass = configurationSnapshot(configuration.sideliteGlass)
  const hidden = [mainGlass, glass].some(option => option && isHiddenDecorativeGlass({ id: typeof option.id === 'string' ? option.id : '', name: typeof option.name === 'string' ? option.name : '' }))
    || [payload.main_door_glass, payload.sidelite_glass, typeof sideliteGlass?.glass === 'string' ? sideliteGlass.glass : ''].some(name => isHiddenDecorativeGlass({ name }))
  if (hidden) { response.status(400).json({ error: 'Please choose an available glass option before submitting.' }); return }

  if (findMyDoorLeadDeliveryBlocked()) {
    const wouldHaveSent = {
      submissionId,
      dealerSlug: typeof source.dealerSlug === 'string' ? source.dealerSlug.trim() : '',
      lead: payload,
      doorConfiguration,
      personifyCustomFields: personifyCustomFields(payload),
    }
    if (findMyDoorSafeModeEnabled()) {
      console.info('[find-my-door:safe-mode] lead blocked', { destinations: SAFE_MODE_BLOCKED_DESTINATIONS, wouldHaveSent })
      response.setHeader('X-Find-My-Door-Safe-Mode', '1')
      response.status(200).json({ ok: true, safeMode: true, destinations: SAFE_MODE_BLOCKED_DESTINATIONS, wouldHaveSent })
      return
    }
    console.info('[find-my-door:leads] blocked', { destinations: SAFE_MODE_BLOCKED_DESTINATIONS })
    response.setHeader('X-Find-My-Door-Leads', 'blocked')
    response.status(200).json({ ok: true, safeMode: false, leadsBlocked: true, destinations: SAFE_MODE_BLOCKED_DESTINATIONS })
    return
  }

  logDevelopmentSubmission(payload)

  let dealer: Awaited<ReturnType<typeof resolveDealerIdentity>>
  try {
    dealer = await resolveDealerIdentity(source.dealerSlug)
  } catch (reason) {
    const status = reason instanceof DealerResolutionError ? reason.status : 502
    response.status(status).json({ error: status === 502 ? 'Dealer lookup is unavailable. Please try again.' : 'This dealer link is unavailable.' })
    return
  }
  submissionId = resolveApprovedTestSubmissionId(submissionId, dealer, payload.email, process.env)
  const attributedPayload = applyDealerLinkAnswer({ ...payload, ...leadAttribution(dealer) }, dealer)
  // PSW only: the customer's own notes (without the auto "Working with a dealer:" line) must fit HubSpot's 500 characters.
  if (dealer && customerNotesTooLong(customerComments(attributedPayload.notes), dealer.slug)) {
    response.status(400).json({ error: NOTES_TOO_LONG_MESSAGE }); return
  }
  // PSW only: name and email limits, so HubSpot's first_name, last_name and email can never exceed 500 characters.
  const contactLengthError = dealer ? pswContactLengthError(attributedPayload, dealer.slug) : null
  if (contactLengthError) {
    response.status(400).json({ error: contactLengthError }); return
  }
  const dealerId = dealer?.id ?? null
  const sourceBrand = verifiedSourceBrand(dealer, source)
  const baseConfiguration = storedDoorConfiguration(dealer, doorConfiguration, sourceBrand)
  const consentRecord = recordedContactConsent(source.contactConsent, new Date().toISOString())
  const savedConfiguration = consentRecord ? { ...baseConfiguration, contactConsent: consentRecord } : baseConfiguration
  const tracking = dealer?.slug === 'euro-tech' ? visitTracking(source) : undefined
  // A saved dealer webhook replaces that dealer's env-var copy. No saved row,
  // or a missing table, keeps the current master / AB / WDM / UHR env routing.
  const stored = dealer ? await lookupStoredDealerWebhook(dealer.id) : { status: 'absent' as const }
  const plan = dealer ? resolveDealerCopyPlan(dealer.slug, stored, process.env.ZAPIER_DOOR_BUILDER_WEBHOOK_URL ?? '') : { kind: 'legacy-env' as const }
  if (plan.kind === 'legacy-env') {
    // Fall through to the existing env-var routing below.
  } else if (dealer && plan.kind === 'saved') {
    let masterUrl: string
    try { masterUrl = validatedZapierUrl(process.env.ZAPIER_DOOR_BUILDER_WEBHOOK_URL) }
    catch {
      response.status(502).json({ error: 'Submission could not be completed. Please try again.', destinations: { supabase: 'skipped', zapier: 'failed' } })
      return
    }
    try {
      await submitToSupabase(submissionId, attributedPayload, savedConfiguration, dealer.id, tracking)
      scheduleHubSpotDelivery(dealer, submissionId, attributedPayload, sourceBrand)
    } catch (reason) {
      console.error('Door Builder supabase submission failed.', errorMessage(reason))
      response.status(502).json({ error: 'Submission could not be completed. Please try again.', destinations: { supabase: 'failed', zapier: 'skipped' } })
      return
    }
    try {
      await submitToZapier(attributedPayload, [masterUrl])
    } catch (reason) {
      console.error('Door Builder zapier submission failed.', errorMessage(reason))
      response.status(502).json({ error: 'Submission could not be completed. Please try again.', destinations: { supabase: 'succeeded', zapier: 'failed' } })
      return
    }
    let dealerWebhook: 'succeeded' | 'failed' | 'duplicate'
    try {
      dealerWebhook = await deliverDealerWebhookCopy({
        dealerId: dealer.id,
        submissionId,
        webhookId: plan.webhookId,
        webhookUrl: plan.url,
        fingerprint: plan.fingerprint,
        payload: attributedPayload,
      })
    } catch {
      dealerWebhook = 'failed'
    }
    response.status(200).json({ ok: true, destinations: { supabase: 'succeeded', zapier: 'succeeded', dealerWebhook } })
    return
  } else if (dealer && plan.kind === 'master-only') {
    let masterUrl: string
    try { masterUrl = validatedZapierUrl(process.env.ZAPIER_DOOR_BUILDER_WEBHOOK_URL) }
    catch {
      response.status(502).json({ error: 'Submission could not be completed. Please try again.', destinations: { supabase: 'skipped', zapier: 'failed' } })
      return
    }
    try {
      await submitToSupabase(submissionId, attributedPayload, savedConfiguration, dealer.id, tracking)
      scheduleHubSpotDelivery(dealer, submissionId, attributedPayload, sourceBrand)
    }
    catch {
      response.status(502).json({ error: 'Submission could not be completed. Please try again.', destinations: { supabase: 'failed', zapier: 'skipped' } })
      return
    }
    try { await submitToZapier(attributedPayload, [masterUrl]) }
    catch {
      response.status(502).json({ error: 'Submission could not be completed. Please try again.', destinations: { supabase: 'succeeded', zapier: 'failed' } })
      return
    }
    if (plan.reason === 'unreadable') await recordDealerWebhookFailure(dealer.id, null)
    response.status(200).json({ ok: true, destinations: { supabase: 'succeeded', zapier: 'succeeded', dealerWebhook: plan.reason === 'unreadable' ? 'failed' : 'skipped' } })
    return
  }

  let webhookDestinations: string[]
  try { webhookDestinations = zapierDestinations(attributedPayload.dealer_slug) }
  catch {
    response.status(502).json({ error: 'Submission could not be completed. Please try again.', destinations: { supabase: 'skipped', zapier: 'failed' } })
    return
  }

  try {
    await submitToSupabase(submissionId, attributedPayload, savedConfiguration, dealerId, tracking)
    scheduleHubSpotDelivery(dealer, submissionId, attributedPayload, sourceBrand)
  } catch (reason) {
    console.error('Door Builder supabase submission failed.', errorMessage(reason))
    response.status(502).json({
      error: 'Submission could not be completed. Please try again.',
      destinations: { supabase: 'failed', zapier: 'skipped' },
    })
    return
  }

  try {
    await submitToZapier(attributedPayload, webhookDestinations)
  } catch (reason) {
    console.error('Door Builder zapier submission failed.', errorMessage(reason))
    response.status(502).json({
      error: 'Submission could not be completed. Please try again.',
      destinations: { supabase: 'succeeded', zapier: 'failed' },
    })
    return
  }

  response.status(200).json({ ok: true, destinations: { supabase: 'succeeded', zapier: 'succeeded' } })
}
