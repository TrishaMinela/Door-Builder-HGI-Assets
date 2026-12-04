import { setHouseImagePersist, houseImages } from './houseImageCache.js'
import type { EntranceAnalysis } from './entranceStructure.js'
import type { ContactForm } from '../../types.js'
import type { LightPreference, StyleMood } from './types.js'

const PROGRESS_KEY = 'hgi-find-my-door-progress'
const ANALYSIS_KEY = 'hgi-find-my-door-analysis'
const RECOMMENDATION_KEY = 'hgi-find-my-door-recommendation-seeds'
const DB_NAME = 'hgi-find-my-door'
const DB_STORE = 'blobs'

export type DoorTab = 'door' | 'house'
export type FinderStep = 'photo' | 'style' | 'glass' | 'results'

export type FinderProgress = {
  photoKey: string
  photoName: string
  step: FinderStep
  mood: StyleMood | ''
  light: LightPreference | ''
  selected: number
  tabs: Record<string, DoorTab>
  confirmation: EntranceAnalysis | null
  contact: ContactForm
  sent: boolean
  lead: { id: string; signature: string } | null
}

const memory = new Map<string, Blob | string>()

function photoStorageKey(photoKey: string) {
  return `photo:${photoKey}`
}

export function houseImageStorageKey(photoKey: string, doorKey: string) {
  return `image:${photoKey}:${doorKey}`
}

export function tabForDoor(tabs: Record<string, DoorTab>, doorKey: string): DoorTab {
  return tabs[doorKey] === 'house' ? 'house' : 'door'
}

export function readFinderProgress(): FinderProgress | null {
  try {
    const raw = sessionStorage.getItem(PROGRESS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as FinderProgress
    if (!parsed || typeof parsed.photoKey !== 'string' || !parsed.photoKey) return null
    if (parsed.step === ('details' as FinderStep)) parsed.step = 'results'
    parsed.tabs = parsed.tabs && typeof parsed.tabs === 'object' ? parsed.tabs : {}
    return parsed
  } catch {
    return null
  }
}

export function writeFinderProgress(progress: FinderProgress) {
  try { sessionStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)) } catch { /* private browsing */ }
}

function openDb(): Promise<IDBDatabase | null> {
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

async function putValue(key: string, value: Blob | string) {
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

async function getValue(key: string): Promise<Blob | string | undefined> {
  if (memory.has(key)) return memory.get(key)
  const db = await openDb()
  if (!db) return undefined
  const value = await new Promise<Blob | string | undefined>((resolve) => {
    const tx = db.transaction(DB_STORE, 'readonly')
    const request = tx.objectStore(DB_STORE).get(key)
    request.onsuccess = () => resolve(request.result as Blob | string | undefined)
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
  return putValue(photoStorageKey(photoKey), photo)
}

export async function loadFinderPhoto(photoKey: string) {
  const value = await getValue(photoStorageKey(photoKey))
  return value instanceof Blob ? value : null
}

export async function loadHouseImages(photoKey: string) {
  const prefix = `image:${photoKey}:`
  const found: Array<[string, string]> = []
  for (const [key, value] of memory) {
    if (key.startsWith(prefix) && typeof value === 'string') found.push([key.slice(prefix.length), value])
  }
  const db = await openDb()
  if (!db) return found
  const rows = await new Promise<Array<[string, string]>>((resolve) => {
    const tx = db.transaction(DB_STORE, 'readonly')
    const found: Array<[string, string]> = []
    const request = tx.objectStore(DB_STORE).openCursor()
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) { resolve(found); return }
      if (String(cursor.key).startsWith(prefix) && typeof cursor.value === 'string') found.push([String(cursor.key).slice(prefix.length), cursor.value])
      cursor.continue()
    }
    request.onerror = () => resolve([])
  })
  db.close()
  const byDoor = new Map(found)
  for (const [door, image] of rows) byDoor.set(door, image)
  return [...byDoor]
}

/** Keep this photo's generated pictures, and remember new ones under the photo hash. */
export async function bindHouseSession(photoUrl: string, photoKey: string) {
  const cache = houseImages(photoUrl)
  setHouseImagePersist((doorKey, image) => {
    void putValue(houseImageStorageKey(photoKey, doorKey), image)
  })
  const saved = await loadHouseImages(photoKey)
  for (const [doorKey, image] of saved) {
    if (!cache.has(doorKey)) cache.fulfill(doorKey, image)
  }
}

export async function clearFinderSession() {
  setHouseImagePersist(null)
  try {
    sessionStorage.removeItem(PROGRESS_KEY)
    sessionStorage.removeItem(ANALYSIS_KEY)
    sessionStorage.removeItem(RECOMMENDATION_KEY)
  } catch { /* private browsing */ }
  await deleteAllValues()
}
