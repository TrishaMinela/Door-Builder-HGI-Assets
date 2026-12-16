import type { ContactForm } from '../../types'
import { saveDoorBuilderDraft, type DoorBuilderDraftConfiguration } from '../../utils/doorBuilderDraft'
import type { EntranceDetection } from '../home-visualizer/entranceFitStrategy'

import { embeddedDealer } from '../../embed/route.js'
import { handoff } from '../../embed/session.js'

const launchStorage = () => embeddedDealer ? handoff : sessionStorage

export const FIND_MY_DOOR_LAUNCH_KEY = 'hgi-find-my-door-launch'
export const FIND_MY_DOOR_CONTACT_KEY = 'hgi-find-my-door-contact'
export const FIND_MY_DOOR_VISUALIZE_KEY = 'hgi-find-my-door-visualize'

export type FindMyDoorLaunch = {
  contact: ContactForm
  mode: 'review' | 'visualize'
  photoKey: string
  photoName: string
  detection: EntranceDetection | null
  sent: boolean
  lead: { id: string; signature: string } | null
  popularStyleId: string
}

function emptyContact(): ContactForm {
  return { fullName: '', email: '', phone: '', zip: '', notes: '' }
}

function readContact(value: string | null): ContactForm {
  if (!value) return emptyContact()
  try {
    const parsed = JSON.parse(value) as Partial<ContactForm>
    const contact = emptyContact()
    for (const key of Object.keys(contact) as (keyof ContactForm)[]) {
      if (typeof parsed[key] === 'string') contact[key] = parsed[key]
    }
    return contact
  } catch {
    return emptyContact()
  }
}

function readVisualizePayload() {
  const empty = { photoKey: '', photoName: '', detection: null as EntranceDetection | null, sent: false, lead: null as { id: string; signature: string } | null, popularStyleId: '' }
  try {
    const raw = launchStorage().getItem(FIND_MY_DOOR_VISUALIZE_KEY)
    if (!raw) return empty
    const parsed = JSON.parse(raw) as Partial<typeof empty>
    const detection = parsed.detection && typeof parsed.detection === 'object' ? parsed.detection : null
    const lead = parsed.lead && typeof parsed.lead.id === 'string' && typeof parsed.lead.signature === 'string' ? parsed.lead : null
    return {
      photoKey: typeof parsed.photoKey === 'string' ? parsed.photoKey : '',
      photoName: typeof parsed.photoName === 'string' ? parsed.photoName : '',
      detection,
      sent: parsed.sent === true,
      lead,
      popularStyleId: typeof parsed.popularStyleId === 'string' ? parsed.popularStyleId : '',
    }
  } catch {
    return empty
  }
}

/** Read on builder startup. Clear from an effect so a development double-render still sees the flag. */
export function readFindMyDoorLaunch(): FindMyDoorLaunch | null {
  try {
    const flag = launchStorage().getItem(FIND_MY_DOOR_LAUNCH_KEY)
    if (flag !== '1' && flag !== 'visualize') return null
    const visualize = flag === 'visualize' || embeddedDealer ? readVisualizePayload() : null
    return {
      contact: readContact(launchStorage().getItem(FIND_MY_DOOR_CONTACT_KEY)),
      mode: flag === 'visualize' ? 'visualize' : 'review',
      photoKey: visualize?.photoKey ?? '',
      photoName: visualize?.photoName ?? '',
      detection: visualize?.detection ?? null,
      sent: visualize?.sent === true,
      lead: visualize?.lead ?? null,
      popularStyleId: visualize?.popularStyleId ?? '',
    }
  } catch {
    return null
  }
}

export function clearFindMyDoorLaunch() {
  try {
    launchStorage().removeItem(FIND_MY_DOOR_LAUNCH_KEY)
    launchStorage().removeItem(FIND_MY_DOOR_CONTACT_KEY)
    launchStorage().removeItem(FIND_MY_DOOR_VISUALIZE_KEY)
  } catch {
    // Storage may be blocked. The in-memory launch still opens the builder.
  }
}

export function findMyDoorHref(dealerSlug: string | null) {
  return dealerSlug ? `/findmydoor?dealer=${encodeURIComponent(dealerSlug)}` : '/findmydoor'
}

function prepareDraft(draft: DoorBuilderDraftConfiguration) {
  if (embeddedDealer) {
    const session = launchStorage()
    const original = JSON.stringify(draft)
    if (session.getItem('original') !== original) {
      session.setItem('original', original)
      session.removeItem('builderStep')
      session.removeItem('builderContact')
      session.removeItem('initialConfiguration')
      saveDoorBuilderDraft(draft)
    }
    session.removeItem('builderScreen')
    session.removeItem('builderAction')
  } else saveDoorBuilderDraft(draft)
}

export function launchBuilder(draft: DoorBuilderDraftConfiguration, contact: ContactForm, dealerSlug: string | null, photo?: Pick<FindMyDoorLaunch, 'photoKey' | 'photoName' | 'sent'>) {
  prepareDraft(draft)
  launchStorage().setItem(FIND_MY_DOOR_LAUNCH_KEY, '1')
  launchStorage().setItem(FIND_MY_DOOR_CONTACT_KEY, JSON.stringify(contact))
  if (embeddedDealer && photo) handoff.setItem(FIND_MY_DOOR_VISUALIZE_KEY, JSON.stringify(photo))
  else launchStorage().removeItem(FIND_MY_DOOR_VISUALIZE_KEY)
  if (embeddedDealer) { window.dispatchEvent(new Event('hgi:customize')); return }
  window.location.assign(dealerSlug ? `/${dealerSlug}` : '/')
}

/** Open the Builder visualizer with this preset, the stored house photo, and the reading already on file. */
export function launchVisualizer(draft: DoorBuilderDraftConfiguration, contact: ContactForm, dealerSlug: string | null, handoff: { photoKey: string; photoName: string; detection: EntranceDetection | null; sent: boolean; lead: { id: string; signature: string } | null; popularStyleId: string }) {
  prepareDraft(draft)
  launchStorage().setItem(FIND_MY_DOOR_LAUNCH_KEY, 'visualize')
  launchStorage().setItem(FIND_MY_DOOR_CONTACT_KEY, JSON.stringify(contact))
  launchStorage().setItem(FIND_MY_DOOR_VISUALIZE_KEY, JSON.stringify(handoff))
  if (embeddedDealer) { window.dispatchEvent(new Event('hgi:customize')); return }
  window.location.assign(dealerSlug ? `/${dealerSlug}` : '/')
}
