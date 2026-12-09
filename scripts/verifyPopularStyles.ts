import assert from 'node:assert/strict'
import { POPULAR_STYLES, popularStyleIdMatching } from '../src/data/popularStyles.ts'
import { popularFit, analysisToEntranceDetection } from '../src/features/find-my-door/popularFit.ts'
import { sanitizeDoorBuilderDraft } from '../src/utils/doorBuilderDraft.ts'
import type { EntranceAnalysis } from '../src/features/find-my-door/entranceStructure.ts'

const single: EntranceAnalysis = {
  photoUsable: true, confidence: 0.96, doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular',
  architecture: 'Colonial', siding: 'clapboard', trim: 'white', existingDoor: 'one door', summary: 'Single door.',
}
const arched: EntranceAnalysis = { ...single, shape: 'arched', summary: 'That entrance looks arched. We don’t offer a round-top door for it. Try a clearer photo of a rectangular entry, or choose a different photo.' }
const low: EntranceAnalysis = { ...single, confidence: 0.2, doorStructure: 'unknown', sidelites: 'unknown', summary: 'We couldn’t clearly see the entrance.' }

assert.equal(POPULAR_STYLES.length, 15)
const ids = POPULAR_STYLES.map((style) => style.id)
assert.deepEqual(ids, ['modern-farmhouse', 'craftsman', 'farmhouse-sidelites', 'french-double', 'stacked-3-lite', 'signature-fir-dutchcraft', 'brushed-majestic', 'cherry-f482-sidelites', 'cherry-plank', 'shaker-eggshell', 'colonial-white', 'textured-half-chinchilla', 'rain-34', 'french-cherry-plank', 'mahogany-half'])
assert.equal(POPULAR_STYLES.find((style) => style.id === 'brushed-majestic')?.configuration.glassId, 'majestic-nickel')
assert.equal(POPULAR_STYLES.find((style) => style.id === 'brushed-majestic')?.configuration.selectedPaint, 'paint-navy')
assert.equal(POPULAR_STYLES.find((style) => style.id === 'signature-fir-dutchcraft')?.configuration.glassId, 'dutchcraft')

for (const style of POPULAR_STYLES) {
  const sanitized = sanitizeDoorBuilderDraft({ version: 1, configuration: style.configuration })
  assert.ok(sanitized, style.id)
  assert.equal(popularStyleIdMatching(sanitized), style.id, style.id)
  assert.equal(style.name.length > 0 && style.detail.length > 0, true)
}

const farmhouse = POPULAR_STYLES[0]
assert.equal(popularFit(null, null, farmhouse.configuration).status, 'waiting')
assert.equal(popularFit(arched, null, farmhouse.configuration).status, 'unsupported')
assert.match(popularFit(arched, null, farmhouse.configuration).status === 'unsupported' ? popularFit(arched, null, farmhouse.configuration).summary : '', /arched/)
assert.equal(popularFit(low, null, farmhouse.configuration).status, 'confirm')
assert.equal(popularFit(single, null, farmhouse.configuration).status, 'match')
assert.equal(analysisToEntranceDetection(single)?.doorStructure, 'single')
assert.equal(analysisToEntranceDetection(arched), null)
assert.equal(analysisToEntranceDetection(low), null)
const french = POPULAR_STYLES.find((style) => style.id === 'french-double')!
const mismatch = popularFit(single, null, french.configuration)
assert.equal(mismatch.status, 'mismatch')
if (mismatch.status === 'mismatch') assert.match(mismatch.summary, /two doors/)
assert.match(mismatch.status === 'mismatch' ? mismatch.summary : '', /This design stays as it is/)

console.log('PASS popular styles: 15 drafts, fit messages, and detection mapping.')
