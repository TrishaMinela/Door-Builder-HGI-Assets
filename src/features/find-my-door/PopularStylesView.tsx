import { ArrowLeft } from 'lucide-react'
import { POPULAR_STYLES } from '../../data/popularStyles'
import type { DoorBuilderDraftConfiguration } from '../../utils/doorBuilderDraft'
import { CONFIRM_CHOICES, type ConfirmChoice, type EntranceAnalysis } from './entranceStructure'
import { popularFit } from './popularFit'

type Props = {
  selectedId: string
  analysis: EntranceAnalysis | null
  confirmation: EntranceAnalysis | null
  reading: boolean
  customerHouse: boolean
  onSelect: (id: string) => void
  onConfirm: (choice: ConfirmChoice) => void
  onBack: () => void
  onVisualize: (draft: DoorBuilderDraftConfiguration) => void
  onOpenBuilder: (draft: DoorBuilderDraftConfiguration) => void
}

export function PopularStylesView({ selectedId, analysis, confirmation, reading, customerHouse, onSelect, onConfirm, onBack, onVisualize, onOpenBuilder }: Props) {
  const selected = POPULAR_STYLES.find((style) => style.id === selectedId) ?? null
  const fit = selected ? popularFit(reading ? null : analysis, confirmation, selected.configuration) : null
  const visualize = fit?.status === 'match'
  return <section className="find-popular" aria-labelledby="find-popular-title">
    <h1 id="find-popular-title">Start with a popular style.</h1>
    <p className="find-door-lead">{customerHouse ? 'These are real Home Guard doors. Pick one, then see it on the customer’s house photo. Any part of it can be changed in the Door Builder.' : 'These are real Home Guard doors. Pick one, then see it on the house photo you already added. You can change any part of it in the Door Builder.'}</p>
    <div className="find-popular-grid" role="list">
      {POPULAR_STYLES.map((style) => {
        const pressed = style.id === selectedId
        return <button type="button" key={style.id} className={pressed ? 'selected' : undefined} aria-pressed={pressed} data-popular-style={style.id} onClick={() => onSelect(style.id)}>
          <span className="find-popular-visual"><img src={style.thumbnail} alt="" /></span>
          <span className="find-popular-copy"><strong>{style.name}</strong><span>{style.detail}</span></span>
        </button>
      })}
    </div>
    {reading && <p className="find-door-note" role="status">Reading the entrance.</p>}
    {fit?.status === 'unsupported' && <p className="find-door-note find-door-note-error" role="alert">{fit.summary}</p>}
    {fit?.status === 'failed' && <p className="find-door-note find-door-note-error" role="alert">{fit.summary}</p>}
    {fit?.status === 'mismatch' && <div className="find-popular-block" role="alert">
      <p>{fit.summary}</p>
      <button type="button" className="find-door-quiet" onClick={() => onOpenBuilder(selected!.configuration)}>Open in the Door Builder</button>
    </div>}
    {fit?.status === 'confirm' && <div className="find-door-choices find-door-confirm" role="group" aria-label="Confirm the entrance">
      <h2>What is in the photo?</h2>
      <p className="find-door-lead">{fit.summary}</p>
      {CONFIRM_CHOICES.map((choice) => <button type="button" key={choice.id} className="find-door-choice" onClick={() => onConfirm(choice.id)}><strong>{choice.name}</strong><span>{choice.description}</span></button>)}
    </div>}
    <div className="find-popular-bar builder-actions">
      <button type="button" className="back" onClick={onBack}><ArrowLeft size={16} /> Back</button>
      <button type="button" className="next" disabled={!visualize} onClick={() => { if (selected && visualize) onVisualize(selected.configuration) }}>Visualize on my house</button>
    </div>
  </section>
}
