export type ContactFormSetting = 'required' | 'skipped'

export type ContactGateState = {
  authorized: boolean
  contactForm: ContactFormSetting
}

export const defaultContactGate: ContactGateState = { authorized: false, contactForm: 'required' }

/** Server JSON is the only input. URL flags and storage are not consulted. */
export function contactGateFromServer(value: unknown): ContactGateState {
  if (!value || typeof value !== 'object') return defaultContactGate
  const record = value as Record<string, unknown>
  if (record.authorized !== true) return defaultContactGate
  return { authorized: true, contactForm: record.contactForm === 'skipped' ? 'skipped' : 'required' }
}

export function skipFindMyDoorContact(gate: ContactGateState) {
  return gate.authorized === true && gate.contactForm === 'skipped'
}

/** Dealer Mode presentation stays on unless an authorized tester explicitly skips the form. */
export function presentFindMyDoorAsDealer(dealerMode: boolean, gate: ContactGateState) {
  return dealerMode && !skipFindMyDoorContact(gate)
}

export function findMyDoorShowsContactForm(dealerMode: boolean, gate: ContactGateState) {
  return !dealerMode && !skipFindMyDoorContact(gate)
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
