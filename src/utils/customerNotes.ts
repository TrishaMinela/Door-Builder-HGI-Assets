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
