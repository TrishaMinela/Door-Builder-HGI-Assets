import { createDecipheriv, createHash } from 'node:crypto'
import { buildPhaHubSpotPayload, hubSpotFieldViolations, PHA_HUBSPOT_DEALER_SLUGS, PHA_HUBSPOT_PAYLOAD_FORMAT, type PhaHubSpotPayload, type StandardLeadFields } from './phaHubSpotPayload.js'

declare const process: { env: Record<string, string | undefined> }

/**
 * Direct HubSpot webhook delivery for Prairie Home Alliance / PSW.
 *
 * Off by default, behind two switches that must both be on:
 * 1. Vercel env DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED=true on the Door Builder project.
 * 2. An enabled row in dealer_lead_webhook_destinations for the dealer
 *    (destination_type 'hubspot_webhook', payload_format 'hubspot_pha_v1').
 *
 * The URL is stored only as AES-256-GCM ciphertext (same key and envelope as
 * the saved Zapier dealer hooks) and is never sent to the browser.
 *
 * Runs after the lead is saved in Supabase and never changes the customer's
 * response, the master Zapier hook, the dealer's saved Zapier hook or email.
 * Every attempt is first recorded in dealer_lead_webhook_destination_deliveries;
 * unique indexes there allow one success and one in-flight attempt per
 * dealer + destination + submission ID, so a retry or a resubmitted form can
 * never post the same lead twice. Without that ledger (for example before the
 * migration is applied) nothing is sent.
 */
export const HUBSPOT_DELIVERY_ENV = 'DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED'
export const HUBSPOT_DESTINATION_TYPE = 'hubspot_webhook' as const
const DESTINATIONS = 'dealer_lead_webhook_destinations'
const DELIVERIES = 'dealer_lead_webhook_destination_deliveries'

export const HUBSPOT_MAX_ATTEMPTS = 3
export const HUBSPOT_ATTEMPT_TIMEOUT_MS = 8_000
const BACKOFF_MS = [2_000, 6_000]
const MAX_RETRY_AFTER_MS = 10_000

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
let defaultSleep = realSleep

/** Test hook: replaces the retry back-off wait. Pass nothing to restore the real wait. */
export function setHubSpotRetrySleepForTests(sleep?: (ms: number) => Promise<void>) {
  defaultSleep = sleep ?? realSleep
}

export function hubSpotDeliveryEnabled(env: Record<string, string | undefined> = process.env) {
  return env[HUBSPOT_DELIVERY_ENV] === 'true'
}

export function dealerMayUseHubSpotPha(dealerSlug: string | null | undefined) {
  return typeof dealerSlug === 'string' && PHA_HUBSPOT_DEALER_SLUGS.has(dealerSlug)
}

const HUBSPOT_HOSTS = ['hubapi.com', 'hubspot.com']

/** A HubSpot HTTPS webhook URL: no credentials, port or fragment, and a HubSpot host. */
export function validateHubSpotWebhookUrl(input: unknown): string {
  if (typeof input !== 'string') throw new Error('INVALID_WEBHOOK')
  const trimmed = input.trim()
  if (!trimmed || trimmed.length > 2048 || /[\s\\]/.test(trimmed) || trimmed.includes('#')) throw new Error('INVALID_WEBHOOK')
  let url: URL
  try { url = new URL(trimmed) } catch { throw new Error('INVALID_WEBHOOK') }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) throw new Error('INVALID_WEBHOOK')
  const host = url.hostname.toLowerCase()
  if (!HUBSPOT_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) throw new Error('INVALID_WEBHOOK')
  return url.href
}

export function hubSpotDestinationFingerprint(webhookUrl: string) {
  return createHash('sha256').update(validateHubSpotWebhookUrl(webhookUrl)).digest('hex')
}

export type HubSpotDestination = {
  destinationId: string
  url: string
  fingerprint: string
  payloadFormat: typeof PHA_HUBSPOT_PAYLOAD_FORMAT
}

export type HubSpotDestinationLookup =
  | { status: 'absent' | 'unavailable' | 'disabled' | 'unsupported' | 'unreadable' }
  | ({ status: 'configured' } & HubSpotDestination)

function encryptionKey(env: Record<string, string | undefined>) {
  const encoded = env.DOOR_BUILDER_WEBHOOK_ENCRYPTION_KEY
  if (!encoded) return null
  const key = Buffer.from(encoded, 'base64')
  return key.byteLength === 32 ? key : null
}

export function decryptHubSpotWebhook(row: Record<string, unknown>, env: Record<string, string | undefined> = process.env) {
  const key = encryptionKey(env)
  if (!key || Number(row.credential_key_version) !== 1) throw new Error('UNREADABLE')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(String(row.webhook_iv ?? ''), 'base64'))
  decipher.setAuthTag(Buffer.from(String(row.webhook_auth_tag ?? ''), 'base64'))
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(String(row.webhook_ciphertext ?? ''), 'base64')),
    decipher.final(),
  ]).toString('utf8')
  const parsed = JSON.parse(plaintext) as { webhookUrl?: unknown; destinationType?: unknown }
  if (parsed.destinationType !== HUBSPOT_DESTINATION_TYPE) throw new Error('UNREADABLE')
  return validateHubSpotWebhookUrl(parsed.webhookUrl)
}

/** Reads one destination row. Only an enabled row with the PHA format, for a PHA dealer, is usable. */
export function resolveHubSpotDestination(dealerSlug: string, rows: unknown, env: Record<string, string | undefined> = process.env): HubSpotDestinationLookup {
  if (!Array.isArray(rows) || rows.length === 0) return { status: 'absent' }
  if (rows.length !== 1) return { status: 'unreadable' }
  const row = rows[0] as Record<string, unknown>
  if (row.enabled !== true) return { status: 'disabled' }
  if (row.payload_format !== PHA_HUBSPOT_PAYLOAD_FORMAT || !dealerMayUseHubSpotPha(dealerSlug)) return { status: 'unsupported' }
  try {
    const url = decryptHubSpotWebhook(row, env)
    return { status: 'configured', destinationId: String(row.id), url, fingerprint: hubSpotDestinationFingerprint(url), payloadFormat: PHA_HUBSPOT_PAYLOAD_FORMAT }
  } catch {
    return { status: 'unreadable' }
  }
}

type Access = { supabaseUrl: string; serviceRoleKey: string }

function credentials(env: Record<string, string | undefined>): Access | null {
  const supabaseUrl = env.SUPABASE_URL?.replace(/\/+$/, '')
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) return null
  return { supabaseUrl, serviceRoleKey }
}

function serviceHeaders(serviceRoleKey: string, extra?: Record<string, string>) {
  return { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, Accept: 'application/json', ...extra }
}

export async function lookupHubSpotDestination(dealer: { id: string; slug: string }, fetchImpl: typeof fetch = fetch, env: Record<string, string | undefined> = process.env): Promise<HubSpotDestinationLookup> {
  if (!dealerMayUseHubSpotPha(dealer.slug)) return { status: 'unsupported' }
  const access = credentials(env)
  if (!access) return { status: 'unavailable' }
  const query = new URLSearchParams({
    select: 'id,enabled,payload_format,webhook_ciphertext,webhook_iv,webhook_auth_tag,credential_key_version',
    dealer_id: `eq.${dealer.id}`,
    destination_type: `eq.${HUBSPOT_DESTINATION_TYPE}`,
    limit: '2',
  })
  let response: Response
  try {
    response = await fetchImpl(`${access.supabaseUrl}/rest/v1/${DESTINATIONS}?${query}`, { headers: serviceHeaders(access.serviceRoleKey), signal: AbortSignal.timeout(5_000) })
  } catch {
    return { status: 'unavailable' }
  }
  const body = await response.text().catch(() => '')
  if ((response.status === 404 || response.status === 400) && /PGRST205|schema cache/i.test(body)) return { status: 'absent' }
  if (!response.ok) return { status: 'unavailable' }
  let rows: unknown
  try { rows = JSON.parse(body) } catch { return { status: 'unavailable' } }
  return resolveHubSpotDestination(dealer.slug, rows, env)
}

export type DeliveryErrorCode = 'HTTP_ERROR' | 'TIMEOUT' | 'NETWORK_ERROR' | 'REDIRECT_REFUSED' | 'FIELD_TOO_LONG'

export type HubSpotDeliveryStore = {
  /** Inserts the attempt row. 'duplicate' when this submission already succeeded or is in flight. */
  claimAttempt(input: { attemptNumber: number; payload: PhaHubSpotPayload }): Promise<'claimed' | 'duplicate' | 'unrecorded'>
  finishAttempt(input: { attemptNumber: number; status: 'succeeded' | 'failed'; httpStatus: number | null; errorCode: DeliveryErrorCode | null }): Promise<void>
  recordDestinationResult(input: { status: 'succeeded' | 'failed'; httpStatus: number | null; errorCode: DeliveryErrorCode | null }): Promise<void>
}

export function supabaseHubSpotDeliveryStore(input: { dealerId: string; submissionId: string; destination: HubSpotDestination; fetchImpl?: typeof fetch; env?: Record<string, string | undefined> }): HubSpotDeliveryStore {
  const fetchImpl = input.fetchImpl ?? fetch
  const access = credentials(input.env ?? process.env)
  const now = () => new Date().toISOString()
  const rowFilter = (attemptNumber: number) => new URLSearchParams({
    dealer_id: `eq.${input.dealerId}`,
    destination_type: `eq.${HUBSPOT_DESTINATION_TYPE}`,
    submission_id: `eq.${input.submissionId}`,
    attempt_number: `eq.${attemptNumber}`,
  })
  return {
    async claimAttempt({ attemptNumber, payload }) {
      if (!access) return 'unrecorded'
      try {
        const response = await fetchImpl(`${access.supabaseUrl}/rest/v1/${DELIVERIES}`, {
          method: 'POST',
          headers: serviceHeaders(access.serviceRoleKey, { 'Content-Type': 'application/json', Prefer: 'return=minimal' }),
          body: JSON.stringify({
            destination_id: input.destination.destinationId,
            dealer_id: input.dealerId,
            submission_id: input.submissionId,
            destination_type: HUBSPOT_DESTINATION_TYPE,
            payload_format: input.destination.payloadFormat,
            destination_fingerprint: input.destination.fingerprint,
            payload,
            delivery_status: 'attempting',
            attempt_number: attemptNumber,
            lease_expires_at: new Date(Date.now() + 120_000).toISOString(),
          }),
          signal: AbortSignal.timeout(5_000),
        })
        await response.arrayBuffer().catch(() => undefined)
        if (response.status === 201) return 'claimed'
        if (response.status === 409) return 'duplicate'
        return 'unrecorded'
      } catch {
        return 'unrecorded'
      }
    },
    async finishAttempt({ attemptNumber, status, httpStatus, errorCode }) {
      if (!access) return
      await fetchImpl(`${access.supabaseUrl}/rest/v1/${DELIVERIES}?${rowFilter(attemptNumber)}`, {
        method: 'PATCH',
        headers: serviceHeaders(access.serviceRoleKey, { 'Content-Type': 'application/json', Prefer: 'return=minimal' }),
        body: JSON.stringify({ delivery_status: status, http_status: httpStatus, error_code: errorCode, lease_expires_at: null, updated_at: now() }),
      }).then((response) => response.arrayBuffer()).catch(() => undefined)
    },
    async recordDestinationResult({ status, httpStatus, errorCode }) {
      if (!access) return
      const query = new URLSearchParams({ id: `eq.${input.destination.destinationId}`, dealer_id: `eq.${input.dealerId}` })
      await fetchImpl(`${access.supabaseUrl}/rest/v1/${DESTINATIONS}?${query}`, {
        method: 'PATCH',
        headers: serviceHeaders(access.serviceRoleKey, { 'Content-Type': 'application/json', Prefer: 'return=minimal' }),
        body: JSON.stringify(status === 'succeeded'
          ? { last_success_at: now(), last_success_http_status: httpStatus }
          : { last_failure_at: now(), last_failure_http_status: httpStatus, last_failure_error_code: errorCode }),
      }).then((response) => response.arrayBuffer()).catch(() => undefined)
    },
  }
}

export type AttemptOutcome =
  | { kind: 'succeeded'; httpStatus: number }
  | { kind: 'retry'; httpStatus: number | null; errorCode: DeliveryErrorCode; retryAfterMs: number | null }
  | { kind: 'failed'; httpStatus: number | null; errorCode: DeliveryErrorCode }

function retryAfterMs(header: string | null) {
  if (!header) return null
  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS)
  const at = Date.parse(header)
  return Number.isFinite(at) ? Math.min(Math.max(at - Date.now(), 0), MAX_RETRY_AFTER_MS) : null
}

/**
 * HTTP 202 is HubSpot's documented acceptance. Any other 2xx is also treated
 * as accepted and its status is logged. 408, 425, 429 and 5xx are retried;
 * redirects and other 4xx are not, because resending cannot fix them.
 */
export function classifyHubSpotResponse(status: number, retryAfter: string | null = null): AttemptOutcome {
  if (status >= 200 && status < 300) return { kind: 'succeeded', httpStatus: status }
  if (status >= 300 && status < 400) return { kind: 'failed', httpStatus: status, errorCode: 'REDIRECT_REFUSED' }
  if (status === 408 || status === 425 || status === 429 || status >= 500) return { kind: 'retry', httpStatus: status, errorCode: 'HTTP_ERROR', retryAfterMs: retryAfterMs(retryAfter) }
  return { kind: 'failed', httpStatus: status || null, errorCode: 'HTTP_ERROR' }
}

export type HubSpotDeliveryResult = 'succeeded' | 'failed' | 'duplicate' | 'unrecorded' | 'field_too_long'

export async function deliverHubSpotPayload(input: {
  url: string
  submissionId: string
  payload: PhaHubSpotPayload
  store: HubSpotDeliveryStore
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  maxAttempts?: number
  timeoutMs?: number
}): Promise<HubSpotDeliveryResult> {
  const fetchImpl = input.fetchImpl ?? fetch
  const sleep = input.sleep ?? defaultSleep
  const maxAttempts = input.maxAttempts ?? HUBSPOT_MAX_ATTEMPTS
  const timeoutMs = input.timeoutMs ?? HUBSPOT_ATTEMPT_TIMEOUT_MS
  let destination: string
  try { destination = validateHubSpotWebhookUrl(input.url) } catch { return 'failed' }

  // Never shorten customer details. An over-long field is recorded as a failed
  // delivery for follow-up; the lead itself is already saved in Supabase.
  if (hubSpotFieldViolations(input.payload).length) {
    const claim = await input.store.claimAttempt({ attemptNumber: 1, payload: input.payload })
    if (claim === 'duplicate') return 'duplicate'
    if (claim === 'claimed') await input.store.finishAttempt({ attemptNumber: 1, status: 'failed', httpStatus: null, errorCode: 'FIELD_TOO_LONG' })
    await input.store.recordDestinationResult({ status: 'failed', httpStatus: null, errorCode: 'FIELD_TOO_LONG' })
    return 'field_too_long'
  }

  const body = JSON.stringify(input.payload)
  for (let attemptNumber = 1; attemptNumber <= maxAttempts; attemptNumber += 1) {
    const claim = await input.store.claimAttempt({ attemptNumber, payload: input.payload })
    if (claim === 'duplicate') return 'duplicate'
    if (claim !== 'claimed') return attemptNumber === 1 ? 'unrecorded' : 'failed'

    let outcome: AttemptOutcome
    try {
      const response = await fetchImpl(destination, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': input.submissionId },
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      })
      await response.arrayBuffer().catch(() => undefined)
      outcome = classifyHubSpotResponse(response.status, response.headers.get('retry-after'))
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
      outcome = { kind: 'retry', httpStatus: null, errorCode: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR', retryAfterMs: null }
    }

    if (outcome.kind === 'succeeded') {
      await input.store.finishAttempt({ attemptNumber, status: 'succeeded', httpStatus: outcome.httpStatus, errorCode: null })
      await input.store.recordDestinationResult({ status: 'succeeded', httpStatus: outcome.httpStatus, errorCode: null })
      return 'succeeded'
    }
    await input.store.finishAttempt({ attemptNumber, status: 'failed', httpStatus: outcome.httpStatus, errorCode: outcome.errorCode })
    if (outcome.kind === 'failed' || attemptNumber === maxAttempts) {
      await input.store.recordDestinationResult({ status: 'failed', httpStatus: outcome.httpStatus, errorCode: outcome.errorCode })
      return 'failed'
    }
    await sleep(outcome.retryAfterMs ?? BACKOFF_MS[attemptNumber - 1] ?? BACKOFF_MS[BACKOFF_MS.length - 1])
  }
  return 'failed'
}

/** Looks up PHA's HubSpot destination and delivers the 11-field payload. A no-op unless both switches are on. */
export async function deliverDealerHubSpotLead(input: {
  dealer: { id: string; slug: string }
  submissionId: string
  lead: StandardLeadFields
  sourceBrand: string
  fetchImpl?: typeof fetch
  env?: Record<string, string | undefined>
  sleep?: (ms: number) => Promise<void>
}): Promise<HubSpotDeliveryResult | 'skipped'> {
  const env = input.env ?? process.env
  if (!hubSpotDeliveryEnabled(env) || !dealerMayUseHubSpotPha(input.dealer.slug)) return 'skipped'
  const fetchImpl = input.fetchImpl ?? fetch
  const lookup = await lookupHubSpotDestination(input.dealer, fetchImpl, env)
  if (lookup.status !== 'configured') return 'skipped'
  const payload = buildPhaHubSpotPayload(input.lead, input.sourceBrand)
  return deliverHubSpotPayload({
    url: lookup.url,
    submissionId: input.submissionId,
    payload,
    store: supabaseHubSpotDeliveryStore({ dealerId: input.dealer.id, submissionId: input.submissionId, destination: lookup, fetchImpl, env }),
    fetchImpl,
    sleep: input.sleep,
  })
}
