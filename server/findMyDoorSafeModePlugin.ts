import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { appendFileSync, mkdirSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname } from 'node:path'
import type { ViteDevServer } from 'vite'
import recommendDoor from '../api/recommend-door'
import detectEntrance from '../api/detect-entrance-structure'
import generateVisualization from '../api/generate-door-visualization'
import submitDoorBuilder from '../api/submit-door-builder'
import { findMyDoorSafeModeEnabled } from './findMyDoorSafeModeFlag'

/** Local dev password only. The production dealer function does not accept it. */
export const LOCAL_SAFE_DEALER_PASSWORD = 'local-dealer'

const API_ROUTES = new Set([
  '/api/recommend-door',
  '/api/detect-entrance-structure',
  '/api/generate-door-visualization',
  '/api/submit-door-builder',
])
const BLOCKED_HOST = /openai\.com|supabase\.co|zapier\.com|leadconnectorhq\.com|gohighlevel\.com|home-guard-dealer-portal\.vercel\.app/i
const BODY_LIMIT = 6 * 1024 * 1024
const dealerSessions = new Map<string, number>()
const dealerTtlMs = 30 * 24 * 60 * 60 * 1000

type Handler = (request: { method?: string; body?: unknown; headers?: IncomingMessage['headers'] }, response: {
  status: (code: number) => { json: (body: unknown) => void }
  json: (body: unknown) => void
  setHeader: (name: string, value: string) => void
}) => Promise<void>

function logLine(line: string) {
  console.info(line)
  const file = process.env.FIND_MY_DOOR_SAFE_LOG
  if (!file) return
  mkdirSync(dirname(file), { recursive: true })
  appendFileSync(file, `${line}\n`)
}

function requestUrl(input: Parameters<typeof fetch>[0]) {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  return input.url
}

function installOutboundGuard() {
  const original = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = requestUrl(input)
    let host = url
    try { host = new URL(url).host } catch { /* keep the raw value */ }
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return original(input, init)
    if (BLOCKED_HOST.test(url)) {
      logLine(`[find-my-door:safe-mode] BLOCKED outbound ${host}`)
      throw new Error('Find My Door safe mode blocked an outbound request.')
    }
    logLine(`[find-my-door:safe-mode] outbound ${host}`)
    return original(input, init)
  }
}

function headerValue(headers: IncomingMessage['headers'], name: string) {
  const value = headers[name]
  return Array.isArray(value) ? value.join(';') : value ?? ''
}

function localHost(origin: string) {
  try {
    const host = new URL(origin).hostname
    return host === 'localhost' || host === '127.0.0.1' || host === '::1'
  } catch {
    return false
  }
}

async function readJson(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > BODY_LIMIT) {
      const error = new Error('body too large') as Error & { statusCode?: number }
      error.statusCode = 413
      throw error
    }
    chunks.push(buffer)
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  if (!raw) return {}
  return JSON.parse(raw) as unknown
}

function send(res: ServerResponse, status: number, body: unknown, extraHeaders?: Record<string, string>) {
  const payload = JSON.stringify(body)
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  for (const [name, value] of Object.entries(extraHeaders ?? {})) res.setHeader(name, value)
  res.end(payload)
}

async function callHandler(handler: Handler, req: IncomingMessage, res: ServerResponse, body: unknown) {
  let status = 200
  const headers = new Map<string, string>()
  const response = {
    setHeader(name: string, value: string) { headers.set(name, value); res.setHeader(name, value) },
    status(code: number) { status = code; res.statusCode = code; return response },
    json(value: unknown) { send(res, status, value, Object.fromEntries(headers)) },
  }
  await handler({ method: req.method, body, headers: req.headers }, response)
  if (!res.writableEnded) send(res, status, { error: 'The safe-mode route did not respond.' })
}

function dealerCookie(req: IncomingMessage) {
  const cookie = headerValue(req.headers, 'cookie')
  const match = /(?:^|;\s*)hgi-find-my-door-safe=([^;]+)/.exec(cookie)
  return match?.[1] ?? ''
}

function passwordsMatch(supplied: string) {
  const hash = (value: string) => createHash('sha256').update(value).digest()
  const left = hash(supplied)
  const right = hash(LOCAL_SAFE_DEALER_PASSWORD)
  return timingSafeEqual(left, right)
}

function handleDealerSession(req: IncomingMessage, res: ServerResponse, body: unknown) {
  const method = req.method ?? 'GET'
  if (!['GET', 'POST', 'DELETE'].includes(method)) {
    send(res, 405, { error: 'Method not allowed.' })
    return
  }
  const token = dealerCookie(req)
  if (method === 'DELETE') {
    dealerSessions.delete(token)
    send(res, 200, { authenticated: false }, { 'Set-Cookie': 'hgi-find-my-door-safe=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' })
    return
  }
  if (method === 'GET') {
    const expiresAt = dealerSessions.get(token) ?? 0
    if (!token || expiresAt <= Date.now()) {
      dealerSessions.delete(token)
      send(res, 200, { authenticated: false })
      return
    }
    send(res, 200, { authenticated: true, expiresAt })
    return
  }
  const origin = headerValue(req.headers, 'origin')
  if (!localHost(origin)) {
    send(res, 403, { error: 'Request not permitted.' })
    return
  }
  const supplied = body && typeof body === 'object' && 'password' in body ? body.password : null
  if (typeof supplied !== 'string' || supplied.length > 256 || !passwordsMatch(supplied)) {
    send(res, 401, { error: 'Incorrect password. Please try again.' })
    return
  }
  const expiresAt = Date.now() + dealerTtlMs
  const next = randomBytes(16).toString('hex')
  dealerSessions.set(next, expiresAt)
  send(res, 200, { authenticated: true, expiresAt }, {
    'Set-Cookie': `hgi-find-my-door-safe=${next}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(dealerTtlMs / 1000)}`,
  })
}

/** Loaded only by the local Vite server when safe mode is on. Never part of the client bundle. */
export function registerFindMyDoorSafeMode(server: ViteDevServer) {
  if (!findMyDoorSafeModeEnabled()) return
  installOutboundGuard()
  logLine('[find-my-door:safe-mode] local API fixtures enabled')
  const handlers: Record<string, Handler> = {
    '/api/recommend-door': recommendDoor as Handler,
    '/api/detect-entrance-structure': detectEntrance as Handler,
    '/api/generate-door-visualization': generateVisualization as Handler,
    '/api/submit-door-builder': submitDoorBuilder as Handler,
  }
  server.middlewares.use(async (req, res, next) => {
    const path = (req.url ?? '').split('?')[0]
    if (path !== '/api/dealer-session' && !API_ROUTES.has(path)) { next(); return }
    try {
      const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readJson(req)
      logLine(`[find-my-door:safe-mode] ${req.method} ${path} served locally`)
      if (path === '/api/dealer-session') handleDealerSession(req, res, body)
      else await callHandler(handlers[path], req, res, body)
    } catch (error) {
      const status = error && typeof error === 'object' && 'statusCode' in error && error.statusCode === 413 ? 413 : 400
      if (!res.writableEnded) send(res, status, { error: status === 413 ? 'That request is too large.' : 'The safe-mode request could not be read.' })
    }
  })
}
