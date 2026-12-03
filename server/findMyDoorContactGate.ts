import { createHmac, timingSafeEqual } from 'node:crypto'
import { readDealerCredentials, readDealerSession, type DealerCredentials } from './dealerSession.js'

export const contactFormCookieName = '__Host-hgi-fmd-contact'
export type ContactFormSetting = 'required' | 'skipped'

function contactKey(credentials: DealerCredentials) {
  return createHmac('sha256', Buffer.from(credentials.secret, 'hex')).update(JSON.stringify(['hgi-fmd-contact-v1', credentials.origin, credentials.password])).digest()
}

function signContact(credentials: DealerCredentials, value: string) {
  return createHmac('sha256', contactKey(credentials)).update(value).digest('hex')
}

function cookieValue(cookieHeader: string) {
  return cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${contactFormCookieName}=`))?.slice(contactFormCookieName.length + 1) ?? ''
}

/** Skip is valid only for the same signed Dealer Mode session. Anything else stays required. */
export function readContactFormSetting(cookieHeader: string, now = Date.now()): ContactFormSetting {
  const session = readDealerSession(cookieHeader, now)
  const credentials = readDealerCredentials()
  if (!session.authenticated || !credentials) return 'required'
  const match = /^v1\.(\d{13})\.(required|skipped)\.([a-f0-9]{64})$/.exec(cookieValue(cookieHeader))
  if (!match) return 'required'
  const expiresAt = Number(match[1])
  if (expiresAt !== session.expiresAt || expiresAt <= now) return 'required'
  const payload = `v1.${expiresAt}.${match[2]}`
  const expected = Buffer.from(signContact(credentials, payload), 'hex')
  const actual = Buffer.from(match[3], 'hex')
  if (expected.length !== actual.length || !timingSafeEqual(actual, expected)) return 'required'
  return match[2] as ContactFormSetting
}

export function contactFormCookie(setting: ContactFormSetting, expiresAt: number, now = Date.now()) {
  const credentials = readDealerCredentials()
  if (!credentials || expiresAt <= now) return null
  const payload = `v1.${expiresAt}.${setting}`
  return `${payload}.${signContact(credentials, payload)}`
}

export function setContactCookieHeader(token: string) {
  return `${contactFormCookieName}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict`
}

export function clearContactCookieHeader() {
  return `${contactFormCookieName}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`
}
