import assert from 'node:assert/strict'
import { acceptedHouseImage, bindHouseSession, clearFinderSession, houseImageStorageKey, loadFinderPhoto, loadHouseImages, readFinderProgress, readStoredAnalysis, saveFinderPhoto, tabForDoor, writeFinderProgress, writeStoredAnalysis } from '../src/features/find-my-door/findMyDoorPersistence.ts'
import { houseImages, resetHouseImages } from '../src/features/find-my-door/houseImageCache.ts'
import { EntranceAnalysisSession, nextLeadSubmission } from '../src/features/find-my-door/entranceSession.ts'
import { recommendationSeedFor } from '../src/features/find-my-door/recommendationSession.ts'
import type { EntranceAnalysis } from '../src/features/find-my-door/entranceStructure.ts'

const memory = new Map<string, string>()
Object.assign(globalThis, {
  sessionStorage: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => memory.set(key, value),
    removeItem: (key: string) => memory.delete(key),
  },
})

const progress = {
  photoKey: 'house-a',
  photoName: 'house.jpg',
  step: 'results' as const,
  mood: 'timeless' as const,
  light: 'lots' as const,
  selected: 2,
  tabs: { 'door-1': 'house' as const, 'door-2': 'door' as const },
  confirmation: null,
  contact: { fullName: 'Ada', email: 'ada@example.com', phone: '5551234567', zip: '12345', notes: '' },
  sent: true,
  lead: { id: 'lead-1', signature: 'ada@example.com|5551234567|door-1' },
}
writeFinderProgress(progress)
const stored = readFinderProgress()
assert.equal(stored?.photoKey, progress.photoKey)
assert.equal(stored?.mode, 'live')
assert.equal(stored?.version, 1)
assert.equal(stored?.step, 'results')
assert.equal(stored?.selected, 2)
assert.equal(stored?.sent, true)
assert.deepEqual(stored?.tabs, progress.tabs)
assert.equal(tabForDoor(progress.tabs, 'door-1'), 'house')
assert.equal(tabForDoor(progress.tabs, 'door-3'), 'door')
writeFinderProgress({ ...progress, featuredDoorId: 'gallery-door' })
writeFinderProgress({ ...progress, selected: 1 })
assert.equal(readFinderProgress()?.featuredDoorId, 'gallery-door')
assert.equal(readFinderProgress()?.selected, 1)
writeFinderProgress({ ...progress, step: 'popular' } as typeof progress)
assert.equal(readFinderProgress()?.step, 'photo', 'a saved popular-styles step returns to the photo step')
writeFinderProgress(progress)

const photo = new Blob(['house-a'], { type: 'image/jpeg' })
await saveFinderPhoto('house-a', photo)
await saveFinderPhoto('house-b', new Blob(['house-b'], { type: 'image/jpeg' }))
assert.equal(await (await loadFinderPhoto('house-a'))?.text(), 'house-a')
assert.equal(houseImageStorageKey('house-a', 'door-1').includes('house-b'), false)

resetHouseImages()
const urlA = 'blob:house-a'
await bindHouseSession(urlA, 'house-a')
houseImages(urlA).fulfill('door-1', 'data:image/png,aaa')
houseImages(urlA).fulfill('door-2', 'data:image/png,bbb')
const savedA = await loadHouseImages('house-a')
assert.deepEqual(savedA.map(([door]) => door).sort(), ['door-1', 'door-2'])
assert.equal((await loadHouseImages('house-b')).length, 0)

resetHouseImages()
const restoredUrl = 'blob:restored'
await bindHouseSession(restoredUrl, 'house-a')
assert.equal(houseImages(restoredUrl).get('door-1'), 'data:image/png,aaa')
assert.equal(houseImages(restoredUrl).begin('door-1'), 'cached')
assert.equal(houseImages('blob:other-house').has('door-1'), false)

const repeat = nextLeadSubmission(progress.lead, progress.lead.signature, () => 'new-id')
assert.equal(repeat.repeat, true)
assert.equal(repeat.id, 'lead-1')

const reading: EntranceAnalysis = {
  photoUsable: true, confidence: 0.96, doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular',
  architecture: 'Colonial', siding: 'clapboard', trim: 'white', existingDoor: 'a single door', summary: 'Safe-mode placeholder reading.',
}
writeStoredAnalysis('house-safe', reading, 'safe')
writeFinderProgress({ ...progress, photoKey: 'house-safe', mode: 'safe', confirmation: reading })
sessionStorage.setItem('hgi-find-my-door-recommendation-seeds', JSON.stringify({
  version: 1, mode: 'safe', sets: { 'house-safe|timeless|lots|single|none|rectangular': { seed: 'set-mock', order: ['mock-door'], generation: 0, relaxations: [] } },
}))
assert.equal(readFinderProgress('live'), null)
assert.equal(sessionStorage.getItem('hgi-find-my-door-progress'), null)
assert.equal(sessionStorage.getItem('hgi-find-my-door-recommendation-seeds'), null)
assert.notEqual(recommendationSeedFor('house-safe|timeless|lots|single|none|rectangular'), 'set-mock')
const safeSession = new EntranceAnalysisSession()
let reread = 0
await safeSession.start('house-safe', () => { reread += 1; return Promise.resolve({ ...reading, summary: 'Live reading.' }) })
assert.equal(reread, 1)
assert.equal(readStoredAnalysis('house-safe', 'live')?.summary, 'Live reading.')
assert.equal(readStoredAnalysis('house-safe', 'safe'), null)

resetHouseImages()
const safeUrl = 'blob:safe-house'
await bindHouseSession(safeUrl, 'house-safe')
houseImages(safeUrl).fulfill('door-9', 'data:image/png,safe-placeholder', 'safe')
assert.equal((await loadHouseImages('house-safe', 'safe')).length, 1)
assert.equal(acceptedHouseImage('data:image/png,legacy', 'live'), null)
assert.equal(acceptedHouseImage({ v: 1, mode: 'safe', image: 'data:image/png,safe-placeholder' }, 'live'), null)
assert.equal(acceptedHouseImage({ v: 1, mode: 'live', image: 'data:image/jpeg,real' }, 'live'), 'data:image/jpeg,real')
resetHouseImages()
const liveUrl = 'blob:live-house'
await bindHouseSession(liveUrl, 'house-safe')
assert.equal(houseImages(liveUrl).has('door-9'), false)
assert.equal((await loadHouseImages('house-safe', 'safe')).length, 0)
assert.equal((await loadHouseImages('house-safe', 'live')).length, 0)

await clearFinderSession()
assert.equal(readFinderProgress(), null)
assert.equal(await loadFinderPhoto('house-a'), null)
assert.equal((await loadHouseImages('house-a')).length, 0)

console.log('PASS Find My Door session: photo, images, tabs, and the sent lead survive storage and clear on start over. A safe-mode reading or picture is discarded in a live session.')
