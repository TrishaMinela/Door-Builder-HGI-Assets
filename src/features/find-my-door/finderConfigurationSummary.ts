import { doorLineChoices } from '../../data/productCatalog'
import { doorStyleDisplayName, glassDisplayName, sideliteConfigurationDisplayName } from '../../data/productDisplayNames'
import type { ResolvedRecommendation } from './resolveRecommendation'

export type FinderSummaryRow = { label: string; value: string }

function present(value: string | null | undefined) {
  const text = value?.trim()
  if (!text || text === 'None' || text === 'Not selected' || text === 'Not applicable' || text === 'No glass') return null
  return text
}

/** Customer-facing rows for the selected recommendation. Empty fields are omitted. */
export function finderConfigurationRows(item: ResolvedRecommendation): FinderSummaryRow[] {
  const config = item.configuration
  const line = doorLineChoices.find((choice) => choice.id === item.draft.doorLineId)
  const rows: FinderSummaryRow[] = []
  const add = (label: string, value: string | null | undefined) => {
    const text = present(value)
    if (text) rows.push({ label, value: text })
  }
  add('Door style', doorStyleDisplayName(config.style))
  add('Entrance configuration', item.openingLabel)
  add('Door line and material', line?.name ?? config.doorLine ?? config.product.doorType)
  add('Grain', config.grain)
  add(config.finish.finishType === 'stain' ? 'Stain' : 'Paint', config.finish.name)
  add('Glass', config.glass ? glassDisplayName(config.glass.name) : null)
  add('Grid pattern', config.grid?.gridPattern)
  if (config.sidelites !== 'none') {
    add('Sidelites', sideliteConfigurationDisplayName(config.sidelites, config.doorSwing.id, config.doorConfigurationType ?? 'single', config.sideliteSlab ?? config.sideliteStyle))
  }
  add('Hardware model', `${config.hardware.manufacturer} ${config.hardware.style}`.trim())
  add('Hardware finish', config.hardware.finish)
  const jambType = config.jambType === 'clad' ? 'Clad' : 'Timber'
  const jambFinish = config.jambFinishColor?.trim()
  add('Jamb configuration', [jambType, jambFinish].filter(Boolean).join(' · '))
  return rows
}
