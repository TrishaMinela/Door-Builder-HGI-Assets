import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { AESTHETIC_STYLES, FINISH_WEIGHTS, HARDWARE_WEIGHTS, LINE_WEIGHTS, SIDELITE_FOR_DOOR, glassFit, styleWeight } from '../src/features/find-my-door/aestheticWeights.ts'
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

function hardwareFamily(name: string) {
  return /nickel|brass/i.test(name) ? 'light' : 'dark'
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
        assert.equal(unique.size, doors.length, `${mood} ${light} repeated a door style`)
        assert.ok(styleWeight(mood, codeOf(doors[0])) > 0, `${mood} best ${codeOf(doors[0])} is outside the aesthetic`)
        const bestFit = glassFit(light, codeOf(doors[0]))
        assert.ok(doors.every((door) => styleWeight(mood, codeOf(door)) === 0 || glassFit(light, codeOf(door)) <= bestFit), `${mood} ${light} glass rank`)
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
        const expectedSlab = SIDELITE_FOR_DOOR[codeOf(door)]
        if (entrance.structure.sidelites !== 'none') assert.equal(door.configuration.sideliteSlab, expectedSlab, `${codeOf(door)} slab`)
        const family = finishFamily(door.finish.id)
        const handle = hardwareFamily(door.hardwareName)
        if (family === 'light') assert.equal(handle, 'light', `${door.finish.id} ${door.hardwareName}`)
        if (family === 'dark' || family === 'stain') assert.equal(handle, 'dark', `${door.finish.id} ${door.hardwareName}`)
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

const lotsBests = moods.map((mood) => codeOf(recommendEntrances({
  mood, light: 'lots', house: reference, structure: { doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular' },
})[0]))
assert.ok(new Set(lotsBests).size >= 3, `lots aesthetics collapsed to ${lotsBests.join(', ')}`)
const someBests = moods.map((mood) => codeOf(recommendEntrances({
  mood, light: 'some', house: reference, structure: { doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular' },
})[0]))
assert.notEqual(lotsBests.join(), someBests.join(), 'glass preference did not change the best doors')

const single: KnownStructure = { doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular' }
function finishFor(house: HouseReading, mood: StyleMood = 'timeless') {
  return recommendEntrances({ mood, light: 'lots', house, structure: single })[0].finish.id
}
const whiteHouse: HouseReading = { architecture: 'Colonial', siding: 'white clapboard', trim: 'white', opening: 'single' }
const darkHouse: HouseReading = { architecture: 'Modern', siding: 'dark charcoal', trim: 'black', opening: 'single' }
const brickHouse: HouseReading = { architecture: 'Victorian', siding: 'red brick', trim: 'white', opening: 'single' }
const woodHouse: HouseReading = { architecture: 'Craftsman', siding: 'natural wood', trim: 'stone', opening: 'single' }
assert.notEqual(finishFor(whiteHouse), finishFor(darkHouse))
assert.equal(finishFamily(finishFor(whiteHouse)), 'dark')
assert.equal(finishFamily(finishFor(darkHouse)), 'light')
assert.equal(finishFamily(finishFor(brickHouse)), 'light')
assert.equal(finishFamily(finishFor(woodHouse, 'warm')), 'stain')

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
console.log(`Find My Door diversity: ${checked} catalog configurations, ${fallbacks.length} finish-only repeats, ${new Set(lotsBests).size} different best doors for lots of glass.`)
