import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assembleRecommendations } from '../src/features/find-my-door/assembleRecommendations.ts'
import { EntranceAnalysisSession, nextLeadSubmission, photoCacheKey } from '../src/features/find-my-door/entranceSession.ts'
import { analysisFromConfirmation, configurationMatchesStructure, decideStructure, type EntranceAnalysis, type KnownStructure } from '../src/features/find-my-door/entranceStructure.ts'
import { RECIPES } from '../src/features/find-my-door/recipes.ts'
import { resolveRecommendation } from '../src/features/find-my-door/resolveRecommendation.ts'
import { aiEntranceFitInstructionBlock, entranceFitContext } from '../server/aiDoorVisualization.ts'
import { allowFindMyDoorAnalysis, resetFindMyDoorAnalysisLimit } from '../server/findMyDoorAnalysisLimit.ts'
import { sidelitePlacement } from '../src/data/sideliteConfigurations.ts'

const house = { architecture: 'Colonial', siding: 'white clapboard', trim: 'white', opening: 'single' as const }
const single: KnownStructure = { doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular' }
const base = (patch: Partial<EntranceAnalysis>): EntranceAnalysis => ({
  photoUsable: true, confidence: 0.96, doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular',
  architecture: 'Colonial', siding: 'white clapboard', trim: 'white', existingDoor: 'one door', summary: 'A clear single door.',
  ...patch,
})

function shown(analysis: EntranceAnalysis | null, mood: 'timeless' | 'bold' | 'modern' | 'warm' | 'coastal' | 'rustic' = 'timeless', light: 'lots' | 'some' | 'privacy' = 'lots') {
  const decision = decideStructure(analysis)
  if (decision.status !== 'ready') return { decision, doors: [] }
  return { decision, doors: assembleRecommendations({ mood, light, house: decision.house, structure: decision.structure }) }
}

function sides(doors: ReturnType<typeof assembleRecommendations>) {
  return doors.map((door) => `${door.configuration.doorConfigurationType}:${sidelitePlacement(door.configuration.sidelites, door.configuration.doorSwing.id, door.configuration.doorConfigurationType)}`)
}

const unfiltered = assembleRecommendations({ mood: 'timeless', light: 'lots', house })
assert.ok(unfiltered.filter((door) => door.configuration.doorConfigurationType === 'french').length >= 2, 'opening match is only a score, so French doors still outrank a single opening')
const forced = assembleRecommendations({
  mood: 'bold', light: 'lots', house,
  picks: [
    { id: 'bold-black-french', finishId: 'paint-black', reason: 'Black French doors.' },
    { id: 'bold-black-french', finishId: 'paint-forest', reason: 'Forest French doors.' },
    { id: 'bold-navy-full', finishId: 'paint-navy', reason: 'A navy single door.' },
  ],
})
assert.equal(forced.filter((door) => door.configuration.doorConfigurationType === 'french').length, 2)

const singleDoor = shown(base({}))
assert.equal(singleDoor.decision.status, 'ready')
assert.ok(singleDoor.doors.length > 0 && singleDoor.doors.length <= 3)
assert.equal(singleDoor.doors.every((door) => door.configuration.doorConfigurationType === 'single' && sidelitePlacement(door.configuration.sidelites, door.configuration.doorSwing.id, 'single') === 'none'), true)
assert.equal(assembleRecommendations({ mood: 'timeless', light: 'lots', house, structure: single, picks: forced.map((door) => ({ id: door.id, finishId: door.finish.id })) }).every((door) => door.configuration.doorConfigurationType === 'single'), true)

const doubles = shown(base({ doorStructure: 'double', summary: 'Two doors.' }), 'timeless', 'lots')
assert.ok(doubles.doors.length > 0 && doubles.doors.length <= 3)
assert.equal(doubles.doors.every((door) => door.configuration.doorConfigurationType === 'french'), true)
assert.ok(RECIPES.filter((recipe) => recipe.draft.selectedDoorConfigurationType === 'french').length >= 2, 'one French recipe was not enough variety for a double opening')

for (const side of ['left', 'right', 'both'] as const) {
  const result = shown(base({ sidelites: side, summary: `${side} sidelite` }), 'timeless', 'some')
  assert.ok(result.doors.length > 0 && result.doors.length <= 3, side)
  assert.deepEqual([...new Set(sides(result.doors))], [`single:${side}`])
}

const transom = shown(base({ transom: true, summary: 'Single door under a transom.' }))
assert.equal(transom.doors.every((door) => door.configuration.doorConfigurationType === 'single'), true)
assert.equal(transom.doors.every((door) => configurationMatchesStructure(door.configuration, { ...single, transom: true })), true)
const doubleTransom = shown(base({ doorStructure: 'double', transom: true, summary: 'Double doors under a transom.' }), 'timeless', 'lots')
assert.ok(doubleTransom.doors.length > 0)
assert.equal(doubleTransom.doors.every((door) => door.configuration.doorConfigurationType === 'french'), true)
const varied = shown(base({}), 'timeless', 'lots')
assert.equal(new Set(varied.doors.map((door) => door.configuration.style.id)).size, varied.doors.length)
assert.ok(['F', 'F48', 'F482'].includes(varied.doors[0]?.configuration.product.styleCodes[0] ?? ''), 'timeless lots of light stays in that glass pool')

const windows = shown(base({ sidelites: 'none', summary: 'Single door. The tall windows beside it are house windows.' }), 'rustic', 'some')
assert.equal(windows.doors.every((door) => sidelitePlacement(door.configuration.sidelites, door.configuration.doorSwing.id, 'single') === 'none'), true)

const unclear = shown(base({ confidence: 0.4, doorStructure: 'unknown', sidelites: 'unknown', transom: null, shape: 'unknown', summary: 'The entrance is partly hidden.' }))
assert.equal(unclear.decision.status, 'confirm')
assert.equal(unclear.doors.length, 0)
const confirmed = analysisFromConfirmation('single', base({ confidence: 0.4, doorStructure: 'unknown', sidelites: 'unknown', transom: null }))
assert.equal(shown(confirmed).doors.every((door) => door.configuration.doorConfigurationType === 'single'), true)

const arched = shown(base({ shape: 'arched', summary: 'Round-top entry.' }))
assert.equal(arched.decision.status, 'unsupported')
assert.equal(arched.doors.length, 0)

const conflict = shown(base({}), 'timeless', 'lots')
assert.equal(conflict.doors.some((door) => door.configuration.doorConfigurationType === 'french'), false)

const failed = shown(base({ photoUsable: false, summary: 'Not an entrance.' }))
assert.equal(failed.decision.status, 'failed')
assert.equal(failed.doors.length, 0)
assert.equal(shown(null).decision.status, 'waiting')

const session = new EntranceAnalysisSession()
let starts = 0
const first = session.start('photo-a', () => { starts += 1; return Promise.resolve(base({})) })
const second = session.start('photo-a', () => { starts += 1; return Promise.resolve(base({ doorStructure: 'double' })) })
assert.equal(first, second)
assert.equal(starts, 1)
assert.equal((await first).doorStructure, 'single')
let aborted = false
const hanging = session.start('photo-b', (signal) => new Promise((resolve, reject) => {
  signal.addEventListener('abort', () => { aborted = true; reject(new DOMException('Aborted', 'AbortError')) })
  setTimeout(() => resolve(base({})), 5000)
}))
session.start('photo-c', () => Promise.resolve(base({ doorStructure: 'double' })))
await hanging.catch((error: unknown) => { assert.equal(error instanceof DOMException && error.name, 'AbortError') })
assert.equal(aborted, true)
assert.equal(session.lookup('photo-a'), null)
assert.equal(session.lookup('photo-c')?.doorStructure, 'double')

const firstLead = nextLeadSubmission(null, 'ada@example.com|555|door-a', () => 'id-1')
const repeat = nextLeadSubmission(firstLead, 'ada@example.com|555|door-a', () => 'id-2')
const changed = nextLeadSubmission(firstLead, 'ada@example.com|555|door-b', () => 'id-3')
assert.deepEqual(repeat, { id: 'id-1', signature: 'ada@example.com|555|door-a', repeat: true })
assert.equal(changed.id, 'id-3')
assert.equal(changed.repeat, false)

resetFindMyDoorAnalysisLimit()
for (let attempt = 0; attempt < 8; attempt += 1) assert.equal(allowFindMyDoorAnalysis('203.0.113.5', 1_000), true)
assert.equal(allowFindMyDoorAnalysis('203.0.113.5', 1_000), false)
assert.equal(allowFindMyDoorAnalysis('203.0.113.9', 1_000), true)
assert.equal(allowFindMyDoorAnalysis('', 1_000), true)
resetFindMyDoorAnalysisLimit()

const detected = { doorStructure: 'single' as const, sidelites: 'none' as const, transom: false, widthClass: 'standard' as const, approximateWidthRatio: 0.35, structurallyWide: false, confidence: 0.9, summary: 'Single door.' }
const legacy = aiEntranceFitInstructionBlock(entranceFitContext(detected, 'use-selected-product'))
assert.match(legacy, /widen, narrow, remove, add, or reconstruct/)
assert.doesNotMatch(legacy, /Do not widen a single opening into French doors/)
assert.equal(entranceFitContext(detected, 'not-a-strategy').strategy, 'use-selected-product')
const preserved = aiEntranceFitInstructionBlock(entranceFitContext(detected, 'preserve-opening'))
assert.match(preserved, /Do not widen a single opening into French doors/)
assert.match(preserved, /nearby window is not a sidelite/i)

const page = readFileSync(new URL('../src/features/find-my-door/FindMyDoorPage.tsx', import.meta.url), 'utf8')
const recommend = readFileSync(new URL('../api/recommend-door.ts', import.meta.url), 'utf8')
const detect = readFileSync(new URL('../api/detect-entrance-structure.ts', import.meta.url), 'utf8')
const generate = readFileSync(new URL('../api/generate-door-visualization.ts', import.meta.url), 'utf8')
const visualizer = readFileSync(new URL('../src/features/home-visualizer/HomeVisualizer.tsx', import.meta.url), 'utf8')
const houseRender = readFileSync(new URL('../src/features/find-my-door/HouseRender.tsx', import.meta.url), 'utf8')
assert.match(page, /\[photoKey, analysisAttempt\]/)
assert.equal(page.includes('[mood, light, analysis, confirmation, photoKey]'), true)
assert.equal(page.includes('loadRecommendationDraw('), true)
assert.equal(page.includes('Show me more'), false)
assert.equal(page.includes('regenerateRecommendationSeed'), false)
const analysisEffect = page.slice(page.indexOf('const url = photoRef.current'), page.indexOf('}, [photoKey, analysisAttempt]'))
assert.equal(/mood|light/.test(analysisEffect), false)
assert.match(page, /const flow: JourneyStep\[\] = \['photo', 'style', 'glass', 'results'\]/)
assert.match(page, /setStep\('glass'\)/)
assert.match(page, /const rejection = decision.status === 'unsupported' \|\| decision.status === 'failed' \? decision.summary : ''/)
const glassStep = page.slice(page.indexOf("{step === 'glass'"), page.indexOf("{step === 'results'"))
assert.match(glassStep, /rejection &&/)
assert.match(glassStep, /Use a clearer photo/)
assert.match(glassStep, /Start over/)
assert.match(glassStep, /See options/)
assert.equal(glassStep.includes('See my door'), false)
assert.match(glassStep, /decision.status === 'confirm'/)
assert.match(page, /CONFIRM_CHOICES.map/)
assert.equal(page.includes('round-top'), false)
assert.equal(page.includes("We don’t offer a round-top"), false)
assert.equal(page.includes('readHouse'), false)
assert.equal(page.includes('submissionId: crypto.randomUUID()'), false)
assert.equal(page.includes('house: emptyHouse'), false)
assert.match(page, /nextLeadSubmission/)
assert.match(recommend, /A nearby house window is not a sidelite/)
assert.equal(detect.includes('preserve-opening'), false)
assert.equal(detect.includes('entranceStructure'), false)
assert.equal(generate.includes('preserve-opening'), false)
assert.match(visualizer, /use-selected-product/)
assert.equal(visualizer.includes('preserve-opening'), false)
const sameBytes = new TextEncoder().encode('same-house-photo')
const otherBytes = new TextEncoder().encode('other-house-photo')
assert.equal(await photoCacheKey(sameBytes), await photoCacheKey(sameBytes))
assert.notEqual(await photoCacheKey(sameBytes), await photoCacheKey(otherBytes))
assert.match(houseRender, /entranceDetection !== undefined/)
assert.match(houseRender, /fitStrategy: 'preserve-opening'/)
assert.match(houseRender, /generateAiVisualization/)
assert.match(houseRender, /onStateChange=\{onDoorSource\}/)
assert.equal(houseRender.includes('onStateChange={(state)'), false)
const halfLite = RECIPES.find((recipe) => recipe.styleCode === 'S')
assert.ok(halfLite)
const halfWithMissingSixLite = {
  ...halfLite,
  draft: { ...halfLite.draft, selectedGlassCategory: 'clear', glassId: 's-clear-grids', glassVariantConfirmed: true, gridPathId: 'sdl', gridPattern: '6 Lite' as const },
}
const halfResolved = resolveRecommendation(halfWithMissingSixLite, halfLite.defaultFinishId, 'Half lite grids stay on artwork that exists for this slab.', house, 'timeless')
assert.ok(halfResolved, 'half lite with grids still resolves')
const halfOverlay = halfResolved.preview.glass?.overlaysByDoorStyle.S ?? ''
assert.match(halfOverlay, /SINT9LWH\.webp$/)
assert.equal(halfOverlay.includes('SINT6L'), false)
const threeQuarter = RECIPES.find((recipe) => recipe.id === 'timeless-black-34')
assert.ok(threeQuarter)
const sixLite = { ...threeQuarter, draft: { ...threeQuarter.draft, gridPattern: '6 Lite' as const } }
const sixResolved = resolveRecommendation(sixLite, threeQuarter.defaultFinishId, 'Three quarter lite can use the six lite file that exists.', house, 'timeless')
assert.match(sixResolved?.preview.glass?.overlaysByDoorStyle.F48 ?? '', /F48INT6LWH\.webp$/)

for (const recipe of RECIPES) {
  const resolved = resolveRecommendation(recipe, recipe.defaultFinishId, '', house, recipe.moods[0])
  assert.ok(resolved, `${recipe.id} does not resolve`)
}

console.info('Find My Door keeps recommendations inside the detected entrance, including fewer than three and the low-confidence paths.')
