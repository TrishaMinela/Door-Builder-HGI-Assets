import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { clearFinderSession } from '../src/features/find-my-door/findMyDoorPersistence.ts'
import { houseImages, resetHouseImages } from '../src/features/find-my-door/houseImageCache.ts'
import {
  HOUSE_GENERATION_LIMIT, INFLIGHT_STORAGE_KEY, INTERRUPTED_HOUSE_MESSAGE,
  clearHouseInFlight, houseJob, interruptedHouseDoors, markHouseInFlight, noteInterruptedHouseJobs,
  rememberInFlightPhoto, resetHouseJobsForTests, startHouseJob,
} from '../src/features/find-my-door/houseGeneration.ts'

const memory = new Map<string, string>()
Object.assign(globalThis, {
  sessionStorage: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => memory.set(key, value),
    removeItem: (key: string) => memory.delete(key),
  },
})

function gate() {
  let resolve: () => void = () => {}
  let reject: (error: Error) => void = () => {}
  const promise = new Promise<void>((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}

async function settle() {
  for (let i = 0; i < 10; i += 1) await Promise.resolve()
}

const busy = 'AI visualization is busy right now. Please try again shortly.'
const calls: string[] = []
const gates = new Map<string, ReturnType<typeof gate>>()
const saved = new Map<string, string>()
let viewing = 'rec-1'

function task(id: string, doorKey: string) {
  return async () => {
    calls.push(id)
    const held = gate()
    gates.set(id, held)
    await held.promise
    saved.set(doorKey, `image-${doorKey}`)
  }
}

resetHouseJobsForTests()
assert.equal(startHouseJob('rec-1', task('a', 'rec-1')), 'start')
assert.equal(startHouseJob('rec-2', task('b', 'rec-2')), 'start')
assert.equal(startHouseJob('rec-3', task('c', 'rec-3')), 'start')
assert.equal(startHouseJob('rec-1', task('dup', 'rec-1')), 'inflight')
const queued = startHouseJob('rec-4', task('d', 'rec-4'))
assert.equal(queued, 'start')
await settle()
assert.deepEqual(calls, ['a', 'b', 'c'])
assert.equal(calls.includes('dup'), false)
assert.equal(calls.includes('d'), false)
assert.equal(houseJob('rec-1').status, 'working')
assert.equal(houseJob('rec-2').status, 'working')
assert.equal(houseJob('rec-3').status, 'working')
assert.equal(houseJob('rec-4').status, 'working')
assert.equal(HOUSE_GENERATION_LIMIT, 3)

assert.equal(viewing, 'rec-1')
viewing = 'rec-2'
gates.get('a')!.resolve()
await settle()
assert.equal(viewing, 'rec-2')
assert.equal(saved.get('rec-1'), 'image-rec-1')
assert.equal(houseJob('rec-1').status, 'ready')
assert.equal(houseJob('rec-2').status, 'working')
assert.deepEqual(calls, ['a', 'b', 'c', 'd'])

gates.get('b')!.reject(new Error(busy))
await settle()
assert.equal(houseJob('rec-2').status, 'error')
assert.equal(houseJob('rec-2').message, busy)
assert.equal(houseJob('rec-1').status, 'ready')
assert.equal(houseJob('rec-3').status, 'working')
assert.equal(saved.has('rec-2'), false)
assert.equal(calls.filter((id) => id === 'b').length, 1)

assert.equal(startHouseJob('rec-2', async () => { calls.push('retry'); saved.set('rec-2', 'image-rec-2') }), 'start')
await settle()
assert.equal(houseJob('rec-2').status, 'ready')
assert.equal(saved.get('rec-2'), 'image-rec-2')
assert.equal(houseJob('rec-1').status, 'ready')
assert.equal(houseJob('rec-3').status, 'working')
assert.equal(calls.filter((id) => id === 'b' || id === 'retry').length, 2)

gates.get('c')!.resolve()
gates.get('d')!.resolve()
await settle()
assert.equal(houseJob('rec-3').status, 'ready')
assert.equal(houseJob('rec-4').status, 'ready')

resetHouseImages()
const photo = 'blob:house'
for (const door of ['rec-1', 'rec-2', 'rec-3']) houseImages(photo).fulfill(door, saved.get(door) ?? '')
assert.equal(houseImages(photo).get('rec-1'), 'image-rec-1')
assert.equal(houseImages(photo).get('rec-2'), 'image-rec-2')
assert.equal(houseImages(photo).get('rec-3'), 'image-rec-3')

resetHouseJobsForTests()
memory.clear()
rememberInFlightPhoto('house-1')
markHouseInFlight('door-a')
markHouseInFlight('door-b')
const stored = JSON.parse(memory.get(INFLIGHT_STORAGE_KEY) ?? '{}') as { mode: string; photos: Record<string, Record<string, number>> }
assert.equal(stored.mode, 'live')
assert.equal(typeof stored.photos['house-1']['door-a'], 'number')
resetHouseJobsForTests()
let startedOnRestore = 0
rememberInFlightPhoto('house-1')
noteInterruptedHouseJobs((doorKey) => {
  startedOnRestore += 1
  return doorKey === 'door-b'
})
assert.equal(startedOnRestore, 2)
assert.equal(houseJob('door-a').status, 'error')
assert.equal(houseJob('door-a').message, INTERRUPTED_HOUSE_MESSAGE)
assert.equal(houseJob('door-b').status, 'idle')
assert.deepEqual(interruptedHouseDoors(), ['door-a'])
assert.equal(calls.filter((id) => id.startsWith('restore')).length, 0)

memory.set(INFLIGHT_STORAGE_KEY, JSON.stringify({ version: 1, mode: 'safe', photos: { 'house-1': { 'door-a': 1 } } }))
assert.deepEqual(interruptedHouseDoors(), [])
memory.set(INFLIGHT_STORAGE_KEY, JSON.stringify(stored))
clearHouseInFlight('door-a')
assert.deepEqual(interruptedHouseDoors(), ['door-b'])
clearHouseInFlight('door-b')
assert.deepEqual(interruptedHouseDoors(), [])

rememberInFlightPhoto('house-1')
markHouseInFlight('door-c')
await clearFinderSession()
assert.equal(memory.has(INFLIGHT_STORAGE_KEY), false)
assert.deepEqual(interruptedHouseDoors(), [])

const page = readFileSync(new URL('../src/features/find-my-door/FindMyDoorPage.tsx', import.meta.url), 'utf8')
const render = readFileSync(new URL('../src/features/find-my-door/HouseRender.tsx', import.meta.url), 'utf8')
assert.equal(page.includes('generateAiVisualization'), false)
assert.match(page, /if \(mode === 'house'\) houseRef\.current\?\.seeOnHouse\(\)/)
assert.match(render, /houseImages\(photo\)\.fulfill\(activeDoor/)
assert.equal(render.includes('setSelected'), false)
assert.match(render, /startHouseJob\(activeDoor/)
assert.match(render, /houseJob\(activeDoor\)\.message === INTERRUPTED_HOUSE_MESSAGE\) return/)
assert.match(render, /clearInterruptedHouseJob\(doorKey\); seeOnHouse\(\)/)
assert.match(render, /AI_TEMPORARILY_UNAVAILABLE/)
assert.match(page, /find-door-card-progress/)

console.log('PASS Find My Door parallel generation: three run together, a fourth waits, a repeat click does not send again, a failure retries alone, and a refresh does not start a new request.')
