/** The sentence on the quote form. Recorded with the answer so the saved lead shows the words the customer saw. */
export const CONTACT_CONSENT_WORDING = 'I agree to be contacted about this door configuration.'

/**
 * Separate marketing, phone, text, and email opt-in. Not shown and not saved.
 * Leave this false until the wording and the Lead Perfection field names are confirmed.
 */
export const MARKETING_OPT_IN_ENABLED = false

/** Proposal only. Not shown while MARKETING_OPT_IN_ENABLED is false. */
export const PROPOSED_MARKETING_OPT_IN_WORDING = 'I agree that Eurotech may contact me by phone, text, and email about this door request, including automated calls and texts. I can submit this request without checking this box. Message and data rates may apply.'

export type RecordedContactConsent = {
  accepted: boolean
  wording: string
  recordedAt: string
}

/** A real checkbox answer only. Anything else, including a missing answer, is not recorded and is not treated as yes. */
export function recordedContactConsent(value: unknown, recordedAt: string): RecordedContactConsent | null {
  if (typeof value !== 'boolean') return null
  return { accepted: value, wording: CONTACT_CONSENT_WORDING, recordedAt }
}
