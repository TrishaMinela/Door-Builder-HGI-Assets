// Customer notes limit for Prairie Home Alliance / Peoria Siding & Window (psw) only.
// HubSpot rejects text properties over 500 characters, so the PSW quote form shows
// a counter and blocks submitting over 500, and the server refuses it too.
// Every other dealer and the main HGI visualizer keep unlimited notes.
export const PSW_NOTES_MAX_CHARS = 500
export const NOTES_LIMIT_DEALER_SLUGS: ReadonlySet<string> = new Set(['psw'])

/** The notes limit for this dealer link, or null when notes are not limited. */
export function customerNotesLimit(dealerSlug: string | null | undefined): number | null {
  return typeof dealerSlug === 'string' && NOTES_LIMIT_DEALER_SLUGS.has(dealerSlug) ? PSW_NOTES_MAX_CHARS : null
}

/** Characters as HubSpot counts them (Unicode code points) after trimming. */
export function customerNotesLength(notes: string) {
  return [...notes.trim()].length
}

export function customerNotesTooLong(notes: string, dealerSlug: string | null | undefined) {
  const limit = customerNotesLimit(dealerSlug)
  return limit !== null && customerNotesLength(notes) > limit
}

export const NOTES_TOO_LONG_MESSAGE = `Please shorten your notes to ${PSW_NOTES_MAX_CHARS} characters or fewer.`

/** Find My Door writes its own note (not typed by the customer). Keep it inside the limit for limited dealers. */
export function fitGeneratedNote(note: string, dealerSlug: string | null | undefined) {
  const limit = customerNotesLimit(dealerSlug)
  const chars = [...note.trim()]
  if (limit === null || chars.length <= limit) return note.trim()
  return chars.slice(0, limit - 1).join('').trimEnd() + '…'
}

// PSW only: customer name and email limits, so the HubSpot first_name, last_name
// and email fields (limit 500) can never be too long. Other dealers unchanged.
// The quote form asks for one "Full name", which is split into first name (first
// word) and last name (the rest). Limiting the full name to 100 characters keeps
// both parts at 100 or fewer.
export const PSW_NAME_MAX_CHARS = 100
export const PSW_EMAIL_MAX_CHARS = 254

export function pswContactLimitsApply(dealerSlug: string | null | undefined) {
  return typeof dealerSlug === 'string' && NOTES_LIMIT_DEALER_SLUGS.has(dealerSlug)
}

const chars = (value: unknown) => typeof value === 'string' ? [...value.trim()].length : 0

export function splitFullName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  return { firstName: parts[0] ?? '', lastName: parts.slice(1).join(' ') }
}

export const NAME_TOO_LONG_MESSAGE = `Please shorten your name to ${PSW_NAME_MAX_CHARS} characters or fewer.`
export const EMAIL_TOO_LONG_MESSAGE = `Please shorten your email to ${PSW_EMAIL_MAX_CHARS} characters or fewer.`

/** Client: error for the Full name field, or null. */
export function customerNameTooLong(fullName: string, dealerSlug: string | null | undefined) {
  return pswContactLimitsApply(dealerSlug) && chars(fullName) > PSW_NAME_MAX_CHARS
}

/** Client: error for the Email field, or null. */
export function customerEmailTooLong(email: string, dealerSlug: string | null | undefined) {
  return pswContactLimitsApply(dealerSlug) && chars(email) > PSW_EMAIL_MAX_CHARS
}

/**
 * Server: checks every value that can land in HubSpot's first_name, last_name
 * and email: the submitted first_name/last_name, the split of full_name, and
 * the email. Returns the message for the first problem, or null.
 */
export function pswContactLengthError(fields: { first_name?: unknown; last_name?: unknown; full_name?: unknown; email?: unknown }, dealerSlug: string | null | undefined): string | null {
  if (!pswContactLimitsApply(dealerSlug)) return null
  const split = splitFullName(typeof fields.full_name === 'string' ? fields.full_name : '')
  if (chars(fields.full_name) > PSW_NAME_MAX_CHARS || chars(fields.first_name) > PSW_NAME_MAX_CHARS || chars(fields.last_name) > PSW_NAME_MAX_CHARS
    || chars(split.firstName) > PSW_NAME_MAX_CHARS || chars(split.lastName) > PSW_NAME_MAX_CHARS) return NAME_TOO_LONG_MESSAGE
  if (chars(fields.email) > PSW_EMAIL_MAX_CHARS) return EMAIL_TOO_LONG_MESSAGE
  return null
}
