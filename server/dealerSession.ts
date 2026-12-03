import { createHmac, timingSafeEqual } from 'node:crypto'

export const dealerCookieName = '__Host-hgi-dealer'
export const dealerSessionTtlSeconds = 30 * 24 * 60 * 60

export type DealerCredentials = { password: string; origin: string; secret: string }

export function readDealerCredentials(): DealerCredentials | null {
  const password = process.env.DEALER_MODE_PASSWORD
  const origin = process.env.DEALER_MODE_ORIGIN || 'https://www.hgidoorbuilder.com'
  const secret = process.env.DEALER_MODE_SESSION_SECRET
  if (!password || !secret || !/^[a-fA-F0-9]{64}$/.test(secret) || secret === password) return null
  return { password, origin, secret }
}

export function signDealerValue(credentials: DealerCredentials, value: string) {
  const signingKey = createHmac('sha256', Buffer.from(credentials.secret, 'hex')).update(JSON.stringify(['hgi-dealer-v1', credentials.origin, credentials.password])).digest()
  return createHmac('sha256', signingKey).update(value).digest('hex')
}

/** Verifies the Dealer Mode cookie. A missing or invalid cookie is not a session. */
export function readDealerSession(cookieHeader: string, now = Date.now()): { authenticated: true; expiresAt: number } | { authenticated: false } {
  const credentials = readDealerCredentials()
  if (!credentials) return { authenticated: false }
  const session = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${dealerCookieName}=`))?.slice(dealerCookieName.length + 1) ?? ''
  const match = /^v1\.(\d{13})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(session)
  const expiresAt = match ? Number(match[1]) : 0
  if (!match || expiresAt <= now || expiresAt > now + dealerSessionTtlSeconds * 1000) return { authenticated: false }
  const expected = Buffer.from(signDealerValue(credentials, session.slice(0, session.lastIndexOf('.'))), 'hex')
  const actual = Buffer.from(match[3], 'hex')
  if (expected.length !== actual.length || !timingSafeEqual(actual, expected)) return { authenticated: false }
  return { authenticated: true, expiresAt }
}
