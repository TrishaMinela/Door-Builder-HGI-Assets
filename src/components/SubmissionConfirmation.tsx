import { ArrowRight, Check, Eye, RotateCcw } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import './SubmissionConfirmation.css'

type Props = {
  fullName: string
  email: string
  /** True when the customer asked for the PDF download; the browser has already saved it. */
  pdfDownloaded: boolean
  recipientName?: string
  onTryVisualizer: () => void
  onStartNewBuild: () => void
}

/** The dedicated screen shown after a successful submission. It replaces the builder; no submission side effects. */
export function SubmissionConfirmation({ fullName, email, pdfDownloaded, recipientName = 'Home Guard Industries', onTryVisualizer, onStartNewBuild }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    // The form may have been scrolled to its submit button. Start the new
    // confirmation at its heading instead of retaining that stale scroll offset.
    window.scrollTo({ top: 0, behavior: 'instant' })
    heading.current?.closest('main')?.scrollTo({ top: 0, behavior: 'instant' })
    heading.current?.focus({ preventScroll: true })
  }, [])
  return <div className="success visualizer-form-confirmation submission-confirmation">
    <span className="submission-confirmation-icon" aria-hidden="true"><Check size={32} /></span>
    <small>Configuration received</small>
    <h1 id="customer-form-title" ref={heading} tabIndex={-1}>Thanks, {fullName}.</h1>
    {pdfDownloaded
      ? <p>Your configuration was sent to {recipientName}. Your configuration PDF has been prepared. You can now see the same configured door on a photo of your home.</p>
      : <p>Your configuration was sent to {recipientName}. Your configuration PDF will be sent to <strong>{email}</strong>.</p>}
    <div className="submission-confirmation-next">
      <h2>Next: View your door on your home</h2>
      <p>Upload a clear entrance photo and follow the guided placement steps.</p>
    </div>
    <div className="submission-confirmation-actions">
      <button className="post-submit-visualizer-button" type="button" onClick={onTryVisualizer}>
        <Eye size={19} aria-hidden="true" /><span>Try the Door Visualizer</span><ArrowRight size={17} aria-hidden="true" />
      </button>
      <button className="submission-confirmation-new-build" type="button" onClick={onStartNewBuild}>
        <RotateCcw size={17} aria-hidden="true" /><span>Start a New Build</span>
      </button>
    </div>
  </div>
}
