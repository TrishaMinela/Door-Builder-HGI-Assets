import { clearContactCookieHeader, contactFormCookie, contactFormCookieName, readContactFormSetting, setContactCookieHeader, type ContactFormSetting } from '../server/findMyDoorContactGate.js'
import { readDealerCredentials, readDealerSession } from '../server/dealerSession.js'

type Request = { method?: string; body?: unknown; headers?: Record<string, string | string[] | undefined> }
type Response = { status: (code: number) => Response; json: (body: unknown) => void; setHeader: (name: string, value: string) => void }

const header = (req: Request, name: string) => typeof req.headers?.[name] === 'string' ? req.headers[name] as string : ''

function parseBody(body: unknown): Record<string, unknown> {
  if (typeof body === 'string') {
    try {
      const parsed = JSON.parse(body) as unknown
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {}
    } catch { return {} }
  }
  return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {}
}

function setting(value: unknown): ContactFormSetting | null {
  return value === 'required' || value === 'skipped' ? value : null
}

/**
 * Find My Door contact-form tester switch.
 * The Dealer Mode cookie is the only authorization. The browser session cookie
 * records Required or Skip and is ignored without that session.
 */
export default async function handler(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Vary', 'Cookie')
  const method = req.method ?? ''
  if (!['GET', 'POST'].includes(method)) {
    res.setHeader('Allow', 'GET, POST')
    res.status(405).json({ error: 'Method not allowed.' })
    return
  }
  const credentials = readDealerCredentials()
  if (method === 'POST' && (!credentials || header(req, 'origin') !== credentials.origin)) {
    res.status(403).json({ error: 'Request not permitted.' })
    return
  }
  const cookie = header(req, 'cookie')
  const session = credentials ? readDealerSession(cookie) : { authenticated: false as const }
  if (!session.authenticated) {
    if (cookie.includes(`${contactFormCookieName}=`)) res.setHeader('Set-Cookie', clearContactCookieHeader())
    if (method === 'POST') { res.status(401).json({ error: 'Not authorized.' }); return }
    res.status(200).json({ authorized: false, contactForm: 'required' })
    return
  }
  if (method === 'GET') {
    res.status(200).json({ authorized: true, contactForm: readContactFormSetting(cookie) })
    return
  }
  const contactForm = setting(parseBody(req.body).contactForm)
  if (!contactForm) { res.status(400).json({ error: 'Contact form setting is invalid.' }); return }
  const token = contactFormCookie(contactForm, session.expiresAt)
  if (!token) { res.status(503).json({ error: 'Contact form setting is unavailable.' }); return }
  res.setHeader('Set-Cookie', setContactCookieHeader(token))
  res.status(200).json({ authorized: true, contactForm })
}
