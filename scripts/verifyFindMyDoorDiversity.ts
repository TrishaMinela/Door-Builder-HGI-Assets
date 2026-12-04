import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { AESTHETIC_STYLES, FINISH_WEIGHTS, HARDWARE_WEIGHTS, LINE_WEIGHTS } from '../src/features/find-my-door/aestheticWeights.ts'
import { DOOR_POOLS, FINISH_POOLS, SIDELITE_CHOICES } from '../src/features/find-my-door/findMyDoorDesignMatrix.v1.ts'
import { createRng, diversityScore, sampleDiverse, varietyOf, visualFamily, type VarietyDoor } from '../src/features/find-my-door/recommendationVariety.ts'
import { loadRecommendationDraw, recommendationInputKey, recommendationSeedFor, regenerateRecommendationSeed, requestMoreRecommendations } from '../src/features/find-my-door/recommendationSession.ts'
import { houseImageGeneration, houseImages, resetHouseImages } from '../src/features/find-my-door/houseImageCache.ts'
import { readFileSync } from 'node:fs'
import { configurationMatchesStructure, type KnownStructure } from '../src/features/find-my-door/entranceStructure.ts'
import { recommendEntrances, type RankedRecommendation } from '../src/features/find-my-door/recommendEntrance.ts'
import type { HouseReading, LightPreference, StyleMood } from '../src/features/find-my-door/types.ts'
import { LIGHT_CHOICES, STYLE_CHOICES } from '../src/features/find-my-door/types.ts'
import { sidelitePlacement } from '../src/data/sideliteConfigurations.ts'
import { DOOR_BUILDER_DRAFT_VERSION, isDoorBuilderDraftVisualizerReady, sanitizeDoorBuilderDraft } from '../src/utils/doorBuilderDraft.ts'

const moods = STYLE_CHOICES.map((choice) => choice.id)
const lights = LIGHT_CHOICES.map((choice) => choice.id)
const reference: HouseReading = { architecture: 'Colonial', siding: 'white clapboard', trim: 'white', opening: 'single' }
const entrances: { id: string; structure: KnownStructure }[] = []
for (const doorStructure of ['single', 'double'] as const) {
  for (const sidelites of ['none', 'left', 'right', 'both'] as const) {
    for (const transom of [false, true]) {
      entrances.push({
        id: `${doorStructure}-${sidelites}${transom ? '-transom' : ''}`,
        structure: { doorStructure, sidelites, transom, shape: 'rectangular' },
      })
    }
  }
}

function codeOf(door: RankedRecommendation) {
  return door.configuration.product.styleCodes[0] || door.configuration.style.code
}

function finishFamily(id: string) {
  if (id.startsWith('stain-')) return 'stain'
  if (/white|eggshell|cozy|coastal|pewter|wicker/.test(id)) return 'light'
  return 'dark'
}

const rows: string[][] = []
const fallbacks: string[] = []
let checked = 0

for (const mood of moods) {
  for (const light of lights) {
    for (const entrance of entrances) {
      const doors = recommendEntrances({ mood, light, house: reference, structure: entrance.structure })
      assert.ok(doors.length > 0 && doors.length <= 3, `${mood} ${light} ${entrance.id} returned ${doors.length}`)
      const styles = doors.map((door) => door.configuration.style.id)
      const unique = new Set(styles)
      assert.equal(doors.filter((door) => door.finishOnlyFallback).length, doors.length - unique.size, `${mood} ${light} ${entrance.id} fallback flag`)
      if (unique.size < doors.length) fallbacks.push(`${mood} / ${light} / ${entrance.id}: ${doors.map(codeOf).join(', ')}`)
      if (entrance.structure.sidelites === 'none' && entrance.structure.doorStructure === 'single' && !entrance.structure.transom) {
        const allowed = new Set(DOOR_POOLS[mood][light].map((item) => item.code))
        assert.ok(doors.every((door) => allowed.has(codeOf(door))), `${mood} ${light} stayed in the design pool`)
        assert.equal(new Set(doors.map((door) => visualFamily(codeOf(door)))).size, doors.length, `${mood} ${light} repeated a door shape`)
      }
      const withoutTransom = entrance.structure.transom
        ? recommendEntrances({ mood, light, house: reference, structure: { ...entrance.structure, transom: false } })
        : doors
      if (entrance.structure.transom) {
        assert.deepEqual(doors.map(codeOf), withoutTransom.map(codeOf), `${mood} ${light} ${entrance.id} transom changed the door`)
        assert.deepEqual(doors.map((door) => door.finish.id), withoutTransom.map((door) => door.finish.id))
      }
      for (const door of doors) {
        checked += 1
        assert.equal(configurationMatchesStructure(door.configuration, entrance.structure), true, door.id)
        const loaded = sanitizeDoorBuilderDraft({ version: DOOR_BUILDER_DRAFT_VERSION, configuration: door.draft })
        assert.ok(loaded && isDoorBuilderDraftVisualizerReady(loaded, true), door.id)
        for (const field of ['selectedDoorConfigurationType', 'styleId', 'doorLineId', 'grainId', 'sidelites', 'sideliteStyleId', 'sideliteGlassId', 'selectedFinishType', 'selectedPaint', 'selectedStain', 'jambFinishColor', 'glassId', 'gridPattern', 'hardwareId', 'doubleDoorLockPrep', 'doorSwingId', 'glassFrameFinishId'] as const) {
          assert.equal(loaded[field], door.draft[field], `${door.id} ${field}`)
        }
        assert.equal(sidelitePlacement(loaded.sidelites, loaded.doorSwingId, loaded.selectedDoorConfigurationType), entrance.structure.sidelites, `${door.id} loaded side`)
        assert.ok(codeOf(door), door.id)
        assert.equal(door.configuration.jambFinishColor, door.finish.name, door.id)
        if (door.configuration.glass) assert.equal(door.configuration.glassFrameFinishColor, door.finish.name, door.id)
        const side = sidelitePlacement(door.configuration.sidelites, door.configuration.doorSwing.id, door.configuration.doorConfigurationType)
        assert.equal(side, entrance.structure.sidelites, `${door.id} ${side}`)
        const expectedSlabs = SIDELITE_CHOICES[codeOf(door)] ?? []
        if (entrance.structure.sidelites !== 'none') assert.ok(expectedSlabs.includes(door.configuration.sideliteSlab as 'fsl'), `${codeOf(door)} slab ${door.configuration.sideliteSlab}`)
        if (light === 'privacy') {
          assert.ok(!door.configuration.glass || !/clear/i.test(door.configuration.glass.id), `${codeOf(door)} privacy door glass`)
          if (entrance.structure.sidelites !== 'none') assert.equal(door.configuration.sideliteGlass?.glassCategory, 'Privacy Glass', `${codeOf(door)} privacy sidelite`)
        }
        assert.match(door.hardwareName, /Satin Nickel|Matte Black|Dark Bronze|Venetian Bronze/, door.hardwareName)
        const mainHasGrids = /grid/i.test(door.configuration.glass?.id ?? '') && !/no-grid/i.test(door.configuration.glass?.id ?? '')
        if (mainHasGrids) assert.ok(door.configuration.grid?.gridPattern, door.id)
        if (entrance.structure.sidelites !== 'none' && mainHasGrids && door.configuration.sideliteGlass) {
          const sideliteHasGrid = /grid/i.test(`${door.configuration.sideliteGlass.glass} ${door.configuration.sideliteGlass.gridPattern ?? ''}`)
          const slabHasGrids = door.configuration.sideliteSlab !== 's2sl' && door.configuration.sideliteSlab !== 'cr14sl'
          if (slabHasGrids) assert.equal(sideliteHasGrid, true, `${codeOf(door)} sidelite glass`)
        }
        rows.push([
          mood, light, entrance.structure.doorStructure, entrance.structure.sidelites, String(entrance.structure.transom),
          door.matchRole, codeOf(door), door.configuration.doorLine, door.configuration.grain || '',
          door.finish.id, door.configuration.glass?.id || 'none', door.configuration.grid?.gridPattern || 'none',
          door.configuration.sideliteSlab || 'none', door.configuration.sideliteGlass?.glass || 'none', door.configuration.sideliteGlass?.gridPattern || 'none',
          door.hardwareName, door.configuration.jambFinishColor || '', door.configuration.glassFrameFinishColor || door.configuration.jambFinishColor || '',
          String(door.finishOnlyFallback),
        ])
      }
    }
  }
}

const codesForLight = (light: LightPreference) => moods.flatMap((mood) => recommendEntrances({
  mood, light, house: reference, structure: { doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular' },
}).map(codeOf))
const lotsCodes = codesForLight('lots')
const someCodes = codesForLight('some')
assert.ok(new Set(lotsCodes).size >= 3, `lots aesthetics collapsed to ${[...new Set(lotsCodes)].join(', ')}`)
assert.notEqual(lotsCodes.join(), someCodes.join(), 'glass preference did not change the doors')

const single: KnownStructure = { doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular' }
function finishFor(house: HouseReading, mood: StyleMood = 'timeless') {
  return recommendEntrances({ mood, light: 'lots', house, structure: single })[0].finish.id
}
const whiteHouse: HouseReading = { architecture: 'Colonial', siding: 'white clapboard', trim: 'white', opening: 'single' }
const darkHouse: HouseReading = { architecture: 'Modern', siding: 'dark charcoal', trim: 'black', opening: 'single' }
const brickHouse: HouseReading = { architecture: 'Victorian', siding: 'red brick', trim: 'white', opening: 'single' }
const woodHouse: HouseReading = { architecture: 'Craftsman', siding: 'natural wood', trim: 'stone', opening: 'single' }
assert.notEqual(finishFor(whiteHouse), finishFor(darkHouse))

const stable = recommendEntrances({ mood: 'timeless', light: 'lots', house: whiteHouse, structure: single, seed: 'stable-seed' })
const stableAgain = recommendEntrances({ mood: 'timeless', light: 'lots', house: whiteHouse, structure: single, seed: 'stable-seed' })
assert.deepEqual(stable.map((door) => door.id), stableAgain.map((door) => door.id))
const variedSeeds = new Set(Array.from({ length: 12 }, (_, index) => recommendEntrances({
  mood: 'timeless', light: 'lots', house: whiteHouse, structure: single, seed: `house-seed-${index}`,
}).map((door) => `${codeOf(door)}:${door.finish.id}`).join('|')))
assert.ok(variedSeeds.size >= 2, 'different seeds never changed the set')
let whiteDark = 0
let darkLight = 0
let brickDark = 0
let woodStain = 0
let whiteStain = 0
for (let index = 0; index < 24; index += 1) {
  const whitePick = finishFamily(recommendEntrances({ mood: 'timeless', light: 'lots', house: whiteHouse, structure: single, seed: `shift-${index}` })[0].finish.id)
  const darkPick = finishFamily(recommendEntrances({ mood: 'timeless', light: 'lots', house: darkHouse, structure: single, seed: `shift-${index}` })[0].finish.id)
  const brickPick = finishFamily(recommendEntrances({ mood: 'timeless', light: 'lots', house: brickHouse, structure: single, seed: `shift-${index}` })[0].finish.id)
  const woodPick = finishFamily(recommendEntrances({ mood: 'warm', light: 'some', house: woodHouse, structure: single, seed: `shift-${index}` })[0].finish.id)
  const warmWhite = finishFamily(recommendEntrances({ mood: 'warm', light: 'some', house: darkHouse, structure: single, seed: `shift-${index}` })[0].finish.id)
  if (whitePick === 'dark' || whitePick === 'stain') whiteDark += 1
  if (darkPick === 'light') darkLight += 1
  if (brickPick === 'dark' || brickPick === 'stain') brickDark += 1
  if (woodPick === 'stain') woodStain += 1
  if (warmWhite === 'stain') whiteStain += 1
}
assert.ok(whiteDark > darkLight - 4 && whiteDark >= 12, `white ${whiteDark}/24 dark, dark house light ${darkLight}/24`)
assert.ok(darkLight >= 12, `dark siding did not favor light doors (${darkLight}/24)`)
assert.ok(brickDark >= 12, `red brick did not favor dark or wood (${brickDark}/24)`)
assert.ok(woodStain > whiteStain, `wood stain ${woodStain}/24 vs dark-siding stain ${whiteStain}/24`)
const referenceSet = recommendEntrances({ mood: 'timeless', light: 'lots', house: reference, structure: single })
const score = diversityScore(referenceSet.map((door) => varietyOf(
  { code: codeOf(door), door, score: 1 },
  FINISH_POOLS.timeless.find((item) => item.id === door.finish.id)?.palette ?? 'other',
)))
assert.ok(score >= 0.55, `diversity score ${score}`)
const memory = new Map<string, string>()
Object.assign(globalThis, { sessionStorage: { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value) } })
const inputKey = recommendationInputKey('photo-hash', 'timeless', 'lots', single)
assert.equal(recommendationSeedFor(inputKey), recommendationSeedFor(inputKey))
const regenerated = regenerateRecommendationSeed(inputKey)
assert.notEqual(regenerated, recommendationSeedFor('photo-hash|other'))
assert.equal(recommendationSeedFor(inputKey), regenerated)
const page = readFileSync('src/features/find-my-door/FindMyDoorPage.tsx', 'utf8')
assert.ok(page.includes('loadRecommendationDraw('))
assert.equal(page.includes('requestMoreRecommendations('), false)
assert.equal(page.includes('Show me more'), false)

const sessionInput = { photoKey: 'photo-hash-more', mood: 'timeless' as const, light: 'lots' as const, house: whiteHouse, structure: single }
const firstSet = loadRecommendationDraw(sessionInput)
const firstKeys = firstSet.map((door) => door.cacheKey)
assert.deepEqual(loadRecommendationDraw(sessionInput).map((door) => door.cacheKey), firstKeys)
const sameFamily = (finish: string): { variety: VarietyDoor } => ({
  variety: { code: 'S1', family: 'raised-panel', finishId: finish, palette: finish, glassId: 'none', hardwareModel: finish, sidelite: 'none', material: 'steel|', weight: 10 },
})
const limited = sampleDiverse([sameFamily('paint-black'), sameFamily('paint-navy'), sameFamily('paint-white')], 3, createRng('one-family'))
assert.ok(limited.relaxations.includes('family'), 'a single silhouette must be reported when no other shape exists')
assert.equal(limited.picked.length, 3)
resetHouseImages()
const photo = 'blob:master-matrix-house'
houseImages(photo).fulfill(firstKeys[0], 'data:image/png;base64,kept')
const generation = houseImageGeneration()
const fetches: string[] = []
const originalFetch = globalThis.fetch
globalThis.fetch = ((url: RequestInfo | URL) => { fetches.push(String(url)); throw new Error('unexpected fetch') }) as typeof fetch
let more: ReturnType<typeof requestMoreRecommendations>
try {
  more = requestMoreRecommendations(sessionInput)
} finally {
  globalThis.fetch = originalFetch
}
assert.equal(fetches.length, 0, `asking for more doors called ${fetches.join(', ')}`)
assert.equal(houseImages(photo).get(firstKeys[0]), 'data:image/png;base64,kept')
assert.equal(houseImages(photo).begin(firstKeys[0]), 'cached')
assert.equal(houseImageGeneration(), generation)
assert.deepEqual(loadRecommendationDraw(sessionInput).map((door) => door.cacheKey), more.doors.map((door) => door.cacheKey))
const repeated = more.doors.filter((door) => firstKeys.includes(door.cacheKey))
if (repeated.length) assert.ok(more.relaxations.includes('repeated-current'))
else assert.equal(repeated.length, 0)

const left = recommendEntrances({
  mood: 'timeless', light: 'some', house: reference,
  structure: { doorStructure: 'single', sidelites: 'left', transom: false, shape: 'rectangular' },
})
assert.ok(left.some((door) => codeOf(door) !== 'F48'), 'sidelites collapsed to 3/4 lite only')

const header = ['aesthetic', 'glass', 'entrance', 'sidelites', 'transom', 'role', 'door_code', 'line', 'grain', 'finish', 'glass_id', 'grid', 'sidelite', 'sidelite_glass', 'sidelite_grid', 'hardware', 'jamb_finish', 'frame_finish', 'finish_only_fallback']
const csv = [header.join(','), ...rows.map((row) => row.map((cell) => /[",\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell).join(','))].join('\n')
const weightLines = moods.map((mood) => {
  const styles = AESTHETIC_STYLES[mood].map((item) => `${item.code} ${item.weight}`).join(', ')
  const lines = LINE_WEIGHTS[mood].map((item) => `${item.lineId} ${item.weight}`).join(', ')
  const colors = FINISH_WEIGHTS[mood].map((item) => `${item.id} ${item.weight}`).join(', ')
  const handles = HARDWARE_WEIGHTS[mood].map((item) => `${item.manufacturer} ${item.style} ${item.finish} (${item.door}) ${item.weight}`).join('; ')
  return `### ${STYLE_CHOICES.find((choice) => choice.id === mood)?.name}\n\n- Styles: ${styles}\n- Lines: ${lines}\n- Finishes: ${colors}\n- Hardware: ${handles}\n`
}).join('\n')
const examples = [
  ['Timeless on white clapboard', 'timeless' as StyleMood, 'lots' as LightPreference, whiteHouse],
  ['Bold on white clapboard', 'bold' as StyleMood, 'lots' as LightPreference, whiteHouse],
  ['Warm on natural wood', 'warm' as StyleMood, 'some' as LightPreference, woodHouse],
  ['Coastal on red brick', 'coastal' as StyleMood, 'lots' as LightPreference, brickHouse],
].map(([title, mood, light, house]) => {
  const doors = recommendEntrances({ mood: mood as StyleMood, light: light as LightPreference, house: house as HouseReading, structure: single })
  const body = doors.map((door) => `- ${door.matchRole}: ${codeOf(door)}, ${door.configuration.doorLine}, ${door.finish.name}, ${door.configuration.glass?.name || 'no glass'}, ${door.hardwareName}`).join('\n')
  return `### ${title}\n\n${body}\n`
}).join('\n')
const markdown = `# Find My Door recommendation matrix

Reference house for the full grid: white clapboard, white trim, Colonial. A transom does not change the product. Weights are preferences; a door is listed only when the Door Builder catalog accepts the whole configuration.

Finish-only repeats: ${fallbacks.length === 0 ? 'none in this grid.' : fallbacks.map((item) => `\n- ${item}`).join('')}

Checked ${checked} configurations.

${weightLines}
## House color examples

${examples}
## Full grid

See \`find-my-door-recommendation-matrix.csv\` for every aesthetic, glass choice, and entrance.
`
const docs = 'docs'
mkdirSync(docs, { recursive: true })
writeFileSync(`${docs}/find-my-door-recommendation-matrix.md`, markdown)
writeFileSync(`${docs}/find-my-door-recommendation-matrix.csv`, `${csv}\n`)
mkdirSync('/opt/cursor/artifacts/recommendation-matrix', { recursive: true })
writeFileSync('/opt/cursor/artifacts/recommendation-matrix/find-my-door-recommendation-matrix.md', markdown)
writeFileSync('/opt/cursor/artifacts/recommendation-matrix/find-my-door-recommendation-matrix.csv', `${csv}\n`)
console.log(`Find My Door diversity: ${checked} catalog configurations, ${fallbacks.length} finish-only repeats, ${new Set(lotsCodes).size} door codes for lots of glass.`)
