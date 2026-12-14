// SSRF-safe webhook transport checks. Synthetic only: the real code path is
// pointed at a local TLS server on 127.0.0.1 through the test seam; nothing is
// sent to HubSpot, Zapier or any real host.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer as createTlsServer, type Server as HttpsServer } from 'node:https'
import { createServer as createNetServer, type Server as NetServer, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { deliverHubSpotPayload, type HubSpotDeliveryStore } from '../server/dealerHubSpotWebhook'
import { buildPhaHubSpotPayload } from '../server/phaHubSpotPayload'
import {
  checkWebhookHost, classifyTransportResult, createSafeLookup, isBlockedAddress, postWebhookJson, validateWebhookUrl,
  type PostWebhookInput, type ResolveHost, type TransportResult, type TransportTestOptions,
} from '../server/safeWebhookTransport'

// The Portal keeps a byte-identical copy (Home-Guard-Dealer-Portal api/_lib/safeWebhookTransport.ts, same hash in its tests).
assert.equal(createHash('sha256').update(readFileSync(new URL('../server/safeWebhookTransport.ts', import.meta.url))).digest('hex'), '49e4b725fefe504a090d618c1dec2a2d8ee30ca79a7d35dc75be67d8f22802e1')

// ---------- 1. URL rules (generic, no allowlist) ----------
assert.deepEqual(validateWebhookUrl(' https://API-NA1.hubapi.com:443/automation/v4/x?y=1 '), { href: 'https://api-na1.hubapi.com/automation/v4/x?y=1', host: 'api-na1.hubapi.com', path: '/automation/v4/x?y=1' })
for (const good of ['https://hooks.zapier.com/hooks/catch/1/a/', 'https://webhooks.some-crm.io/in', 'https://xn--bcher-kva.example-crm.com/x']) assert.doesNotThrow(() => validateWebhookUrl(good), good)
const BAD = [
  'http://a.example-crm.com/x', 'ftp://a.example-crm.com/x', 'wss://a.example-crm.com/x', '//a.example-crm.com/x', 'a.example-crm.com/x',
  'https://user:pw@a.example-crm.com/x', 'https://user@a.example-crm.com/x', 'https://:pw@a.example-crm.com/x',
  'https://a.example-crm.com:444/x', 'https://a.example-crm.com:80/x', 'https://a.example-crm.com:0/x',
  'https://a.example-crm.com/x#f', 'https://a.example-crm.com/#', 'https://a.example-crm.com/' + 'a'.repeat(2048),
  'https://localhost/x', 'https://LocalHost/x', 'https://api.localhost/x', 'https://localhost./x', 'https://a.example-crm.com./x',
  'https://127.0.0.1/x', 'https://127.1/x', 'https://2130706433/x', 'https://0x7f000001/x', 'https://0177.0.0.1/x', 'https://0.0.0.0/x',
  'https://10.1.2.3/x', 'https://172.16.0.1/x', 'https://192.168.1.1/x', 'https://100.64.0.1/x', 'https://169.254.169.254/latest/meta-data/',
  'https://8.8.8.8/x', 'https://[::1]/x', 'https://[::]/x', 'https://[fe80::1]/x', 'https://[fd00:ec2::254]/x', 'https://[::ffff:127.0.0.1]/x', 'https://[2606:4700::1111]/x',
  'https://metadata.google.internal/computeMetadata/v1/', 'https://metadata/x', 'https://intranet/x', 'https://nas.local/x', 'https://svc.cluster.internal/x',
  'https://router.lan/x', 'https://a.home.arpa/x', 'https://1.0.0.127.in-addr.arpa/x', 'https://x.onion/x', 'https://a.test/x', 'https://a.invalid/x', 'https://a.example/x',
  'https://under_score.example-crm.com/x', 'https://-bad.example-crm.com/x', 'https://a.123/x', 'https://a .com/x', 'https://a.example-crm.com\\@evil.com/x',
  'https://a.example-crm.com/x\ny', 'javascript:alert(1)', 'data:text/plain,x', '', '   ', null, undefined, 7, {},
]
for (const bad of BAD) assert.throws(() => validateWebhookUrl(bad), String(bad).slice(0, 70))

// ---------- 2. Address ranges ----------
for (const ip of ['0.0.0.0', '0.1.2.3', '10.0.0.1', '100.64.0.1', '100.127.255.255', '127.0.0.1', '127.255.255.254', '169.254.169.254', '172.16.0.1', '172.31.255.255',
  '192.0.0.1', '192.0.2.1', '192.88.99.1', '192.168.0.1', '198.18.0.1', '198.19.255.255', '198.51.100.7', '203.0.113.9', '224.0.0.1', '239.255.255.250', '240.0.0.1', '255.255.255.255',
  '::', '::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:8.8.8.8', '::127.0.0.1', '64:ff9b::7f00:1', '100::1', '2001::1', '2001:db8::1', '2002:7f00:1::1',
  'fc00::1', 'fd00:ec2::254', 'fe80::1', 'febf::1', 'fec0::1', 'ff02::1', 'not-an-ip', '']) assert.equal(isBlockedAddress(ip), true, ip)
for (const ip of ['8.8.8.8', '1.1.1.1', '104.16.132.229', '172.15.255.255', '172.32.0.1', '100.63.255.255', '100.128.0.1', '169.253.0.1', '2606:4700::1111', '2a00:1450:4001::200e', '2620:fe::fe']) assert.equal(isBlockedAddress(ip), false, ip)

// ---------- 3. Resolution checks (save time and send time) ----------
const resolver = (table: Record<string, string[] | Error>): ResolveHost => (host, callback) => {
  const entry = table[host]
  if (!entry) return callback(Object.assign(new Error('nx'), { code: 'ENOTFOUND' }), [])
  if (entry instanceof Error) return callback(entry, [])
  callback(null, entry.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })))
}
const table = { 'public.example-crm.com': ['104.16.132.229', '2606:4700::6810:84e5'], 'mixed.example-crm.com': ['104.16.132.229', '10.0.0.8'], 'meta.example-crm.com': ['169.254.169.254'], 'v6local.example-crm.com': ['::1'] }
assert.deepEqual(await checkWebhookHost('public.example-crm.com', resolver(table)), { ok: true, addressCount: 2 })
assert.deepEqual(await checkWebhookHost('mixed.example-crm.com', resolver(table)), { ok: false, reason: 'BLOCKED_ADDRESS' }, 'one private answer blocks the host')
assert.deepEqual(await checkWebhookHost('meta.example-crm.com', resolver(table)), { ok: false, reason: 'BLOCKED_ADDRESS' })
assert.deepEqual(await checkWebhookHost('v6local.example-crm.com', resolver(table)), { ok: false, reason: 'BLOCKED_ADDRESS' })
assert.deepEqual(await checkWebhookHost('nope.example-crm.com', resolver(table)), { ok: false, reason: 'DNS_ERROR' })
{
  const lookup = createSafeLookup(resolver(table))
  const got = await new Promise<unknown[]>((resolve) => lookup('public.example-crm.com', {}, (...args) => resolve(args)))
  assert.deepEqual(got, [null, '104.16.132.229', 4])
  const all = await new Promise<unknown[]>((resolve) => lookup('public.example-crm.com', { all: true }, (...args) => resolve(args)))
  assert.equal((all[1] as unknown[]).length, 2)
  const blocked = await new Promise<unknown[]>((resolve) => lookup('mixed.example-crm.com', {}, (...args) => resolve(args)))
  assert.equal((blocked[0] as { code: string }).code, 'HGI_BLOCKED_ADDRESS')
}
{
  // DNS rebinding: public when the Super Admin saved/validated it, loopback at send time.
  let calls = 0
  const flipping: ResolveHost = (_host, callback) => { calls += 1; callback(null, [{ address: calls === 1 ? '104.16.132.229' : '127.0.0.1', family: 4 }]) }
  assert.equal((await checkWebhookHost('rebind.example-crm.com', flipping)).ok, true)
  const result = await postWebhookJson({ url: 'https://rebind.example-crm.com/hook', pinnedHost: 'rebind.example-crm.com', body: '{}', headers: {}, timeoutMs: 2000, testOptions: { lookup: createSafeLookup(flipping) } })
  assert.deepEqual(result, { kind: 'not_sent', code: 'BLOCKED_ADDRESS' }, 'the real https request is refused at connect time')
  assert.equal(calls, 2)
}
assert.deepEqual(await postWebhookJson({ url: 'https://other.example-crm.com/x', pinnedHost: 'public.example-crm.com', body: '{}', headers: {}, timeoutMs: 100 }), { kind: 'not_sent', code: 'HOST_MISMATCH' })
assert.deepEqual(await postWebhookJson({ url: 'https://127.0.0.1/x', pinnedHost: '127.0.0.1', body: '{}', headers: {}, timeoutMs: 100 }), { kind: 'not_sent', code: 'INVALID_URL' })
assert.deepEqual(await postWebhookJson({ url: 'https://nope.example-crm.com/x', pinnedHost: 'nope.example-crm.com', body: '{}', headers: {}, timeoutMs: 2000, testOptions: { lookup: createSafeLookup(resolver(table)) } }), { kind: 'not_sent', code: 'DNS_ERROR' })

// ---------- 4. Real HTTPS behaviour against a local TLS server ----------
const HOST = 'webhook.hgi-local-test.com'
const dir = mkdtempSync(join(tmpdir(), 'hgi-tls-'))
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=' + HOST, '-addext', 'subjectAltName=DNS:' + HOST, '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem')], { stdio: 'ignore' })
const key = readFileSync(join(dir, 'key.pem'), 'utf8')
const cert = readFileSync(join(dir, 'cert.pem'), 'utf8')
rmSync(dir, { recursive: true, force: true })

type Mode = 'accept' | 'redirect' | 'hang' | 'reset' | 'server-error'
let mode: Mode = 'accept'
const received: { headers: Record<string, unknown>; body: string; path: string }[] = []
const sockets = new Set<Socket>()
const server: HttpsServer = createTlsServer({ key, cert }, (req, res) => {
  let body = ''
  req.on('data', (chunk) => { body += chunk })
  req.on('end', () => {
    received.push({ headers: req.headers, body, path: req.url ?? '' })
    if (mode === 'accept') { res.writeHead(202); res.end() }
    else if (mode === 'redirect') { res.writeHead(302, { Location: 'https://' + HOST + '/elsewhere' }); res.end() }
    else if (mode === 'server-error') { res.writeHead(503); res.end() }
    else if (mode === 'reset') req.socket.destroy()
    // 'hang': fully received, never answered
  })
})
server.on('secureConnection', (socket) => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)) })
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = (server.address() as { port: number }).port
// Test seam: resolve the test host to 127.0.0.1 (the production lookup would refuse it) and trust the throwaway CA.
const loopback = ((_host: string, options: { all?: boolean } | number | undefined, callback: (e: null, a: string | { address: string; family: number }[], f?: number) => void) => {
  if (typeof options === 'object' && options?.all) callback(null, [{ address: '127.0.0.1', family: 4 }])
  else callback(null, '127.0.0.1', 4)
}) as TransportTestOptions['lookup']
const local: TransportTestOptions = { lookup: loopback, port, ca: cert }
const send = (timeoutMs = 400, testOptions: TransportTestOptions = local) => postWebhookJson({ url: 'https://' + HOST + '/hook?k=1', pinnedHost: HOST, body: '{"a":"b"}', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'sub-1' }, timeoutMs, testOptions })

received.length = 0; mode = 'accept'
assert.deepEqual(await send(), { kind: 'response', status: 202, retryAfter: null })
assert.equal(received.length, 1)
assert.equal(received[0].path, '/hook?k=1')
assert.equal(received[0].body, '{"a":"b"}')
assert.equal(received[0].headers['idempotency-key'], 'sub-1')
assert.equal(received[0].headers.host, HOST)

received.length = 0; mode = 'redirect'
assert.deepEqual(await send(), { kind: 'response', status: 302, retryAfter: null })
await new Promise((resolve) => setTimeout(resolve, 100))
assert.equal(received.length, 1, 'redirect not followed')
assert.equal(classifyTransportResult({ kind: 'response', status: 302, retryAfter: null }).kind, 'failed')

received.length = 0; mode = 'hang'
assert.deepEqual(await send(300), { kind: 'ambiguous', code: 'TIMEOUT' }, 'accepted by the server, then timed out: ambiguous')
assert.equal(received.length, 1, 'the server really did receive the whole request')

received.length = 0; mode = 'reset'
assert.deepEqual(await send(), { kind: 'ambiguous', code: 'CONNECTION_RESET' })
assert.equal(received.length, 1)

received.length = 0; mode = 'server-error'
assert.deepEqual(await send(), { kind: 'response', status: 503, retryAfter: null })

// Never sent: wrong CA (TLS), closed port, and a TCP listener that never completes TLS.
assert.deepEqual(await send(400, { ...local, ca: undefined }), { kind: 'not_sent', code: 'TLS_ERROR' })
const closed = createNetServer()
await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve))
const closedPort = (closed.address() as { port: number }).port
await new Promise<void>((resolve) => closed.close(() => resolve()))
assert.deepEqual(await send(400, { ...local, port: closedPort }), { kind: 'not_sent', code: 'CONNECT_ERROR' })
const silent: NetServer = createNetServer((socket) => { socket.on('error', () => undefined) })
await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve))
assert.deepEqual(await send(300, { ...local, port: (silent.address() as { port: number }).port }), { kind: 'not_sent', code: 'CONNECT_TIMEOUT' })

// ---------- 5. Full delivery over real HTTPS: accepted-then-timeout is sent once and marked needs_review ----------
{
  const rows: string[] = []
  const store: HubSpotDeliveryStore = {
    async claimAttempt({ attemptNumber }) { if (rows.length >= attemptNumber || rows.some((s) => s === 'succeeded' || s === 'attempting')) return 'duplicate'; rows.push('attempting'); return 'claimed' },
    async finishAttempt({ attemptNumber, status }) { rows[attemptNumber - 1] = status },
    async recordDestinationResult() {},
  }
  const payload = buildPhaHubSpotPayload({ submitted_at: '2026-12-15T02:30:00.000Z', first_name: 'Testy', last_name: 'McSample', full_name: 'Testy McSample', email: 'testy@example.invalid', phone: '(555) 010-0199', postal_code: '61614', notes: 'Synthetic', door_configuration: 'Single Door', door_line: '', door_style: '', sidelite_placement: '', sidelite_slab: '', sidelite_glass: '', main_door_glass: '', door_finish_type: '', door_finish_color: '', jamb_type: '', jamb_finish_type: '', jamb_finish_color: '', hardware: '', lock_setup: '', door_swing: '', hinge_option: '' } as never, 'prairiehomealliance')
  const post = (input: PostWebhookInput) => postWebhookJson({ ...input, testOptions: local })
  const id = randomUUID()
  received.length = 0; mode = 'hang'
  const outcome = await deliverHubSpotPayload({ url: 'https://' + HOST + '/hook', pinnedHost: HOST, submissionId: id, payload, store, post, timeoutMs: 300, sleep: async () => undefined })
  assert.equal(outcome, 'needs_review')
  await new Promise((resolve) => setTimeout(resolve, 150))
  assert.equal(received.length, 1, 'exactly one request reached the server; no automatic retry')
  assert.equal(received[0].headers['idempotency-key'], id)
  assert.deepEqual(Object.keys(JSON.parse(received[0].body)), ['submitted_at', 'first_name', 'last_name', 'email', 'phone', 'postal_code', 'notes', 'source_brand', 'door_configuration', 'door_finish', 'door_hardware'])
  assert.deepEqual(rows, ['needs_review'])
  received.length = 0; mode = 'accept'
  const second = randomUUID(); rows.length = 0
  assert.equal(await deliverHubSpotPayload({ url: 'https://' + HOST + '/hook', pinnedHost: HOST, submissionId: second, payload, store, post, timeoutMs: 1000, sleep: async () => undefined }), 'succeeded')
  assert.equal(received.length, 1)
}

for (const socket of sockets) socket.destroy()
await new Promise<void>((resolve) => server.close(() => resolve()))
silent.close()
const result: TransportResult = { kind: 'ambiguous', code: 'TIMEOUT' }
assert.equal(classifyTransportResult(result).kind, 'needs_review')
console.log('Safe webhook transport checks passed.')
process.exit(0)
