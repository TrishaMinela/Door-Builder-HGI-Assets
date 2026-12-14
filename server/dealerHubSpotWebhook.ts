import { createDecipheriv, createHash } from 'node:crypto'
import { classifyTransportResult, postWebhookJson, validateWebhookUrl, type AttemptOutcome, type DeliveryErrorCode, type PostWebhook } from './safeWebhookTransport.js'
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
 * the saved Zapier dealer hooks) and is never sent to the browser. There is no
 * host allowlist (the real endpoint is not known yet): any public HTTPS host
 * passes validateWebhookUrl, the host must equal the webhook_host pinned when a
 * Super Admin saved it, and safeWebhookTransport re-checks every resolved
 * address at send time and never follows redirects.
 *
 * Runs after the lead is saved in Supabase and never changes the customer's
 * response, the master Zapier hook, the dealer's saved Zapier hook or email.
 * Every attempt is first recorded in dealer_lead_webhook_destination_deliveries;
 * unique indexes there allow one success and one in-flight attempt per
 * dealer + destination + submission ID, and attempt numbers are unique, so a
 * resubmitted form can never post the same lead twice. Without that ledger (for
 * example before the migration is applied) nothing is sent.
 *
 * Retries: only when the request certainly did not reach HubSpot (DNS failure,
 * connection refused / timed out before TLS) or HubSpot answered 429. Timeouts
 * or resets after the request was written, 5xx, 408 and 425 are recorded as
 * needs_review and never resent automatically; a Super Admin can resend from
 * the Portal after confirming. See classifyTransportResult.
 */
export const HUBSPOT_DELIVERY_ENV = 'DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED'
export const HUBSPOT_DESTINATION_TYPE = 'hubspot_webhook' as const
const DESTINATIONS = 'dealer_lead_webhook_destinations'
const DELIVERIES = 'dealer_lead_webhook_destination_deliveries'

export const HUBSPOT_MAX_ATTEMPTS = 3
export const HUBSPOT_ATTEMPT_TIMEOUT_MS = 8_000
/** Default waits before retry 2 and retry 3 when no Retry-After is supplied (or it is unreadable). */
export const HUBSPOT_BACKOFF_MS = [2_000, 6_000] as const
/**
 * The delivery runs in the background (waitUntil) of api/submit-door-builder,
 * whose maxDuration is 60 s. Retries stop once this much time has passed since
 * the delivery started, so even the slowest allowed run stays inside it:
 * 45 s budget + one 8 s attempt + ledger writes (5 s claim timeout) < 60 s.
 */
export const HUBSPOT_RETRY_BUDGET_MS = 45_000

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

let defaultPost: PostWebhook = postWebhookJson

/** Test hook: replaces the HTTPS sender. Pass nothing to restore the real one. */
export function setHubSpotTransportForTests(post?: PostWebhook) {
  defaultPost = post ?? postWebhookJson
}

/** Any public HTTPS webhook URL (generic rules, no host allowlist). Returns the normalised URL. */
export function validateHubSpotWebhookUrl(input: unknown): string {
  return validateWebhookUrl(input).href
}

export function hubSpotDestinationFingerprint(webhookUrl: string) {
  return createHash('sha256').update(validateHubSpotWebhookUrl(webhookUrl)).digest('hex')
}

export type HubSpotDestination = {
  destinationId: string
  url: string
  host: string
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
    const host = validateWebhookUrl(url).host
    // The host pinned when the Super Admin saved the URL must still match.
    if (typeof row.webhook_host !== 'string' || row.webhook_host !== host) return { status: 'unreadable' }
    return { status: 'configured', destinationId: String(row.id), url, host, fingerprint: hubSpotDestinationFingerprint(url), payloadFormat: PHA_HUBSPOT_PAYLOAD_FORMAT }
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
    select: 'id,enabled,payload_format,webhook_host,webhook_ciphertext,webhook_iv,webhook_auth_tag,credential_key_version',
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

export type { DeliveryErrorCode }
export type FinishedStatus = 'succeeded' | 'failed' | 'needs_review'

export type HubSpotDeliveryStore = {
  /** Inserts the attempt row. 'duplicate' when this submission already succeeded or is in flight. */
  claimAttempt(input: { attemptNumber: number; payload: PhaHubSpotPayload }): Promise<'claimed' | 'duplicate' | 'unrecorded'>
  finishAttempt(input: { attemptNumber: number; status: FinishedStatus; httpStatus: number | null; errorCode: DeliveryErrorCode | null }): Promise<void>
  recordDestinationResult(input: { status: FinishedStatus; httpStatus: number | null; errorCode: DeliveryErrorCode | null }): Promise<void>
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

/** HTTP-only view of the retry table (see classifyTransportResult). */
export function classifyHubSpotResponse(status: number, retryAfter: string | null = null): AttemptOutcome {
  return classifyTransportResult({ kind: 'response', status, retryAfter })
}

export type HubSpotDeliveryResult = 'succeeded' | 'failed' | 'needs_review' | 'duplicate' | 'unrecorded' | 'field_too_long'

export async function deliverHubSpotPayload(input: {
  url: string
  pinnedHost: string
  submissionId: string
  payload: PhaHubSpotPayload
  store: HubSpotDeliveryStore
  post?: PostWebhook
  sleep?: (ms: number) => Promise<void>
  maxAttempts?: number
  timeoutMs?: number
  budgetMs?: number
  now?: () => number
}): Promise<HubSpotDeliveryResult> {
  const post = input.post ?? defaultPost
  const sleep = input.sleep ?? defaultSleep
  const maxAttempts = input.maxAttempts ?? HUBSPOT_MAX_ATTEMPTS
  const timeoutMs = input.timeoutMs ?? HUBSPOT_ATTEMPT_TIMEOUT_MS
  const budgetMs = input.budgetMs ?? HUBSPOT_RETRY_BUDGET_MS
  const now = input.now ?? Date.now
  const startedAt = now()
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
      outcome = classifyTransportResult(await post({
        url: destination,
        pinnedHost: input.pinnedHost,
        body,
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': input.submissionId },
        timeoutMs,
      }))
    } catch {
      // The sender itself threw: we cannot prove nothing went out.
      outcome = { kind: 'needs_review', httpStatus: null, errorCode: 'NETWORK_ERROR' }
    }

    if (outcome.kind === 'succeeded') {
      await input.store.finishAttempt({ attemptNumber, status: 'succeeded', httpStatus: outcome.httpStatus, errorCode: null })
      await input.store.recordDestinationResult({ status: 'succeeded', httpStatus: outcome.httpStatus, errorCode: null })
      return 'succeeded'
    }
    if (outcome.kind === 'needs_review') {
      await input.store.finishAttempt({ attemptNumber, status: 'needs_review', httpStatus: outcome.httpStatus, errorCode: outcome.errorCode })
      await input.store.recordDestinationResult({ status: 'needs_review', httpStatus: outcome.httpStatus, errorCode: outcome.errorCode })
      console.warn('[hubspot-webhook] needs_review', { submissionId: input.submissionId, attemptNumber, httpStatus: outcome.httpStatus, errorCode: outcome.errorCode })
      return 'needs_review'
    }
    await input.store.finishAttempt({ attemptNumber, status: 'failed', httpStatus: outcome.httpStatus, errorCode: outcome.errorCode })
    if (outcome.kind === 'failed' || attemptNumber === maxAttempts) {
      await input.store.recordDestinationResult({ status: 'failed', httpStatus: outcome.httpStatus, errorCode: outcome.errorCode })
      return 'failed'
    }
    const waitMs = outcome.retryAfterMs ?? HUBSPOT_BACKOFF_MS[attemptNumber - 1] ?? HUBSPOT_BACKOFF_MS[HUBSPOT_BACKOFF_MS.length - 1]
    // Bounded by the function's maxDuration: never start another attempt after the budget.
    if (now() - startedAt + waitMs >= budgetMs) {
      await input.store.recordDestinationResult({ status: 'failed', httpStatus: outcome.httpStatus, errorCode: outcome.errorCode })
      console.warn('[hubspot-webhook] retry skipped: time budget used', { submissionId: input.submissionId, attemptNumber })
      return 'failed'
    }
    await sleep(waitMs)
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
  post?: PostWebhook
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
    pinnedHost: lookup.host,
    submissionId: input.submissionId,
    payload,
    store: supabaseHubSpotDeliveryStore({ dealerId: input.dealer.id, submissionId: input.submissionId, destination: lookup, fetchImpl, env }),
    post: input.post,
    sleep: input.sleep,
  })
}
