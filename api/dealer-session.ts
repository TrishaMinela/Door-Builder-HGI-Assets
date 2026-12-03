import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { dealerCookieName, dealerSessionTtlSeconds, readDealerCredentials, readDealerSession, signDealerValue } from '../server/dealerSession.js'

type Request = { method?: string; body?: unknown; headers?: Record<string, string | string[] | undefined> }
type Response = { status: (code: number) => Response; json: (body: unknown) => void; setHeader: (name: string, value: string) => void }
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const header = (req: Request, name: string) => typeof req.headers?.[name] === 'string' ? req.headers[name] as string : ''
const attempts = new Map<string, { count: number; until: number }>()
// Defense in depth only: cold starts/other instances do not share these counters.
// Use a Vercel Firewall rate-limit rule for deployment-wide guessing protection.
function allowed(ip: string, now: number) {
  for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key)
  const key = hash(ip)
  const existing = attempts.get(key)
  if (!existing && attempts.size >= 5000) return false
  const value = existing ?? { count: 0, until: now + 900000 }
  value.count++
  attempts.set(key, value)
  return value.count <= 5
}

/** Stateless convenience session. No database or external authentication calls. */
export default async function handler(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Vary', 'Cookie')
  const clear = () => res.setHeader('Set-Cookie', `${dealerCookieName}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`)
  const credentials = readDealerCredentials()
  // Require a separate randomly generated 256-bit hex signing secret.
  if (!credentials) {
    res.status(503).json({ error: 'Dealer Mode is unavailable. Please try again later.' }); return
  }
  const { password, origin } = credentials
  if (!['GET', 'POST', 'DELETE'].includes(req.method ?? '')) {
    res.setHeader('Allow', 'GET, POST, DELETE'); res.status(405).json({ error: 'Method not allowed.' }); return
  }
  if (req.method !== 'GET' && header(req, 'origin') !== origin) {
    res.status(403).json({ error: 'Request not permitted.' }); return
  }
  try {
    if (req.method === 'DELETE') {
      // Clears this browser's cookie. Stateless tokens cannot be individually
      // revoked: a copied token remains valid until expiry or credential rotation.
      clear(); res.status(200).json({ authenticated: false }); return
    }
    if (req.method === 'GET') {
      const current = readDealerSession(header(req, 'cookie'))
      if (!current.authenticated) { clear(); res.status(200).json({ authenticated: false }); return }
      res.status(200).json({ authenticated: true, expiresAt: current.expiresAt }); return
    }
    // Vercel overwrites this header; never trust a caller-supplied X-Forwarded-For.
    const ip = header(req, 'x-vercel-forwarded-for')
    if (!ip) throw new Error('Trusted client identity unavailable')
    if (!allowed(ip, Date.now())) { res.setHeader('Retry-After', '900'); res.status(429).json({ error: 'Too many attempts. Please wait 15 minutes and try again.' }); return }
    const body = req.body
    const supplied = body && typeof body === 'object' && 'password' in body ? body.password : null
    if (typeof supplied !== 'string' || supplied.length > 256 || !timingSafeEqual(Buffer.from(hash(supplied), 'hex'), Buffer.from(hash(password), 'hex'))) {
      res.status(401).json({ error: 'Incorrect password. Please try again.' }); return
    }
    const expiresAt = Date.now() + dealerSessionTtlSeconds * 1000
    const payload = `v1.${expiresAt}.${randomBytes(16).toString('hex')}`
    const id = `${payload}.${signDealerValue(credentials, payload)}`
    // Persistent device cookie. Closing the browser keeps Dealer Mode until
    // Exit Dealer Mode or this absolute expiry. GET checks do not renew it.
    res.setHeader('Set-Cookie', `${dealerCookieName}=${id}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${dealerSessionTtlSeconds}`)
    res.status(200).json({ authenticated: true, expiresAt })
  } catch {
    res.status(503).json({ error: 'Dealer Mode is unavailable. Please try again later.' })
  }
}
