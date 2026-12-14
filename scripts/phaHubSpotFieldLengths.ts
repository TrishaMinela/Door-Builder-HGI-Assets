import { readFileSync } from 'node:fs'
import { clicOrderingCodes, clicSideliteOption } from '../src/data/clicGlass'
import { cr14slGlassOptions } from '../src/data/cr14slGlass'
import { doorConfigurationRules, doubleDoorLockPrepOptions } from '../src/data/doorConfigurationRules'
import { doorSwingDisplayName } from '../src/data/doorHanding'
import { f48slGlassOptions } from '../src/data/f48slGlass'
import { cladColors, paintColors, stainColors } from '../src/data/finishes'
import { fslGlassOptions } from '../src/data/fslGlass'
import { glassOptions } from '../src/data/glassOptions'
import { hardwareDisplayName, hardwareOptions } from '../src/data/hardware'
import { finishes } from '../src/data/options'
import { catalogDoorStyles, doorLineChoices, doorTypeOptions, productCatalog, resolvedDoorStyleLabel } from '../src/data/productCatalog'
import { sideliteStyleDisplayName } from '../src/data/productDisplayNames'
import { sideliteProductOptions } from '../src/data/sideliteConfigurations'
import { s2slGlassOptions } from '../src/data/s2slGlass'
import { sslGlassOptions } from '../src/data/sslGlass'
import {
  buildPhaHubSpotPayload, DOOR_CONFIGURATION_LINES, DOOR_FINISH_LINES, DOOR_HARDWARE_LINES, HUBSPOT_FIELD_MAX_CHARS,
  hubSpotLength, type StandardLeadFields,
} from '../server/phaHubSpotPayload'
import type { DoorSwing } from '../src/types'

/**
 * Worst-case length of PHA's three combined HubSpot fields, built from the
 * real Door Builder catalog. Each line takes the longest value that line can
 * hold, ignoring compatibility rules, so the true maximum can only be shorter.
 */

const NOT_APPLICABLE = 'Not applicable'
const SEP = ' — '

function longest(values: Iterable<string | undefined | null>) {
  let best = ''
  for (const value of values) if (value && hubSpotLength(value) > hubSpotLength(best)) best = value
  return best
}

function unionValues(typeName: string): string[] {
  const source = readFileSync(new URL('../src/types.ts', import.meta.url), 'utf8')
  const match = new RegExp(`export type ${typeName} = ([^\\n]+)`).exec(source)
  if (!match) throw new Error(`Missing type ${typeName}`)
  return [...match[1].matchAll(/'([^']+)'/g)].map((item) => item[1])
}

const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

const gridDetails = (locations: string[]) => [
  longest(locations.filter((location) => location !== 'No Grids')),
  longest(unionValues('GridStyle')),
  longest(unionValues('GridPattern')),
  longest(unionValues('GridColor')),
  longest(unionValues('GridWidth')),
].join(' / ')

function readableStyle(style: typeof catalogDoorStyles[number]) {
  const code = style.code.trim()
  const name = resolvedDoorStyleLabel(style).trim()
  return !name || name.toLowerCase().startsWith(code.toLowerCase()) ? name || code : `${code} - ${name}`
}

const swings: DoorSwing[] = (['LHI', 'LHO', 'RHI', 'RHO'] as const).map((id) => ({ id, name: { LHI: 'Left Hand Inswing', LHO: 'Left Hand Outswing', RHI: 'Right Hand Inswing', RHO: 'Right Hand Outswing' }[id], image: '' }))

// The Door Builder adds grid details only to its "clear glass with grids"
// options (main door: f-clear-grids, f48-clear-grids, s-clear-grids; sidelite:
// clear-grids) and CLiC ordering codes only to CLiC options, so a value has
// one or the other, never both (see readableMainGlass / readableSideliteGlass
// in src/utils/submission.ts and the grid flow in src/App.tsx).
const MAIN_GRID_GLASS_IDS = new Set(['f-clear-grids', 'f48-clear-grids', 's-clear-grids'])
const GRID_LOCATIONS = ['External', 'Internal', 'SDL']

function mainGlassValues() {
  return glassOptions.map((glass) => {
    if (MAIN_GRID_GLASS_IDS.has(glass.id)) return [glass.name, gridDetails(GRID_LOCATIONS)].join(SEP)
    const codes = clicOrderingCodes(glass.id)
    return codes ? [glass.name, codes.join(' / ')].join(SEP) : glass.name
  })
}

function sideliteGlassValues() {
  const options = [...fslGlassOptions, ...f48slGlassOptions, ...sslGlassOptions, ...s2slGlassOptions, ...cr14slGlassOptions, clicSideliteOption]
  return [...options.map((glass) => {
    if (glass.id === 'clear-grids') return [glass.name, gridDetails(GRID_LOCATIONS)].join(SEP)
    if (glass.name === 'CLiC – No grids') return [glass.name, clicOrderingCodes('clic-nogrid')!.join(' / ')].join(SEP)
    return glass.name
  }), NOT_APPLICABLE]
}
const colorNames = [...paintColors, ...stainColors, ...cladColors].map((color) => color.name).concat(finishes.map((finish) => finish.name))
const sideliteStyleIds = ['fsl', 'f48sl', 'ssl', 's2sl', 'cr14sl']

export const worstCaseLead: StandardLeadFields = {
  submitted_at: '2026-12-15T23:59:59.999Z',
  first_name: '', last_name: '', email: '', phone: '', postal_code: '', notes: '',
  door_configuration: longest(Object.values(doorConfigurationRules).map((rule) => rule.label)),
  door_line: longest([...doorLineChoices.map((line) => line.name), ...doorTypeOptions.map((line) => line.name), ...productCatalog.map((line) => line.name)]),
  door_style: longest(catalogDoorStyles.map(readableStyle).concat(['S1NGSS - SIX PANEL NO GLASS'])),
  sidelite_placement: longest(['Sidelites on Both Sides', 'Sidelite on Left', 'Sidelite on Right', 'No Sidelites', ...sideliteProductOptions.map((option) => option.label)]),
  sidelite_slab: longest([...sideliteStyleIds.map((id) => id.toUpperCase()), ...sideliteStyleIds.map((id) => sideliteStyleDisplayName(id)), NOT_APPLICABLE]),
  sidelite_glass: longest(sideliteGlassValues()),
  main_door_glass: longest(mainGlassValues()),
  door_finish_type: longest(['paint', 'stain', 'clad'].map(titleCase)),
  door_finish_color: longest(colorNames),
  jamb_type: longest(['timber', 'clad'].map(titleCase).concat(NOT_APPLICABLE)),
  jamb_finish_type: longest(['paint', 'stain', 'clad'].map(titleCase).concat(NOT_APPLICABLE)),
  jamb_finish_color: longest(colorNames.concat(NOT_APPLICABLE)),
  hardware: longest(hardwareOptions.map(hardwareDisplayName)),
  lock_setup: longest(doubleDoorLockPrepOptions.map((option) => option.name).concat(NOT_APPLICABLE)),
  door_swing: longest(swings.flatMap((swing) => [doorSwingDisplayName('single', swing), doorSwingDisplayName('french', swing), doorSwingDisplayName('savannah', swing)])),
  hinge_option: longest(['Hinge Off Outer Jamb', NOT_APPLICABLE]),
}

export type LengthRow = { field: string; maxChars: number; scenario: string }

export function phaFieldLengthReport(): LengthRow[] {
  const payload = buildPhaHubSpotPayload(worstCaseLead, 'americansidingandwindow')
  const scenario = (lines: typeof DOOR_CONFIGURATION_LINES) => lines.map(([label, field]) => `${label} = "${worstCaseLead[field]}" (${hubSpotLength(worstCaseLead[field])})`).join('; ')
  return [
    { field: 'door_configuration', maxChars: hubSpotLength(payload.door_configuration), scenario: scenario(DOOR_CONFIGURATION_LINES) },
    { field: 'door_finish', maxChars: hubSpotLength(payload.door_finish), scenario: scenario(DOOR_FINISH_LINES) },
    { field: 'door_hardware', maxChars: hubSpotLength(payload.door_hardware), scenario: scenario(DOOR_HARDWARE_LINES) },
    { field: 'submitted_at', maxChars: hubSpotLength(payload.submitted_at), scenario: 'ISO-8601 timestamp from the browser, e.g. 2026-12-15T23:59:59.999Z' },
    { field: 'source_brand', maxChars: hubSpotLength(payload.source_brand), scenario: 'Longest approved value: americansidingandwindow' },
    { field: 'postal_code', maxChars: 10, scenario: 'Form requires a US ZIP (12345 or 12345-6789)' },
    { field: 'phone', maxChars: 20, scenario: 'Form allows 7-20 characters of digits, spaces, ( ) . - and a leading +' },
    { field: 'first_name', maxChars: Number.POSITIVE_INFINITY, scenario: 'Customer free text, no length limit today (first word of Full Name)' },
    { field: 'last_name', maxChars: Number.POSITIVE_INFINITY, scenario: 'Customer free text, no length limit today (rest of Full Name)' },
    { field: 'email', maxChars: Number.POSITIVE_INFINITY, scenario: 'Format-checked only, no length limit today (real addresses max out at 254)' },
    { field: 'notes', maxChars: Number.POSITIVE_INFINITY, scenario: 'Customer free text, no length limit today' },
  ]
}

if (process.argv[1]?.endsWith('phaHubSpotFieldLengths.ts')) {
  for (const row of phaFieldLengthReport()) console.log(`${row.field.padEnd(20)} ${String(row.maxChars).padStart(8)} / ${HUBSPOT_FIELD_MAX_CHARS}  ${row.scenario}`)
  console.log('\nWorst-case payload:\n' + JSON.stringify(buildPhaHubSpotPayload(worstCaseLead, 'americansidingandwindow'), null, 2))
}
