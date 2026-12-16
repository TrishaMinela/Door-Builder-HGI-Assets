import { DEFAULT_FRENCH_LOCK_PREP, doorConfigurationHingeOptionLabel, doorConfigurationLabel, doubleDoorLockPrepOption } from '../data/doorConfigurationRules'
import { doorSwingDisplayName } from '../data/doorHanding'
import { hardwareDisplayName } from '../data/hardware'
import { sidelitePlacement, sideliteProductLabel } from '../data/sideliteConfigurations'
import { isHiddenDecorativeGlass } from '../data/customerGlassAvailability'
import { resolvedDoorStyleCode, resolvedDoorStyleLabel } from '../data/productCatalog'
import { assertCustomerFinish } from './customerFinish'
import { leadTrackingFields } from './leadTracking'
import { dealerUsesSourceBrand, storedSourceBrand } from './sourceBrand'
import { clicAvailable, clicOrderingCodes, isClicGlass, isLegacyClicGlass } from '../data/clicGlass'
import type { ContactForm, DoorConfiguration, GridConfiguration, SideliteGlassConfiguration } from '../types'

export type DoorBuilderSubmissionPayload = {
  submitted_at: string
  first_name: string
  last_name: string
  full_name: string
  email: string
  phone: string
  postal_code: string
  notes: string
  door_configuration: string
  door_line: string
  door_style: string
  sidelite_placement: string
  sidelite_slab: string
  sidelite_glass: string
  main_door_glass: string
  door_finish_type: string
  door_finish_color: string
  jamb_type: string
  jamb_finish_type: string
  jamb_finish_color: string
  hardware: string
  lock_setup: string
  door_swing: string
  hinge_option: string
  working_with_dealer: '' | 'yes' | 'no'
  working_dealer_name: string
}

export type DoorConfigurationSnapshot = {
  schemaVersion: 1
  configuration: DoorConfiguration
}

export type DoorBuilderSubmissionRequest = DoorBuilderSubmissionPayload & {
  submissionId: string
  doorConfiguration: DoorConfigurationSnapshot
  dealerSlug?: string | null
  /** Prairie Home Alliance only: the approved website source for this visit. Never sent for other dealers. */
  sourceBrand?: string
  /** Euro-Tech only: real utm_content / utm_term from this visit, when the URL had them. */
  utm_content?: string
  utm_term?: string
  /** Quote form only. True when the contact checkbox is checked, false when it is left unchecked. */
  contactConsent?: boolean
}

type SubmissionSource = {
  contact: ContactForm
  configuration: DoorConfiguration
  submittedAt?: string
  linkedDealerName?: string | null
}

const NOT_APPLICABLE = 'Not applicable'

function titleCase(value?: string | null) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : NOT_APPLICABLE
}

function splitName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  return { firstName: parts[0] ?? '', lastName: parts.slice(1).join(' ') }
}

export function workingWithDealerAnswer(value?: string | null): '' | 'yes' | 'no' {
  const answer = value?.trim().toLowerCase()
  return answer === 'yes' || answer === 'no' ? answer : ''
}

export function homeownerDealerName(answer: '' | 'yes' | 'no', value?: string | null) {
  if (answer !== 'yes') return ''
  return (value ?? '').replace(/\s+/g, ' ').trim()
}

/** One line for the lead notes body. Empty when the question was left unanswered. */
export function workingWithDealerNote(answer: '' | 'yes' | 'no', dealerName: string) {
  if (answer === 'yes' && dealerName) return `Working with a dealer: Yes — Dealer: ${dealerName}`
  if (answer === 'yes') return 'Working with a dealer: Yes'
  if (answer === 'no') return 'Working with a dealer: No'
  return ''
}

export function notesWithDealerAnswer(notes: string, answer: '' | 'yes' | 'no', dealerName: string) {
  const line = workingWithDealerNote(answer, dealerName)
  if (!line || notes.includes(line)) return notes
  return notes ? `${notes}\n${line}` : line
}

export function dealerAnswer(contact: Pick<ContactForm, 'workingWithDealer' | 'dealerName'>, linkedDealerName?: string | null) {
  const linked = linkedDealerName?.replace(/\s+/g, ' ').trim()
  if (linked) return { workingWithDealer: 'yes' as const, workingDealerName: linked }
  const workingWithDealer = workingWithDealerAnswer(contact.workingWithDealer)
  return { workingWithDealer, workingDealerName: homeownerDealerName(workingWithDealer, contact.dealerName) }
}

function readableDoorStyle(configuration: DoorConfiguration) {
  const code = resolvedDoorStyleCode(configuration.style, configuration.product).trim()
  const name = resolvedDoorStyleLabel(configuration.style, configuration.product).trim()
  if (!name || name.toLowerCase().startsWith(code.toLowerCase())) return name || code
  return `${code} - ${name}`
}

function gridDetails(grid?: GridConfiguration | null) {
  if (!grid || grid.gridLocation === 'No Grids') return ''
  return [grid.gridLocation, grid.gridStyle, grid.gridPattern, grid.gridColor, grid.gridWidth].filter(Boolean).join(' / ')
}

function readableMainGlass(configuration: DoorConfiguration) {
  const glass = configuration.mainDoorGlass ?? configuration.glass
  if (!glass) return NOT_APPLICABLE
  const details = gridDetails(configuration.grid)
  const codes = clicOrderingCodes(glass.id)
  return [glass.name, details, codes?.join(' / ')].filter(Boolean).join(' — ')
}

function readableSideliteGlass(glass?: SideliteGlassConfiguration | null) {
  if (!glass) return NOT_APPLICABLE
  const details = [glass.gridLocation, glass.gridStyle, glass.gridPattern, glass.gridColor, glass.gridWidth].filter(Boolean).join(' / ')
  const codes = glass.glass === 'CLiC – No grids' ? clicOrderingCodes('clic-nogrid') : undefined
  return [glass.glass, details, codes?.join(' / ')].filter(Boolean).join(' — ')
}

function readableSidelitePlacement(configuration: DoorConfiguration) {
  const placement = sidelitePlacement(configuration.sidelitePlacement ?? configuration.sidelites, configuration.doorSwing.id, configuration.doorConfigurationType)
  if ((configuration.doorConfigurationType ?? 'single') === 'single' && (placement === 'left' || placement === 'right')) return sideliteProductLabel(configuration.sidelitePlacement ?? configuration.sidelites, configuration.doorSwing.id, 'single')
  if (placement === 'both') return 'Sidelites on Both Sides'
  if (placement === 'left') return 'Sidelite on Left'
  if (placement === 'right') return 'Sidelite on Right'
  return 'No Sidelites'
}

export function buildDoorBuilderSubmissionPayload({ contact, configuration, submittedAt, linkedDealerName }: SubmissionSource): DoorBuilderSubmissionPayload {
  assertCustomerFinish(configuration.finish)
  const context = { configurationType: configuration.doorConfigurationType ?? 'single', lineId: configuration.product.matchingVariants[0]?.lineId, grain: configuration.grain, openingCodes: configuration.product.styleCodes }
  const main = configuration.mainDoorGlass ?? configuration.glass
  if ((main && isClicGlass(main) && !clicAvailable(context)) || isLegacyClicGlass({ name: configuration.sideliteGlass?.glass }) || (configuration.sideliteGlass?.glass === 'CLiC – No grids' && (!configuration.sideliteSlab || !clicAvailable(context, configuration.sideliteSlab)))) {
    throw new Error('Please choose a verified CLiC option for this configuration before submitting.')
  }
  if ([configuration.glass, configuration.mainDoorGlass].some(glass => glass && isHiddenDecorativeGlass(glass)) || isHiddenDecorativeGlass({ name: configuration.sideliteGlass?.glass })) {
    throw new Error('Please choose an available glass option before submitting.')
  }
  const { firstName, lastName } = splitName(contact.fullName)
  const { workingWithDealer, workingDealerName } = dealerAnswer(contact, linkedDealerName)
  const configurationType = configuration.doorConfigurationType ?? 'single'
  const hasSidelites = (configuration.sidelitePlacement ?? configuration.sidelites) !== 'none'
  const lockSetup = configurationType === 'single'
    ? NOT_APPLICABLE
    : doubleDoorLockPrepOption(configurationType === 'savannah' ? DEFAULT_FRENCH_LOCK_PREP : configuration.doubleDoorLockPrep || (configurationType === 'french' ? DEFAULT_FRENCH_LOCK_PREP : null))?.name ?? NOT_APPLICABLE

  return {
    submitted_at: submittedAt ?? new Date().toISOString(),
    first_name: firstName,
    last_name: lastName,
    full_name: contact.fullName.trim(),
    email: contact.email.trim(),
    phone: contact.phone.trim(),
    postal_code: contact.zip.trim(),
    notes: notesWithDealerAnswer(contact.notes.trim(), workingWithDealer, workingDealerName),
    door_configuration: doorConfigurationLabel(configurationType),
    door_line: configuration.doorLine?.trim() || configuration.product.doorType || NOT_APPLICABLE,
    door_style: readableDoorStyle(configuration),
    sidelite_placement: readableSidelitePlacement(configuration),
    sidelite_slab: hasSidelites ? configuration.sideliteStyle?.trim() || NOT_APPLICABLE : NOT_APPLICABLE,
    sidelite_glass: hasSidelites ? readableSideliteGlass(configuration.sideliteGlass) : NOT_APPLICABLE,
    main_door_glass: readableMainGlass(configuration),
    door_finish_type: titleCase(configuration.doorFinishType ?? configuration.finish.finishType),
    door_finish_color: configuration.doorFinishColor?.trim() || configuration.finish.name,
    jamb_type: titleCase(configuration.jambType),
    jamb_finish_type: titleCase(configuration.jambFinishType),
    jamb_finish_color: configuration.jambFinishColor?.trim() || NOT_APPLICABLE,
    hardware: hardwareDisplayName(configuration.hardware),
    lock_setup: lockSetup,
    door_swing: doorSwingDisplayName(configurationType, configuration.doorSwing),
    hinge_option: doorConfigurationHingeOptionLabel(configurationType) ?? NOT_APPLICABLE,
    working_with_dealer: workingWithDealer,
    working_dealer_name: workingDealerName,
  }
}

export type SubmissionResult = { message: string }

/** Adds the remembered website source for Prairie Home Alliance. Every other dealer's request is unchanged. */
export function withSourceBrand(payload: DoorBuilderSubmissionRequest, sourceBrand: string = storedSourceBrand(payload.dealerSlug)): DoorBuilderSubmissionRequest {
  if (!dealerUsesSourceBrand(payload.dealerSlug) || !sourceBrand) return payload
  return { ...payload, sourceBrand }
}

export async function submitQuote(payload: DoorBuilderSubmissionRequest): Promise<SubmissionResult> {
  const response = await fetch('/api/submit-door-builder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...withSourceBrand(payload), ...leadTrackingFields(payload.dealerSlug) }),
  })
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: string } | null
    throw new Error(result?.error || "We couldn't submit your information. Please try again.")
  }
  return { message: 'Your information and door configuration were submitted successfully.' }
}
