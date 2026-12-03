import { sidelitePlacement } from '../../data/sideliteConfigurations.js'
import type { DoorConfiguration } from '../../types.js'
import type { HouseReading, OpeningHint } from './types.js'

/** Same bar the AI Visualizer uses before it will trust an entrance reading. */
export const STRUCTURE_CONFIDENCE = 0.65

export type DoorCount = 'single' | 'double' | 'unknown'
export type SideliteLayout = 'none' | 'left' | 'right' | 'both' | 'unknown'
export type EntranceShape = 'rectangular' | 'arched' | 'unknown'

export type EntranceAnalysis = {
  photoUsable: boolean
  confidence: number
  doorStructure: DoorCount
  sidelites: SideliteLayout
  transom: boolean | null
  shape: EntranceShape
  architecture: string
  siding: string
  trim: string
  existingDoor: string
  summary: string
}

export type KnownStructure = {
  doorStructure: 'single' | 'double'
  sidelites: 'none' | 'left' | 'right' | 'both'
  transom: boolean
  shape: 'rectangular'
}

export type StructureDecision =
  | { status: 'ready'; structure: KnownStructure; house: HouseReading }
  | { status: 'confirm'; summary: string }
  | { status: 'unsupported'; summary: string }
  | { status: 'waiting' }
  | { status: 'failed'; summary: string }

export const CONFIRM_CHOICES = [
  { id: 'single', name: 'Single door', description: 'One door, with no sidelites.' },
  { id: 'double', name: 'Double doors', description: 'Two doors in the same opening.' },
  { id: 'left', name: 'Sidelite on the left', description: 'One door, with a sidelite on the left as you face the house.' },
  { id: 'right', name: 'Sidelite on the right', description: 'One door, with a sidelite on the right as you face the house.' },
  { id: 'both', name: 'Sidelites on both sides', description: 'One door, with a sidelite on each side.' },
] as const

export type ConfirmChoice = (typeof CONFIRM_CHOICES)[number]['id']

export function houseFromStructure(structure: KnownStructure, source: Pick<EntranceAnalysis, 'architecture' | 'siding' | 'trim'>): HouseReading {
  const opening: OpeningHint = structure.doorStructure === 'double' ? 'double' : structure.sidelites === 'none' ? 'single' : 'sidelites'
  return { architecture: source.architecture, siding: source.siding, trim: source.trim, opening }
}

export function decideStructure(analysis: EntranceAnalysis | null): StructureDecision {
  if (!analysis) return { status: 'waiting' }
  if (!analysis.photoUsable) return { status: 'failed', summary: 'We couldn’t find a front door in that photo. Try a daylight photo with the whole entry in the frame.' }
  if (analysis.shape === 'arched') return { status: 'unsupported', summary: 'That entrance looks arched. We don’t offer a round-top door for it. Try a clearer photo of a rectangular entry, or choose a different photo.' }
  const confident = analysis.confidence >= STRUCTURE_CONFIDENCE
    && analysis.doorStructure !== 'unknown'
    && analysis.sidelites !== 'unknown'
    && analysis.transom !== null
    && analysis.shape === 'rectangular'
  if (!confident || analysis.doorStructure === 'unknown' || analysis.sidelites === 'unknown' || analysis.transom === null) {
    return { status: 'confirm', summary: analysis.summary || 'We couldn’t clearly see the entrance. Confirm what is there, or use a clearer photo.' }
  }
  const structure: KnownStructure = { doorStructure: analysis.doorStructure, sidelites: analysis.sidelites, transom: analysis.transom, shape: 'rectangular' }
  return { status: 'ready', structure, house: houseFromStructure(structure, analysis) }
}

export function analysisFromConfirmation(choice: ConfirmChoice, prior: EntranceAnalysis | null): EntranceAnalysis {
  const doorStructure = choice === 'double' ? 'double' : 'single'
  const sidelites = choice === 'left' || choice === 'right' || choice === 'both' ? choice : 'none'
  return {
    photoUsable: true,
    confidence: 1,
    doorStructure,
    sidelites,
    transom: prior?.transom === true,
    shape: 'rectangular',
    architecture: prior?.architecture ?? '',
    siding: prior?.siding ?? '',
    trim: prior?.trim ?? '',
    existingDoor: prior?.existingDoor ?? '',
    summary: CONFIRM_CHOICES.find((item) => item.id === choice)?.name ?? 'Confirmed entrance',
  }
}

/** The resolved builder configuration has to match the entrance that is already there. */
export function configurationMatchesStructure(configuration: DoorConfiguration, structure: KnownStructure) {
  if (structure.shape !== 'rectangular') return false
  const door = configuration.doorConfigurationType === 'single' ? 'single' : 'double'
  if (door !== structure.doorStructure) return false
  const side = sidelitePlacement(configuration.sidelites, configuration.doorSwing?.id, configuration.doorConfigurationType)
  return side === structure.sidelites
}

export function toEntranceDetection(structure: KnownStructure, summary: string) {
  return {
    doorStructure: structure.doorStructure,
    sidelites: structure.sidelites,
    transom: structure.transom,
    widthClass: structure.doorStructure === 'double' || structure.sidelites !== 'none' ? 'wide' as const : 'standard' as const,
    approximateWidthRatio: null,
    structurallyWide: structure.doorStructure === 'double' || structure.sidelites !== 'none',
    confidence: 1,
    summary,
  }
}
