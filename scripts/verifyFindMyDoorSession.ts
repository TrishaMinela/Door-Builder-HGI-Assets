import assert from 'node:assert/strict'
import { bindHouseSession, clearFinderSession, houseImageStorageKey, loadFinderPhoto, loadHouseImages, readFinderProgress, saveFinderPhoto, tabForDoor, writeFinderProgress } from '../src/features/find-my-door/findMyDoorPersistence.ts'
import { houseImages, resetHouseImages } from '../src/features/find-my-door/houseImageCache.ts'
import { nextLeadSubmission } from '../src/features/find-my-door/entranceSession.ts'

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
assert.deepEqual(readFinderProgress(), progress)
assert.equal(tabForDoor(progress.tabs, 'door-1'), 'house')
assert.equal(tabForDoor(progress.tabs, 'door-3'), 'door')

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

await clearFinderSession()
assert.equal(readFinderProgress(), null)
assert.equal(await loadFinderPhoto('house-a'), null)
assert.equal((await loadHouseImages('house-a')).length, 0)

console.log('PASS Find My Door session: photo, images, tabs, and the sent lead survive storage and clear on start over.')
