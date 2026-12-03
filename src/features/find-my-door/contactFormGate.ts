export type ContactFormSetting = 'required' | 'skipped'

export type ContactGateState = {
  authorized: boolean
  contactForm: ContactFormSetting
}

/**
 * Temporary public switch on the Find My Door landing screen.
 * Set this to false to hide the switch and require the contact form again.
 */
export const FIND_MY_DOOR_PUBLIC_CONTACT_SWITCH = true

const PUBLIC_CONTACT_SWITCH_KEY = 'hgi-find-my-door-contact-switch'

export const defaultContactGate: ContactGateState = { authorized: false, contactForm: 'required' }

/** A server payload cannot mark the visitor authorized unless that boolean is true. */
export function contactGateFromServer(value: unknown): ContactGateState {
  if (!value || typeof value !== 'object') return defaultContactGate
  const record = value as Record<string, unknown>
  if (record.authorized !== true) return defaultContactGate
  return { authorized: true, contactForm: record.contactForm === 'skipped' ? 'skipped' : 'required' }
}

export function readPublicContactSetting(): ContactFormSetting {
  if (!FIND_MY_DOOR_PUBLIC_CONTACT_SWITCH) return 'required'
  try {
    return sessionStorage.getItem(PUBLIC_CONTACT_SWITCH_KEY) === 'skipped' ? 'skipped' : 'required'
  } catch {
    return 'required'
  }
}

export function writePublicContactSetting(setting: ContactFormSetting) {
  try {
    if (!FIND_MY_DOOR_PUBLIC_CONTACT_SWITCH || setting !== 'skipped') sessionStorage.removeItem(PUBLIC_CONTACT_SWITCH_KEY)
    else sessionStorage.setItem(PUBLIC_CONTACT_SWITCH_KEY, 'skipped')
  } catch {
    // Private browsing can block storage. The in-memory choice still applies for this view.
  }
}

/** While the public switch is on, only that session choice skips the form. Turning the constant off restores the dealer-session rule. */
export function resolveContactFormSkip(enabled: boolean, publicSetting: ContactFormSetting, gate: ContactGateState) {
  if (enabled) return publicSetting === 'skipped'
  return gate.authorized === true && gate.contactForm === 'skipped'
}

export function skipFindMyDoorContact(gate: ContactGateState, publicSetting: ContactFormSetting = 'required') {
  return resolveContactFormSkip(FIND_MY_DOOR_PUBLIC_CONTACT_SWITCH, publicSetting, gate)
}

/** Dealer Mode presentation stays on unless the visitor turns the contact form off. */
export function presentFindMyDoorAsDealer(dealerMode: boolean, gate: ContactGateState, publicSetting: ContactFormSetting = 'required') {
  return dealerMode && !skipFindMyDoorContact(gate, publicSetting)
}

export function findMyDoorShowsContactForm(dealerMode: boolean, gate: ContactGateState, publicSetting: ContactFormSetting = 'required') {
  return !dealerMode && !skipFindMyDoorContact(gate, publicSetting)
}

export async function loadContactGate(signal?: AbortSignal): Promise<ContactGateState> {
  try {
    const response = await fetch('/api/find-my-door-contact-form', { method: 'GET', credentials: 'same-origin', cache: 'no-store', signal })
    if (!response.ok) return defaultContactGate
    return contactGateFromServer(await response.json())
  } catch {
    return defaultContactGate
  }
}

export async function saveContactGate(contactForm: ContactFormSetting, signal?: AbortSignal): Promise<ContactGateState | null> {
  try {
    const response = await fetch('/api/find-my-door-contact-form', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contactForm }),
      signal,
    })
    const data: unknown = await response.json().catch(() => null)
    if (response.status === 401 || response.status === 403) return defaultContactGate
    if (!response.ok) return null
    return contactGateFromServer(data)
  } catch {
    return null
  }
}
