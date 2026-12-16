import { currentFinderSessionMode } from '../features/find-my-door/finderSessionMode.js'
import { storedSourceBrand } from '../utils/sourceBrand.js'
import { embeddedDealer, scopedKey } from './route.js'

// Keep customer data inside this origin. Only a random session secret and a
// receipt flag may enter tab storage/history. IndexedDB receives ciphertext.
const values = new Map<string, string>()
const media = new Map<string, Blob | string>()
const lifetime = 8 * 60 * 60 * 1000
const source = embeddedDealer === 'psw' ? storedSourceBrand(embeddedDealer) : ''
const namespace = scopedKey('private-v1:' + currentFinderSessionMode() + ':' + source)
type Ticket = { id: string; secret: number[]; expires: number; receipt?: 'pending' | 'sent' }
type RecordData = { expires: number; iv: Uint8Array; bytes: ArrayBuffer }
let ticket: Ticket | undefined
let key: CryptoKey | undefined
let db: IDBDatabase | undefined
let queue = Promise.resolve()
let tab = false

function remember() {
  if (!ticket) return
  if (tab) {
    try { sessionStorage.setItem(namespace, JSON.stringify(ticket)); return } catch { tab = false }
  }
  try { history.replaceState({ ...history.state, [namespace]: ticket }, '') } catch { /* memory only */ }
}

export function receipt(status?: Ticket['receipt']) {
  if (ticket && status) { ticket.receipt = status; remember() }
  return ticket?.receipt
}

function openSession() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(namespace, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('sessions')
    request.onsuccess = () => resolve(request.result)
    request.onerror = request.onblocked = () => reject(new Error('Private storage unavailable'))
  })
}

function write(name: string, data: Blob | string | null) {
  const session = ticket
  const database = db
  const cipher = key
  if (!session || !database || !cipher) return queue
  const id = session.id + ':' + name
  queue = queue.then(async () => {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const bytes = data === null ? null : await crypto.subtle.encrypt({
      name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(namespace + id),
    }, cipher, typeof data === 'string' ? new TextEncoder().encode(data) : await data.arrayBuffer())
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction('sessions', 'readwrite')
      const store = tx.objectStore('sessions')
      if (bytes) store.put({ expires: session.expires, iv, bytes }, id)
      else store.delete(id)
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(new Error('Storage full'))
    })
  }).catch(() => { db = undefined })
  return queue
}

function persist() {
  void write('state', JSON.stringify([...values]))
}

export const handoff = {
  getItem: (name: string) => values.get(name) ?? null,
  setItem(name: string, value: string) {
    if (values.get(name) === value) return
    values.set(name, value)
    persist()
  },
  removeItem(name: string) { if (values.delete(name)) persist() },
}

export const flushSession = () => queue

export const finderStorage = () => embeddedDealer ? handoff : sessionStorage
export const savedMedia = () => media
export function saveMedia(name: string, data: Blob | string) {
  media.set(name, data)
  const id = values.get(name) ?? crypto.randomUUID()
  if (data instanceof Blob) values.set(id + ':type', data.type)
  handoff.setItem(name, id)
  return write(id, data)
}

export function clearEmbedSession() {
  for (const name of media.keys()) void write(values.get(name) ?? '', null)
  values.clear()
  media.clear()
  void write('state', null)
  if (ticket) { delete ticket.receipt; remember() }
}

async function hydrate() {
  if (!embeddedDealer) return
  let saved: Ticket | undefined
  try {
    saved = JSON.parse(sessionStorage.getItem(namespace) || 'null')
    tab = true
  } catch { /* A frame history entry can survive a same-frame reload. */ }
  saved ??= history.state?.[namespace]
  ticket = saved && saved.expires > Date.now() && saved.secret?.length === 32 ? saved : {
    id: crypto.randomUUID(), secret: Array.from(crypto.getRandomValues(new Uint8Array(32))), expires: Date.now() + lifetime,
  }
  remember()
  const session = ticket
  const cipher = await crypto.subtle.importKey('raw', new Uint8Array(session.secret), 'AES-GCM', false, ['encrypt', 'decrypt'])
  const database = await openSession()
  const prefix = session.id + ':'
  const rows = await new Promise<[string, RecordData][]>((resolve, reject) => {
    const matches: [string, RecordData][] = []
    const tx = database.transaction('sessions', 'readwrite')
    const cursor = tx.objectStore('sessions').openCursor()
    cursor.onsuccess = () => {
      const row = cursor.result
      if (!row) return
      if (row.value.expires <= Date.now()) row.delete()
      else if (String(row.key).startsWith(prefix)) matches.push([String(row.key), row.value])
      row.continue()
    }
    tx.oncomplete = () => resolve(matches)
    tx.onabort = () => reject(new Error('Storage unavailable'))
  })
  const restored = await Promise.all(rows.map(async ([id, record]) => {
    const buffer = await crypto.subtle.decrypt({
      name: 'AES-GCM', iv: new Uint8Array(record.iv), additionalData: new TextEncoder().encode(namespace + id),
    }, cipher, record.bytes)
    return [id.slice(prefix.length), buffer] as const
  }))
  if (hydrationClosed) { database.close(); return }
  for (const [name, buffer] of restored) {
    if (name === 'state') {
      for (const [k, v] of JSON.parse(new TextDecoder().decode(buffer))) values.set(k, v)
    }
  }
  const files = new Map(restored)
  for (const [name, id] of values) {
    const bytes = files.get(id)
    if (!bytes) continue
    if (name.startsWith('photo:')) media.set(name, new Blob([bytes], { type: values.get(id + ':type') }))
    if (name.startsWith('image:')) media.set(name, new TextDecoder().decode(bytes))
  }
  db = database
  key = cipher
}

let hydrationClosed = false
export async function prepareSession() {
  // A blocked IndexedDB upgrade must never hold the landing page hostage.
  await Promise.race([hydrate().catch(() => undefined), new Promise(resolve => setTimeout(resolve, 2500))])
  hydrationClosed = true
}
