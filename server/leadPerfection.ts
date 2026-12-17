export const EUROTECH = 'f465dcd5-018b-4f48-a814-aa6072893144'
/** Euro-Tech's own Lead Perfection source. Pedro Calcada confirmed 710 on 16 December 2026. */
export const EUROTECH_LP = { dealerId: EUROTECH, slug: 'euro-tech', srs_id: 710 } as const
const endpoint = 'https://lppost.leadperfection.com/g234/addlead'
type Env = Record<string, string | undefined>
export function eligible(id: string | null, slug: string, env: Env, submissionId: string) {
  // Off unless this flag is exactly "true". Missing, false, and every other value do not post.
  return id === EUROTECH_LP.dealerId && slug === EUROTECH_LP.slug && env.LP_DELIVERY_ENABLED === 'true'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(submissionId)
    && env.LP_ONLY_SUBMISSION_ID === submissionId
    && env.SUPABASE_URL?.replace(/\/+$/, '') === 'https://udbcnpjtwhmjzpjjhoph.supabase.co'
}

const lowercaseSubmissionId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** Approved Euro-Tech test inbox only. Unset LP_ONLY_TEST_EMAIL leaves the visitor submission id unchanged. */
export function resolveApprovedTestSubmissionId(
  submissionId: string,
  dealer: { id?: string | null; slug?: string | null } | null | undefined,
  email: string,
  env: Env,
) {
  const testEmail = typeof env.LP_ONLY_TEST_EMAIL === 'string' ? env.LP_ONLY_TEST_EMAIL.trim().toLowerCase() : ''
  const approvedId = env.LP_ONLY_SUBMISSION_ID
  if (
    testEmail
    && env.LP_DELIVERY_ENABLED === 'true'
    && dealer?.id === EUROTECH_LP.dealerId
    && dealer?.slug === EUROTECH_LP.slug
    && env.SUPABASE_URL?.replace(/\/+$/, '') === 'https://udbcnpjtwhmjzpjjhoph.supabase.co'
    && typeof approvedId === 'string'
    && lowercaseSubmissionId.test(approvedId)
    && email.trim().toLowerCase() === testEmail
  ) return approvedId
  return submissionId
}

type Lead = {
  submission_id: string; dealer_id: string; first_name: string; last_name: string
  phone: string; email: string; zip: string; comments: string | null; door_configuration: object
  utm_content?: string | null; utm_term?: string | null
}
type Settings = { enabled: boolean }

function field(value: string, limit: number, required = true) {
  if (typeof value !== 'string' || (required && !value.trim()) || value.length > limit) throw Error('Invalid field')
  return value.trim()
}

function describe(value: unknown, indent = ''): string {
  if (value === null || typeof value !== 'object') return String(value)
  const entries = Object.entries(value)
  if (!entries.length) return Array.isArray(value) ? '[]' : '{}'
  return entries.map(([key, item]) => {
    const label = Array.isArray(value) ? String(Number(key) + 1) : key.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ').toLowerCase()
    const nested = item && typeof item === 'object' && Object.keys(item).length
    return indent + label + (nested ? ':\n' : ': ') + describe(item, indent + '  ')
  }).join('\n')
}

function withoutContactConsent(value: object) {
  if (!value || typeof value !== 'object' || !('contactConsent' in value)) return value
  const copy: Record<string, unknown> = { ...value }
  delete copy.contactConsent
  return copy
}

function optionalText(value: unknown, limit: number) {
  if (value == null || value === '') return undefined
  if (typeof value !== 'string') throw Error('Invalid field')
  const trimmed = value.trim()
  if (!trimmed) return undefined
  if (trimmed.length > limit) throw Error('Invalid field')
  return trimmed
}

export function mapLead(lead: Lead) {
  if (lead.dealer_id !== EUROTECH_LP.dealerId) throw Error('Invalid source')
  const srs_id = EUROTECH_LP.srs_id
  const phone1 = field(lead.phone, 64).replace(/[ ().+-]/g, '')
  if (!/^\d{7,15}$/.test(phone1) || !lead.door_configuration) throw Error('Invalid lead')
  const details = 'Customer comments: ' + (lead.comments || '(none)') +
    '\nDoor configuration:\n' + describe(withoutContactConsent(lead.door_configuration))
  // Keep the entire snapshot together when possible. Never drop overflow.
  if (details.length > 10000) throw Error('Manual review required')
  let split = details.length <= 2000 ? details.length : details.length <= 8000 ? 0 : 2000
  // Prefer a whole line at the boundary when the remaining text still fits.
  if (details.length > 8000) {
    const boundary = details.lastIndexOf('\n', 1999) + 1
    if (boundary >= details.length - 8000) split = boundary
  }
  if (split && split < details.length && /[\uD800-\uDBFF]/.test(details[split - 1])) split--
  if (details.length - split > 8000) throw Error('Manual review required')
  // LP Post leaves a blank optional field off the JSON. Do not send "" or null.
  const utm_content = optionalText(lead.utm_content, 1000)
  const utm_term = optionalText(lead.utm_term, 1000)
  return {
    firstname: field(lead.first_name, 25, false), lastname: field(lead.last_name, 25, false),
    email: field(lead.email, 100), phone1, zip: field(lead.zip, 15),
    sender: 'Home Guard Industries', srs_id, LogNumber: field(lead.submission_id, 50),
    WebsiteOrigin: 'https://www.hgidoorbuilder.com/',
    ...(utm_content ? { utm_content } : {}),
    ...(utm_term ? { utm_term } : {}),
    notes: split ? details.slice(0, split) : 'See Comments for customer comments and door configuration.',
    ...(split < details.length ? { Comments: details.slice(split) } : {}),
  }
}

export type LpTracking = { utm_content?: string; utm_term?: string }

/** Real Euro-Tech visit values only. Consent flags on a quote request are ignored. */
export function visitTracking(source: Record<string, unknown>): LpTracking {
  const tracking: LpTracking = {}
  for (const key of ['utm_content', 'utm_term'] as const) {
    const value = source[key]
    if (typeof value === 'string') tracking[key] = value
  }
  return tracking
}

export async function deliver(lead: Lead, slug: string, env: Env, request: typeof fetch) {
  if (!eligible(lead.dealer_id, slug, env, lead.submission_id) || !env.SUPABASE_SERVICE_ROLE_KEY) return 'disabled'
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  const db = (path: string, method = 'GET', data?: object) =>
    request('https://udbcnpjtwhmjzpjjhoph.supabase.co/rest/v1/lp_' + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(4000),
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: data && JSON.stringify(data),
    })
  const response = await db('settings?dealer_id=eq.' + EUROTECH_LP.dealerId)
  if (!response.ok) throw Error('Settings unavailable')
  const [settings] = await response.json() as Settings[]
  if (settings?.enabled !== true) return 'disabled'
  const submission_id = lead.submission_id
  // Unique insert commits before POST. An interrupted worker leaves a reviewable claim.
  const claim = await db('deliveries', 'POST', { submission_id, dealer_id: EUROTECH_LP.dealerId })
  if (claim.status === 409) return 'duplicate'
  if (claim.status !== 201) throw Error('Claim unavailable')
  let status = 'invalid'
  let lead_id: string | null = null
  let http_status: number | null = null
  try {
    const body = JSON.stringify(mapLead(lead))
    status = 'review'
    const result = await request(endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json' }, body,
    })
    http_status = result.status
    const reply = await result.json()
    const match = typeof reply.message === 'string' && /^lead added:\s*(\d+)$/i.exec(reply.message.trim())
    if (result.ok && reply.status === 'OK' && match) {
      status = 'succeeded'
      lead_id = match[1]
    } else if (reply.status === 'fail') status = 'failed'
  } catch { /* Validation never sent. Any transport or parsing failure needs reconciliation. */ }
  const saved = await db('deliveries?submission_id=eq.' + encodeURIComponent(submission_id), 'PATCH', { status, lead_id, http_status })
  if (!saved.ok) throw Error('Check pending claim')
  return status
}
