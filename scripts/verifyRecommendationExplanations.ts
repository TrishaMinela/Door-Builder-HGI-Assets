import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { recommendEntrances } from '../src/features/find-my-door/recommendEntrance.ts'
import { explainDoor, explanationWords } from '../src/features/find-my-door/recommendationExplanation.ts'
import type { HouseReading, LightPreference, StyleMood } from '../src/features/find-my-door/types.ts'
import type { KnownStructure } from '../src/features/find-my-door/entranceStructure.ts'

const single: KnownStructure = { doorStructure: 'single', sidelites: 'none', transom: false, shape: 'rectangular' }

function overlap(a: string, b: string) {
  const left = new Set(explanationWords(a))
  const right = new Set(explanationWords(b))
  const shared = [...left].filter((word) => right.has(word)).length
  return shared / Math.min(left.size, right.size)
}

function sentences(text: string) {
  return text.split(/(?<=\.)\s+/).filter(Boolean)
}

const houses: { name: string; mood: StyleMood; light: LightPreference; house: HouseReading }[] = [
  { name: 'White colonial with black shutters', mood: 'timeless', light: 'some', house: { architecture: 'Colonial', siding: 'white clapboard with black shutters', trim: 'white', opening: 'single' } },
  { name: 'Gray modern', mood: 'modern', light: 'lots', house: { architecture: 'Modern', siding: 'gray stucco', trim: 'charcoal', opening: 'single' } },
  { name: 'Craftsman with stone and wood', mood: 'warm', light: 'some', house: { architecture: 'Craftsman', siding: 'wood shingles and stone', trim: 'brown', opening: 'single' } },
  { name: 'Red brick traditional', mood: 'timeless', light: 'privacy', house: { architecture: 'Traditional', siding: 'red brick', trim: 'white', opening: 'single' } },
  { name: 'Farmhouse', mood: 'rustic', light: 'lots', house: { architecture: 'Farmhouse', siding: 'white board and batten', trim: 'black', opening: 'single' } },
]

const samples: string[] = []
for (const example of houses) {
  const doors = recommendEntrances({ mood: example.mood, light: example.light, house: example.house, structure: single, seed: example.name })
  assert.ok(doors.length >= 3, example.name)
  const reasons = doors.slice(0, 3).map((door) => door.reason)
  const again = recommendEntrances({ mood: example.mood, light: example.light, house: example.house, structure: single, seed: example.name }).slice(0, 3).map((door) => door.reason)
  assert.deepEqual(again, reasons, `${example.name} is deterministic`)
  assert.equal(new Set(reasons).size, 3, `${example.name} explanations differ`)
  for (const reason of reasons) {
    assert.equal(sentences(reason).length, 2, reason)
    assert.equal(/["″×]|\bSDL\b|\bSKU\b|\bLow-E\b|\blite\b|\bmuntins?\b|\bF\d+\b|\d+\s*[xX]\s*\d+/i.test(reason), false, reason)
    assert.equal(reason.includes('brings a'), false, reason)
  }
  for (let index = 0; index < reasons.length; index += 1) {
    for (let other = index + 1; other < reasons.length; other += 1) {
      const shared = overlap(reasons[index], reasons[other])
      assert.ok(shared < 0.55, `${example.name} overlap ${shared}: ${reasons[index]} || ${reasons[other]}`)
    }
  }
  samples.push(`## ${example.name}`, ...reasons.map((reason, index) => `${index + 1}. ${reason}`), '')
}

const sparse = explainDoor(
  recommendEntrances({ mood: 'bold', light: 'lots', house: { architecture: '', siding: '', trim: '', opening: 'unknown' }, structure: single, seed: 'sparse' })[0],
  { architecture: '', siding: '', trim: '', opening: 'unknown' },
  'bold',
  'lots',
)
assert.equal(/undefined|null|shutters|clapboard/i.test(sparse), false, sparse)
assert.equal(sentences(sparse).length, 2)

const table = [
  '| House | Door | Explanation |',
  '| --- | --- | --- |',
  ...houses.flatMap((example) => {
    const reasons = recommendEntrances({ mood: example.mood, light: example.light, house: example.house, structure: single, seed: example.name }).slice(0, 3).map((door) => door.reason)
    return reasons.map((reason, index) => `| ${example.name} | ${index + 1} | ${reason.replace(/\|/g, '/')} |`)
  }),
]
await mkdir('/opt/cursor/artifacts/finder-explanations', { recursive: true })
await writeFile('/opt/cursor/artifacts/finder-explanations/samples.md', `${table.join('\n')}\n\n${samples.join('\n')}`)
console.log(samples.join('\n'))
console.log('PASS recommendation explanations.')
