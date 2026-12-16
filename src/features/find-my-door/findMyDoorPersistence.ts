import { finderStorage, clearEmbedSession, saveMedia, savedMedia } from '../../embed/session.js'
import { scopedKey, embeddedDealer } from '../../embed/route.js'
import { setHouseImagePersist, houseImages } from './houseImageCache.js'
import type { EntranceAnalysis } from './entranceStructure.js'
import { currentFinderSessionMode, type FinderSessionMode } from './finderSessionMode.js'
import { INFLIGHT_STORAGE_KEY, noteInterruptedHouseJobs, rememberInFlightPhoto } from './houseGeneration.js'
import type { ContactForm } from '../../types.js'
import type { LightPreference, StyleMood } from './types.js'

const PROGRESS_KEY = scopedKey('hgi-find-my-door-progress')
const ANALYSIS_KEY = scopedKey('hgi-find-my-door-analysis')
const RECOMMENDATION_KEY = scopedKey('hgi-find-my-door-recommendation-seeds')
const DB_NAME = scopedKey('hgi-find-my-door')
const DB_STORE = 'blobs'
const SESSION_VERSION = 1

export type DoorTab = 'door' | 'house'
export type FinderStep = 'photo' | 'style' | 'glass' | 'results' | 'popular'

export type FinderProgress = {
  version?: number
  mode?: FinderSessionMode
  photoKey: string
  photoName: string
  step: FinderStep
  mood: StyleMood | ''
  light: LightPreference | ''
  selected: number
  tabs: Record<string, DoorTab>
  confirmation: EntranceAnalysis | null
  contact: ContactForm
  pendingLead?: { id: string; signature: string } | null
  sent: boolean
  lead: { id: string; signature: string } | null
  /** Selected card on the popular-styles view. Not the dropped gallery id. */
  popularStyleId?: string
  /**
   * Reserved for the featured gallery. This build never sets it.
   * A later write keeps the id when it is already stored on the session.
   */
  featuredDoorId?: string
}

type StoredImage = { v: 1; mode: FinderSessionMode; image: string }
type StoredValue = Blob | string | StoredImage

const memory = new Map<string, StoredValue>()

function photoStorageKey(photoKey: string) {
  return `photo:${photoKey}`
}

export function houseImageStorageKey(photoKey: string, doorKey: string) {
  return `image:${photoKey}:${doorKey}`
}

export function tabForDoor(tabs: Record<string, DoorTab>, doorKey: string): DoorTab {
  return tabs[doorKey] === 'house' ? 'house' : 'door'
}

function readProgressRecord(): Record<string, unknown> | null {
  try {
    const raw = finderStorage().getItem(PROGRESS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null
  } catch {
    return null
  }
}

function discardSessionRecords() {
  try {
    finderStorage().removeItem(PROGRESS_KEY)
    finderStorage().removeItem(ANALYSIS_KEY)
    finderStorage().removeItem(RECOMMENDATION_KEY)
    finderStorage().removeItem(INFLIGHT_STORAGE_KEY)
  } catch { /* private browsing */ }
}

export function readFinderProgress(mode: FinderSessionMode = currentFinderSessionMode()): FinderProgress | null {
  const parsed = readProgressRecord()
  if (!parsed) return null
  const progress = parsed as FinderProgress
  if (progress.version !== SESSION_VERSION || progress.mode !== mode || typeof progress.photoKey !== 'string' || !progress.photoKey) {
    discardSessionRecords()
    if (!embeddedDealer) void purgeMismatchedImages(mode)
    return null
  }
  if (progress.step === ('details' as FinderStep)) progress.step = 'results'
  if (progress.step !== 'photo' && progress.step !== 'style' && progress.step !== 'glass' && progress.step !== 'results' && progress.step !== 'popular') progress.step = 'photo'
  progress.tabs = progress.tabs && typeof progress.tabs === 'object' ? progress.tabs : {}
  if (typeof progress.popularStyleId !== 'string') progress.popularStyleId = ''
  return progress
}

export function writeFinderProgress(progress: FinderProgress) {
  const mode = progress.mode === 'safe' || progress.mode === 'live' ? progress.mode : currentFinderSessionMode()
  const existing = readProgressRecord()
  const preserved = existing && existing.mode === mode ? existing : {}
  const next = { ...preserved, ...progress, version: SESSION_VERSION, mode, tabs: progress.tabs && typeof progress.tabs === 'object' ? progress.tabs : {} }
  try { finderStorage().setItem(PROGRESS_KEY, JSON.stringify(next)) } catch { /* private browsing */ }
}

export function writeStoredAnalysis(photoKey: string, analysis: EntranceAnalysis, mode: FinderSessionMode = currentFinderSessionMode()) {
  try { finderStorage().setItem(ANALYSIS_KEY, JSON.stringify({ v: SESSION_VERSION, key: photoKey, mode, analysis })) } catch { /* private browsing */ }
}

export function readStoredAnalysis(photoKey: string, mode: FinderSessionMode = currentFinderSessionMode()): EntranceAnalysis | null {
  try {
    const raw = finderStorage().getItem(ANALYSIS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { v?: number; key?: string; mode?: string; analysis?: EntranceAnalysis }
    if (parsed.v === SESSION_VERSION && parsed.mode === mode && parsed.key === photoKey && parsed.analysis?.photoUsable) return parsed.analysis
    finderStorage().removeItem(ANALYSIS_KEY)
  } catch { /* private browsing or an older value */ }
  return null
}

/** A stored picture is kept only when it was made in this mode. A raw string has no mode, so it is dropped. */
export function acceptedHouseImage(value: unknown, mode: FinderSessionMode): string | null {
  if (!value || typeof value !== 'object' || value instanceof Blob) return null
  const record = value as { v?: unknown; mode?: unknown; image?: unknown }
  if (record.v !== SESSION_VERSION || record.mode !== mode || typeof record.image !== 'string') return null
  if (!record.image.startsWith('data:image/')) return null
  return record.image
}

async function openDb(): Promise<IDBDatabase | null> {
  try { return await connectDb() } catch { return null }
}

function connectDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
  })
}

async function putValue(key: string, value: StoredValue) {
  memory.set(key, value)
  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    const tx = db.transaction(DB_STORE, 'readwrite')
    tx.objectStore(DB_STORE).put(value, key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
  })
  db.close()
}

async function getValue(key: string): Promise<StoredValue | undefined> {
  if (memory.has(key)) return memory.get(key)
  const db = await openDb()
  if (!db) return undefined
  const value = await new Promise<StoredValue | undefined>((resolve) => {
    const tx = db.transaction(DB_STORE, 'readonly')
    const request = tx.objectStore(DB_STORE).get(key)
    request.onsuccess = () => resolve(request.result as StoredValue | undefined)
    request.onerror = () => resolve(undefined)
  })
  db.close()
  if (value !== undefined) memory.set(key, value)
  return value
}

async function deleteAllValues() {
  memory.clear()
  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    const tx = db.transaction(DB_STORE, 'readwrite')
    tx.objectStore(DB_STORE).clear()
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
  })
  db.close()
}

export function saveFinderPhoto(photoKey: string, photo: Blob) {
  if (embeddedDealer) return saveMedia(photoStorageKey(photoKey), photo)
  return putValue(photoStorageKey(photoKey), photo)
}

export async function loadFinderPhoto(photoKey: string) {
  const value = embeddedDealer ? savedMedia().get(photoStorageKey(photoKey)) : await getValue(photoStorageKey(photoKey))
  return value instanceof Blob ? value : null
}

async function purgeMismatchedImages(mode: FinderSessionMode) {
  for (const [key, value] of [...memory]) {
    if (key.startsWith('image:') && !acceptedHouseImage(value, mode)) memory.delete(key)
  }
  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    const tx = db.transaction(DB_STORE, 'readwrite')
    const request = tx.objectStore(DB_STORE).openCursor()
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) { resolve(); return }
      if (String(cursor.key).startsWith('image:') && !acceptedHouseImage(cursor.value, mode)) cursor.delete()
      cursor.continue()
    }
    request.onerror = () => resolve()
  })
  db.close()
}

export async function loadHouseImages(photoKey: string, mode: FinderSessionMode = currentFinderSessionMode()) {
  if (embeddedDealer) {
    const images: Array<[string, string]> = []
    const prefix = 'image:' + photoKey + ':'
    for (const [name, value] of savedMedia()) {
      if (!name.startsWith(prefix) || typeof value !== 'string') continue
      const image = acceptedHouseImage(JSON.parse(value), mode)
      if (image) images.push([name.slice(prefix.length), image])
    }
    return images
  }
  await purgeMismatchedImages(mode)
  const prefix = `image:${photoKey}:`
  const found: Array<[string, string]> = []
  for (const [key, value] of memory) {
    const image = key.startsWith(prefix) ? acceptedHouseImage(value, mode) : null
    if (image) found.push([key.slice(prefix.length), image])
  }
  const db = await openDb()
  if (!db) return found
  const rows = await new Promise<Array<[string, string]>>((resolve) => {
    const tx = db.transaction(DB_STORE, 'readonly')
    const matched: Array<[string, string]> = []
    const request = tx.objectStore(DB_STORE).openCursor()
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) { resolve(matched); return }
      const image = String(cursor.key).startsWith(prefix) ? acceptedHouseImage(cursor.value, mode) : null
      if (image) matched.push([String(cursor.key).slice(prefix.length), image])
      cursor.continue()
    }
    request.onerror = () => resolve([])
  })
  db.close()
  const byDoor = new Map(found)
  for (const [door, image] of rows) byDoor.set(door, image)
  return [...byDoor]
}

/** Keep this photo's generated pictures, and remember new ones under the photo hash and the mode that made them. */
export async function bindHouseSession(photoUrl: string, photoKey: string) {
  const cache = houseImages(photoUrl)
  const mode = currentFinderSessionMode()
  setHouseImagePersist((doorKey, image, imageMode) => {
    if (embeddedDealer) {
      void saveMedia(houseImageStorageKey(photoKey, doorKey), JSON.stringify({ v: SESSION_VERSION, mode: imageMode ?? mode, image }))
      return
    }
    void putValue(houseImageStorageKey(photoKey, doorKey), { v: SESSION_VERSION, mode: imageMode ?? mode, image })
  })
  const saved = await loadHouseImages(photoKey, mode)
  for (const [doorKey, image] of saved) {
    if (!cache.has(doorKey)) cache.fulfill(doorKey, image, mode)
  }
  rememberInFlightPhoto(photoKey)
  noteInterruptedHouseJobs((doorKey) => cache.has(doorKey))
}

export function markFinderLeadSent(lead: { id: string; signature: string }) {
  const current = readFinderProgress()
  if (!current) return
  writeFinderProgress({ ...current, sent: true, lead })
}

export async function clearFinderSession() {
  setHouseImagePersist(null)
  if (embeddedDealer) return clearEmbedSession()
  try {
    finderStorage().removeItem(PROGRESS_KEY)
    finderStorage().removeItem(ANALYSIS_KEY)
    finderStorage().removeItem(RECOMMENDATION_KEY)
    finderStorage().removeItem(INFLIGHT_STORAGE_KEY)
  } catch { /* private browsing */ }
  await deleteAllValues()
}
