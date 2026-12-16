import { finderStorage } from '../../embed/session.js'
import { scopedKey } from '../../embed/route.js'
import { currentFinderSessionMode, type FinderSessionMode } from './finderSessionMode.js'

export const HOUSE_GENERATION_LIMIT = 3
export const INFLIGHT_STORAGE_KEY = scopedKey('hgi-find-my-door-inflight')
export const INTERRUPTED_HOUSE_MESSAGE = 'This picture was still being made. Choose Try again.'

export type HouseJobStatus = 'idle' | 'working' | 'ready' | 'error'
export type HouseJobState = { status: HouseJobStatus; message: string }

type InFlightFile = { version: 1; mode: FinderSessionMode; photos: Record<string, Record<string, number>> }

const jobs = new Map<string, HouseJobState>()
const running = new Map<string, Promise<void>>()
const listeners = new Set<() => void>()
let active = 0
const waiters: Array<() => void> = []
let photoKey = ''

const idle: HouseJobState = { status: 'idle', message: '' }

function emit() {
  for (const listener of listeners) listener()
}

export function houseJob(doorKey: string): HouseJobState {
  return jobs.get(doorKey) ?? idle
}

export function subscribeHouseJobs(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function rememberInFlightPhoto(key: string) {
  photoKey = key
}

function setJob(doorKey: string, state: HouseJobState) {
  jobs.set(doorKey, state)
  emit()
}

function readFile(): InFlightFile | null {
  try {
    const raw = finderStorage().getItem(INFLIGHT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as InFlightFile
    if (parsed?.version !== 1 || !parsed.photos || typeof parsed.photos !== 'object') return null
    return parsed
  } catch {
    return null
  }
}

function writeFile(file: InFlightFile | null) {
  try {
    if (!file || !Object.keys(file.photos).length) finderStorage().removeItem(INFLIGHT_STORAGE_KEY)
    else finderStorage().setItem(INFLIGHT_STORAGE_KEY, JSON.stringify(file))
  } catch { /* private browsing */ }
}

export function markHouseInFlight(doorKey: string, mode: FinderSessionMode = currentFinderSessionMode()) {
  if (!photoKey) return
  const current = readFile()
  const photos = current?.mode === mode ? { ...current.photos } : {}
  photos[photoKey] = { ...(photos[photoKey] ?? {}), [doorKey]: Date.now() }
  writeFile({ version: 1, mode, photos })
}

export function clearHouseInFlight(doorKey: string, mode: FinderSessionMode = currentFinderSessionMode()) {
  if (!photoKey) return
  const current = readFile()
  if (!current || current.mode !== mode || !current.photos[photoKey]) return
  const doors = { ...current.photos[photoKey] }
  delete doors[doorKey]
  const photos = { ...current.photos }
  if (Object.keys(doors).length) photos[photoKey] = doors
  else delete photos[photoKey]
  writeFile({ version: 1, mode, photos })
}

export function interruptedHouseDoors(mode: FinderSessionMode = currentFinderSessionMode()) {
  if (!photoKey) return [] as string[]
  const current = readFile()
  if (!current || current.mode !== mode) return []
  return Object.keys(current.photos[photoKey] ?? {})
}

/** Doors whose image request was still running when the page closed. Does not start a new request. */
export function clearInterruptedHouseJob(doorKey: string) {
  if (houseJob(doorKey).message === INTERRUPTED_HOUSE_MESSAGE) setJob(doorKey, { status: 'idle', message: '' })
}

export function noteInterruptedHouseJobs(hasImage: (doorKey: string) => boolean) {
  for (const doorKey of interruptedHouseDoors()) {
    if (hasImage(doorKey)) {
      clearHouseInFlight(doorKey)
      continue
    }
    setJob(doorKey, { status: 'error', message: INTERRUPTED_HOUSE_MESSAGE })
  }
}

function takeSlot() {
  if (active < HOUSE_GENERATION_LIMIT) {
    active += 1
    return Promise.resolve()
  }
  return new Promise<void>((resolve) => {
    waiters.push(() => {
      active += 1
      resolve()
    })
  })
}

function releaseSlot() {
  active = Math.max(0, active - 1)
  waiters.shift()?.()
}

/**
 * Run one user-started picture for this door.
 * A second call while that door is already running does not start another request.
 * At most HOUSE_GENERATION_LIMIT requests are active; the rest wait in order.
 */
export function startHouseJob(doorKey: string, task: () => Promise<void>): 'start' | 'inflight' {
  if (running.has(doorKey)) return 'inflight'
  const current: { promise: Promise<void> } = { promise: Promise.resolve() }
  current.promise = (async () => {
    setJob(doorKey, { status: 'working', message: '' })
    await takeSlot()
    try {
      await task()
      if (running.get(doorKey) === current.promise) setJob(doorKey, { status: 'ready', message: '' })
    } catch (error) {
      const message = error instanceof Error && error.message
        ? error.message
        : 'We couldn’t place the door on your photo. Choose On my house to try again.'
      if (running.get(doorKey) === current.promise) setJob(doorKey, { status: 'error', message })
    } finally {
      releaseSlot()
      if (running.get(doorKey) === current.promise) running.delete(doorKey)
    }
  })()
  running.set(doorKey, current.promise)
  return 'start'
}

export function resetHouseJobsForTests() {
  jobs.clear()
  running.clear()
  active = 0
  waiters.length = 0
  photoKey = ''
  listeners.clear()
}
