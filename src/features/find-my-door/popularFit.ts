import { sidelitePlacement } from '../../data/sideliteConfigurations'
import type { DoorConfigurationType, DoorSwing } from '../../types'
import type { DoorBuilderDraftConfiguration } from '../../utils/doorBuilderDraft'
import { decideStructure, toEntranceDetection, type EntranceAnalysis, type KnownStructure } from './entranceStructure'
import type { EntranceDetection } from '../home-visualizer/entranceFitStrategy'

export type PopularFit =
  | { status: 'waiting' }
  | { status: 'failed' | 'unsupported' | 'confirm'; summary: string }
  | { status: 'match'; structure: KnownStructure; detection: EntranceDetection }
  | { status: 'mismatch'; summary: string; structure: KnownStructure }

function openingWords(door: 'single' | 'double', sidelites: string) {
  const doorText = door === 'double' ? 'two doors' : 'one door'
  const sideText = sidelites === 'none' ? 'no sidelites' : sidelites === 'both' ? 'sidelites on both sides' : `a sidelite on the ${sidelites}`
  return `${doorText} with ${sideText}`
}

function selectedOpening(draft: DoorBuilderDraftConfiguration) {
  const type = (draft.selectedDoorConfigurationType || 'single') as DoorConfigurationType
  const door = type === 'single' ? 'single' as const : 'double' as const
  const swing = (draft.doorSwingId || 'LHI') as DoorSwing['id']
  const sidelites = sidelitePlacement(draft.sidelites || 'none', swing, type)
  return { door, sidelites }
}

/** Compare a popular preset with the reading already stored for this photo. Never changes the preset. */
export function popularFit(analysis: EntranceAnalysis | null, confirmation: EntranceAnalysis | null, draft: DoorBuilderDraftConfiguration): PopularFit {
  const decision = decideStructure(confirmation ?? analysis)
  if (decision.status === 'waiting') return { status: 'waiting' }
  if (decision.status === 'failed' || decision.status === 'unsupported' || decision.status === 'confirm') return decision
  const selected = selectedOpening(draft)
  const detection = analysisToEntranceDetection(confirmation ?? analysis)
  if (!detection) return { status: 'waiting' }
  if (selected.door === decision.structure.doorStructure && selected.sidelites === decision.structure.sidelites) {
    return { status: 'match', structure: decision.structure, detection }
  }
  return {
    status: 'mismatch',
    structure: decision.structure,
    summary: `This style is ${openingWords(selected.door, selected.sidelites)}. The photo shows ${openingWords(decision.structure.doorStructure, decision.structure.sidelites)}. This design stays as it is.`,
  }
}

/** A confident rectangular reading the Builder visualizer can reuse. An arch or a low-confidence reading returns null. */
export function analysisToEntranceDetection(analysis: EntranceAnalysis | null): EntranceDetection | null {
  const decision = decideStructure(analysis)
  if (decision.status !== 'ready') return null
  return toEntranceDetection(decision.structure, analysis?.summary || decision.house.architecture)
}
