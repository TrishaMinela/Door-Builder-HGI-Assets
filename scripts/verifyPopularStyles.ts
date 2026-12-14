import assert from 'node:assert/strict'
import { doorStyles, finishes, glassOptions, hardwareOptions } from '../src/data/options.ts'
import { resolveDoorProduct } from '../src/data/productCatalog.ts'
import { isGlassFamilyCompatible } from '../src/data/glassFamilyCompatibility.ts'
import { isCustomerSelectableGlass } from '../src/data/customerGlassAvailability.ts'
import { POPULAR_STYLES, popularStyleIdMatching } from '../src/data/popularStyles.ts'
import { resolvePopularStyleCard } from '../src/data/popularStyleCard.ts'
import { popularFit, analysisToEntranceDetection } from '../src/features/find-my-door/popularFit.ts'
import { sanitizeDoorBuilderDraft } from '../src/utils/doorBuilderDraft.ts'
import type { EntranceAnalysis } from '../src/features/find-my-door/entranceStructure.ts'

const archedCodes = new Set(['FRT', 'HRT', 'HDAT1', 'SAT', 'CA', 'CANGSS', 'FO', 'SO', 'SO2', 'QA', 'S4', 'SW'])

const single: EntranceAnalysis = {
  photoUsable: true, confidence: 0.96, doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular',
  architecture: 'Colonial', siding: 'clapboard', trim: 'white', existingDoor: 'one door', summary: 'Single door.',
}
const arched: EntranceAnalysis = { ...single, shape: 'arched', summary: 'That entrance looks arched. We don’t offer a round-top door for it. Try a clearer photo of a rectangular entry, or choose a different photo.' }
const low: EntranceAnalysis = { ...single, confidence: 0.2, doorStructure: 'unknown', sidelites: 'unknown', summary: 'We couldn’t clearly see the entrance.' }

assert.equal(POPULAR_STYLES.length, 15)
const ids = POPULAR_STYLES.map((style) => style.id)
assert.deepEqual(ids, ['modern-farmhouse', 'craftsman', 'stacked-3-lite', 'brushed-majestic', 'cherry-plank', 'shaker-eggshell', 'colonial-white', 'textured-half-chinchilla', 'mahogany-three-panel', 'oak-full-lite', 'diamond-lite', 'twin-lite', 'eight-panel', 'craftsman-cottage', 'colonial-toplights'])
assert.equal(POPULAR_STYLES.find((style) => style.id === 'brushed-majestic')?.configuration.glassId, 'majestic-nickel')
assert.equal(POPULAR_STYLES.find((style) => style.id === 'brushed-majestic')?.configuration.selectedPaint, 'paint-navy')
for (const removed of ['farmhouse-sidelites', 'french-double', 'signature-fir-dutchcraft', 'cherry-f482-sidelites', 'rain-34', 'french-cherry-plank', 'mahogany-half']) {
  assert.equal(ids.includes(removed), false, removed)
}

for (const style of POPULAR_STYLES) {
  const draft = style.configuration
  assert.equal(draft.selectedDoorConfigurationType, 'single', style.id)
  assert.equal(draft.sidelites, 'none', style.id)
  assert.equal(draft.doubleDoorLockPrep, '', style.id)
  const door = doorStyles.find((item) => item.id === draft.styleId)
  assert.ok(door, style.id)
  const finishId = draft.selectedFinishType === 'stain' ? draft.selectedStain : draft.selectedPaint
  const finish = finishes.find((item) => item.id === finishId)
  assert.ok(finish, style.id)
  const product = resolveDoorProduct(door, finish, draft.grainId || undefined, draft.doorLineId)
  assert.ok(product.matchingVariants.length > 0, style.id)
  assert.equal(archedCodes.has(product.styleCodes[0] ?? door.code), false, style.id)
  assert.ok(hardwareOptions.some((item) => item.id === draft.hardwareId), style.id)
  if (draft.glassId) {
    const glass = glassOptions.find((item) => item.id === draft.glassId)
    assert.ok(glass, style.id)
    assert.equal(isCustomerSelectableGlass(glass), true, style.id)
    assert.equal(isGlassFamilyCompatible(glass, draft.doorLineId), true, style.id)
    assert.ok(product.styleCodes.some((code) => glass.overlaysByDoorStyle[code]), style.id)
  }
  const sanitized = sanitizeDoorBuilderDraft({ version: 1, configuration: draft })
  assert.ok(sanitized, style.id)
  assert.equal(popularStyleIdMatching(sanitized), style.id, style.id)
  assert.equal(style.name.length > 0 && style.detail.length > 0, true)
}
const farmhouseCard = resolvePopularStyleCard(POPULAR_STYLES.find((style) => style.id === 'modern-farmhouse')!)
const farmhouseDefault = glassOptions.find((item) => item.id === 'f48-clear-grids')!.overlaysByDoorStyle.F48
assert.equal(farmhouseDefault.endsWith('F48INT12LWH.webp'), true)
assert.equal(farmhouseCard.glassOverlay?.endsWith('F48INT4LWH.webp'), true)
assert.notEqual(farmhouseCard.glassOverlay, farmhouseDefault)
for (const style of POPULAR_STYLES) {
  const card = resolvePopularStyleCard(style)
  assert.equal(card.finish.id, style.configuration.selectedFinishType === 'stain' ? style.configuration.selectedStain : style.configuration.selectedPaint, style.id)
  assert.equal(card.hardware.id, style.configuration.hardwareId, style.id)
  if (!style.configuration.glassId) {
    assert.equal(card.glass, null, style.id)
    continue
  }
  assert.equal(card.glass?.id, style.configuration.glassId, style.id)
  assert.ok(card.glassOverlay, style.id)
  if (style.configuration.gridPathId === 'sdl' && style.configuration.gridPattern === '4 Lite') {
    assert.equal(card.glassOverlay?.includes('4L'), true, style.id)
    assert.equal(card.glassOverlay?.includes('12L'), false, style.id)
  }
}

const styleIds = POPULAR_STYLES.map((style) => style.configuration.styleId)
const repeated = styleIds.filter((id, index) => styleIds.indexOf(id) !== index)
assert.deepEqual([...new Set(repeated)], ['f-full-lite'])

const farmhouse = POPULAR_STYLES[0]
assert.equal(popularFit(null, null, farmhouse.configuration).status, 'waiting')
assert.equal(popularFit(arched, null, farmhouse.configuration).status, 'unsupported')
assert.match(popularFit(arched, null, farmhouse.configuration).status === 'unsupported' ? popularFit(arched, null, farmhouse.configuration).summary : '', /arched/)
assert.equal(popularFit(low, null, farmhouse.configuration).status, 'confirm')
assert.equal(popularFit(single, null, farmhouse.configuration).status, 'match')
assert.equal(analysisToEntranceDetection(single)?.doorStructure, 'single')
assert.equal(analysisToEntranceDetection(arched), null)
assert.equal(analysisToEntranceDetection(low), null)
const toplights = POPULAR_STYLES.find((style) => style.id === 'colonial-toplights')!
const mismatch = popularFit({ ...single, doorStructure: 'double', summary: 'Two doors.' }, null, toplights.configuration)
assert.equal(mismatch.status, 'mismatch')
if (mismatch.status === 'mismatch') assert.match(mismatch.summary, /two doors/)
assert.match(mismatch.status === 'mismatch' ? mismatch.summary : '', /This design stays as it is/)

console.log('PASS popular styles: 15 drafts, fit messages, and detection mapping.')
