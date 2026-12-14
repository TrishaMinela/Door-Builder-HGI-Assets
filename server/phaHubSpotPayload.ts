import { validSourceBrand } from '../src/utils/sourceBrand.js'

/**
 * HubSpot payload for Prairie Home Alliance / Peoria Siding & Window (dealer slug `psw`).
 *
 * PHA's HubSpot webhook accepts at most 20 fields of at most 500 characters,
 * so this format sends exactly 11 string fields and folds the 16 door fields
 * of the standard Door Builder lead into three multiline `Label: value` fields.
 *
 * It is built from the same normalized lead the standard payload uses, so every
 * value matches what the master Zapier hook and Supabase receive. It never
 * changes that standard payload. Values the Door Builder already writes as
 * "Not applicable" or "No Sidelites" are kept as written, one line each, so no
 * selection is dropped and nothing is invented.
 */
export const PHA_HUBSPOT_PAYLOAD_FORMAT = 'hubspot_pha_v1' as const

/** Dealer slugs that may use the PHA HubSpot format, checked against the server-resolved dealer. */
export const PHA_HUBSPOT_DEALER_SLUGS: ReadonlySet<string> = new Set(['psw'])

export const HUBSPOT_FIELD_MAX_CHARS = 500

export const PHA_HUBSPOT_FIELDS = [
  'submitted_at',
  'first_name',
  'last_name',
  'email',
  'phone',
  'postal_code',
  'notes',
  'source_brand',
  'door_configuration',
  'door_finish',
  'door_hardware',
] as const

export type PhaHubSpotField = typeof PHA_HUBSPOT_FIELDS[number]
export type PhaHubSpotPayload = Record<PhaHubSpotField, string>

/** The standard lead fields this format reads. They are a subset of the standard Door Builder payload. */
export type StandardLeadFields = Record<
  | 'submitted_at' | 'first_name' | 'last_name' | 'email' | 'phone' | 'postal_code' | 'notes'
  | 'door_configuration' | 'door_line' | 'door_style' | 'sidelite_placement' | 'sidelite_slab' | 'sidelite_glass'
  | 'main_door_glass' | 'door_finish_type' | 'door_finish_color' | 'jamb_type' | 'jamb_finish_type' | 'jamb_finish_color'
  | 'hardware' | 'lock_setup' | 'door_swing' | 'hinge_option',
  string
>

type Line = readonly [label: string, field: keyof StandardLeadFields]

export const DOOR_CONFIGURATION_LINES: readonly Line[] = [
  ['Door Configuration', 'door_configuration'],
  ['Door Line', 'door_line'],
  ['Door Style', 'door_style'],
  ['Sidelite Placement', 'sidelite_placement'],
  ['Sidelite Slab', 'sidelite_slab'],
  ['Sidelite Glass', 'sidelite_glass'],
  ['Main Door Glass', 'main_door_glass'],
]

export const DOOR_FINISH_LINES: readonly Line[] = [
  ['Door Finish Type', 'door_finish_type'],
  ['Door Finish Color', 'door_finish_color'],
  ['Jamb Type', 'jamb_type'],
  ['Jamb Finish Type', 'jamb_finish_type'],
  ['Jamb Finish Color', 'jamb_finish_color'],
]

export const DOOR_HARDWARE_LINES: readonly Line[] = [
  ['Hardware', 'hardware'],
  ['Lock Setup', 'lock_setup'],
  ['Door Swing', 'door_swing'],
  ['Hinge Option', 'hinge_option'],
]

function oneLine(value: unknown) {
  return typeof value === 'string' ? value.replace(/\s*[\r\n]+\s*/g, ' ').trim() : ''
}

export function multilineField(lead: StandardLeadFields, lines: readonly Line[]) {
  return lines.map(([label, field]) => {
    const value = oneLine(lead[field])
    return value ? `${label}: ${value}` : `${label}:`
  }).join('\n')
}

const DEALER_ANSWER_LINE = /^Working with a dealer:/

/**
 * The customer's own comments. The Door Builder appends a generated
 * "Working with a dealer: ..." line to the standard notes; it is not a
 * customer comment, so it is left out here. Nothing else is removed.
 */
export function customerComments(notes: unknown) {
  if (typeof notes !== 'string') return ''
  return notes.split('\n').filter((line) => !DEALER_ANSWER_LINE.test(line.trim())).join('\n').trim()
}

export function buildPhaHubSpotPayload(lead: StandardLeadFields, sourceBrand: unknown): PhaHubSpotPayload {
  const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
  return {
    submitted_at: text(lead.submitted_at),
    first_name: text(lead.first_name),
    last_name: text(lead.last_name),
    email: text(lead.email),
    phone: text(lead.phone),
    postal_code: text(lead.postal_code),
    notes: customerComments(lead.notes),
    source_brand: validSourceBrand(sourceBrand),
    door_configuration: multilineField(lead, DOOR_CONFIGURATION_LINES),
    door_finish: multilineField(lead, DOOR_FINISH_LINES),
    door_hardware: multilineField(lead, DOOR_HARDWARE_LINES),
  }
}

/** Characters as HubSpot counts them (Unicode code points, so "—" is one character). */
export function hubSpotLength(value: string) {
  return [...value].length
}

export type FieldLengthViolation = { field: PhaHubSpotField; length: number }

/** Fields over the 500-character limit. Values are never shortened; the caller decides what to do. */
export function hubSpotFieldViolations(payload: PhaHubSpotPayload, limit = HUBSPOT_FIELD_MAX_CHARS): FieldLengthViolation[] {
  return PHA_HUBSPOT_FIELDS
    .map((field) => ({ field, length: hubSpotLength(payload[field]) }))
    .filter(({ length }) => length > limit)
}
