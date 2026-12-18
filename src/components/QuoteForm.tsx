import { Fragment } from 'react'
import type { ContactForm } from '../types'
import { customerNotesLength, PSW_EMAIL_MAX_CHARS, PSW_NAME_MAX_CHARS } from '../utils/customerNotes'

type TextField = 'fullName' | 'email' | 'phone' | 'zip'

type Props = {
  values: ContactForm
  errors: Partial<Record<keyof ContactForm, string>>
  onChange: (key: keyof ContactForm, value: string) => void
  linkedDealerName?: string | null
  /** PSW only: visible counter and limit for the notes field. Unlimited when not set. */
  notesMaxChars?: number | null
  /** PSW only: visible limits for Full name and Email. Unlimited when not set. */
  contactLimits?: boolean
  /** Shown in the empty ZIP field. Never written into the field value. */
  zipPlaceholder?: string
}

const fields: { key: TextField; label: string; type?: string; placeholder: string; autoComplete: string; wide?: boolean }[] = [
  { key: 'fullName', label: 'Full name', placeholder: 'Jane Smith', autoComplete: 'name', wide: true },
  { key: 'email', label: 'Email', type: 'email', placeholder: 'jane@example.com', autoComplete: 'email' },
  { key: 'phone', label: 'Phone', type: 'tel', placeholder: '(555) 123-4567', autoComplete: 'tel' },
  { key: 'zip', label: 'ZIP code', placeholder: 'ZIP code', autoComplete: 'postal-code', wide: true },
]
const notesField = { key: 'notes' as const, label: 'Notes', placeholder: 'Add any details you would like us to know.', autoComplete: 'off' }

export function QuoteForm({ values, errors, onChange, linkedDealerName, notesMaxChars = null, contactLimits = false, zipPlaceholder = 'ZIP code' }: Props) {
  const notesLength = notesMaxChars ? customerNotesLength(values.notes) : 0
  const notesOver = notesMaxChars !== null && notesLength > notesMaxChars
  const limitFor = (key: TextField) => !contactLimits ? null : key === 'fullName' ? PSW_NAME_MAX_CHARS : key === 'email' ? PSW_EMAIL_MAX_CHARS : null
  const lengthOf = (key: TextField) => [...values[key].trim()].length
  const overLimit = (key: TextField) => { const limit = limitFor(key); return limit !== null && lengthOf(key) > limit }
  const askDealerQuestion = !linkedDealerName
  const answer = values.workingWithDealer === 'yes' || values.workingWithDealer === 'no' ? values.workingWithDealer : ''
  const chooseDealer = (next: 'yes' | 'no') => {
    onChange('workingWithDealer', next)
    if (next !== 'yes') onChange('dealerName', '')
  }

  return (
    <div className="quote-fields">
      {fields.map((field) => <Fragment key={field.key}>
        <label className={field.wide ? 'field-wide' : ''}>
          <span>{field.label}</span>
          <input name={field.key} type={field.type ?? 'text'} autoComplete={field.autoComplete} value={values[field.key]} placeholder={field.key === 'zip' ? zipPlaceholder : field.placeholder} onChange={(e) => onChange(field.key, e.target.value)} aria-invalid={!!errors[field.key] || overLimit(field.key)} aria-describedby={[limitFor(field.key) !== null ? `quote-${field.key}-count` : '', errors[field.key] ? `quote-${field.key}-error` : ''].filter(Boolean).join(' ') || undefined} />
          {errors[field.key] && <small id={`quote-${field.key}-error`}>{errors[field.key]}</small>}
        </label>
      {limitFor(field.key) !== null && <span id={`quote-${field.key}-count`} className={`notes-counter${field.wide ? ' field-wide' : ''}${overLimit(field.key) ? ' notes-counter-over' : ''}`} aria-live="polite">{lengthOf(field.key)} / {limitFor(field.key)} characters{overLimit(field.key) ? ` · ${lengthOf(field.key) - limitFor(field.key)!} over the limit` : ''}</span>}
      </Fragment>)}
      {askDealerQuestion && <div className="field-wide dealer-question">
        <span id="working-with-dealer-label">Are you currently working with a dealer?</span>
        <div className="dealer-choice" role="radiogroup" aria-labelledby="working-with-dealer-label">
          {(['yes', 'no'] as const).map((option) => (
            <label key={option} className={answer === option ? 'active' : ''}>
              <input type="radio" name="workingWithDealer" value={option} checked={answer === option} onChange={() => chooseDealer(option)} />
              {option === 'yes' ? 'Yes' : 'No'}
            </label>
          ))}
        </div>
      </div>}
      {askDealerQuestion && answer === 'yes' && (
        <label className="field-wide" htmlFor="dealer-name">
          <span>Dealer name</span>
          <input id="dealer-name" name="dealerName" autoComplete="organization" value={values.dealerName ?? ''} placeholder="Name of dealer" onChange={(e) => onChange('dealerName', e.target.value)} />
        </label>
      )}
      <label className="field-wide">
        <span>{notesField.label}</span>
        <textarea name={notesField.key} autoComplete={notesField.autoComplete} value={values.notes} placeholder={notesField.placeholder} onChange={(e) => onChange(notesField.key, e.target.value)} aria-invalid={!!errors.notes || notesOver} aria-describedby={notesMaxChars ? 'quote-notes-count' : undefined} />
        {notesMaxChars !== null && <span id="quote-notes-count" className={`notes-counter${notesOver ? ' notes-counter-over' : ''}`} aria-live="polite">{notesLength} / {notesMaxChars} characters{notesOver ? ` · ${notesLength - notesMaxChars} over the limit` : ''}</span>}
        {errors.notes && <small>{errors.notes}</small>}
      </label>
    </div>
  )
}
