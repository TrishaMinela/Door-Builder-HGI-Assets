import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { receipt, flushSession } from '../../embed/session'
import { ArrowLeft, ArrowRight, Upload } from 'lucide-react'
import { DealerMode, useDealerSession } from '../../components/DealerMode'
import { DealerBrandMark } from '../../components/DealerBrandMark'
import { DoorPreview } from '../../components/DoorPreview'
import { OptionCard } from '../../components/OptionCard'
import { SiteFooter } from '../../components/SiteFooter'
import type { PublicDealerBrand } from '../../types/dealerBranding'
import type { ContactForm } from '../../types'
import { dealerBrandStyle, dealerLocationLogos, dealerLogoLocations } from '../../utils/dealerBranding'
import { appearanceMode } from '../../utils/doorBuilderAppearance'
import { isValidDealerSlug, normalizeDealerSlug } from '../../utils/dealerSlug'
import { customerEmailTooLong, customerNameTooLong, EMAIL_TOO_LONG_MESSAGE, fitGeneratedNote, NAME_TOO_LONG_MESSAGE, pswContactLimitsApply, PSW_EMAIL_MAX_CHARS, PSW_NAME_MAX_CHARS } from '../../utils/customerNotes'
import { buildDoorBuilderSubmissionPayload, submitQuote } from '../../utils/submission'
import type { DoorBuilderDraftConfiguration } from '../../utils/doorBuilderDraft'
import { defaultContactGate, FIND_MY_DOOR_PUBLIC_CONTACT_SWITCH, findMyDoorShowsContactForm, loadContactGate, presentFindMyDoorAsDealer, readPublicContactSetting, skipFindMyDoorContact, writePublicContactSetting, type ContactFormSetting } from './contactFormGate'
import { prepareAiHousePhoto } from '../home-visualizer/aiVisualization'
import { normalizePhoto } from '../home-visualizer/HomeVisualizer'
import { HouseRender, type HouseRenderHandle } from './HouseRender'
import { houseImages, resetHouseImages } from './houseImageCache'
import { finderConfigurationRows } from './finderConfigurationSummary'
import { downloadBlob, downloadDataUrl, finderConfigurationPdf, finderDoorImage, finderDownloadName } from './finderDownloads'
import { houseJob, subscribeHouseJobs } from './houseGeneration'
import { finderBuildStamp } from './finderSessionMode'
import { bindHouseSession, clearFinderSession, loadFinderPhoto, readFinderProgress, saveFinderPhoto, tabForDoor, writeFinderProgress, type DoorTab } from './findMyDoorPersistence'
import { POPULAR_STYLES } from '../../data/popularStyles'
import { FEATURED_DOOR, INSPIRATION } from './inspiration'
import { findMyDoorHref, launchBuilder, launchVisualizer } from './launch'
import { PopularStylesView } from './PopularStylesView'
import { analysisToEntranceDetection } from './popularFit'
import { loadRecommendationDraw } from './recommendationSession'
import { EntranceAnalysisSession, nextLeadSubmission, photoCacheKey } from './entranceSession'
import { analysisFromConfirmation, CONFIRM_CHOICES, decideStructure, toEntranceDetection, type ConfirmChoice, type EntranceAnalysis } from './entranceStructure'
import { recommendationSubtitle, type ResolvedRecommendation } from './resolveRecommendation'
import { LIGHT_CHOICES, STYLE_CHOICES, type LightPreference, type StyleMood } from './types'
import './FindMyDoor.css'

const popularDoors = INSPIRATION.filter((door) => door.id !== FEATURED_DOOR.id)

type JourneyStep = 'photo' | 'style' | 'glass' | 'results'
type Step = JourneyStep | 'popular'
const emptyContact: ContactForm = { fullName: '', email: '', phone: '', zip: '', notes: '' }
const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic', 'image/heif'])
const STEP_LABEL: Record<JourneyStep, string> = { photo: 'Photo', style: 'Style', glass: 'Glass', results: 'Door' }
const flow: JourneyStep[] = ['photo', 'style', 'glass', 'results']

function PreviewFit({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const area = ref.current
    if (!area) return
    const fit = () => {
      const frame = area.querySelector('.preview-scene .door-frame') as HTMLElement | null
      const bounds = area.getBoundingClientRect()
      if (!frame || bounds.width < 8 || bounds.height < 8 || frame.offsetWidth < 8 || frame.offsetHeight < 8) return
      const scale = Math.min((bounds.width - 8) / frame.offsetWidth, (bounds.height - 8) / frame.offsetHeight)
      area.style.setProperty('--finder-door-fit', scale.toFixed(4))
    }
    const observer = new ResizeObserver(fit)
    observer.observe(area)
    const watch = () => {
      const frame = area.querySelector('.preview-scene .door-frame')
      if (frame) observer.observe(frame)
      fit()
    }
    const mutations = new MutationObserver(watch)
    mutations.observe(area, { childList: true, subtree: true })
    watch()
    return () => { observer.disconnect(); mutations.disconnect() }
  }, [])
  return <div ref={ref} className="aside-preview-area">{children}</div>
}

function CardGeneration({ doorKey }: { doorKey: string }) {
  const [, refresh] = useState(0)
  useEffect(() => subscribeHouseJobs(() => refresh((value) => value + 1)), [])
  if (houseJob(doorKey).status !== 'working') return null
  return <span className="find-door-card-progress" role="status" aria-label="Placing this door on your photo"><span className="find-door-progress" /></span>
}

function dealerFromLocation() {
  const value = normalizeDealerSlug(new URLSearchParams(window.location.search).get('dealer') ?? '')
  return isValidDealerSlug(value) ? value : null
}

function contactErrors(contact: ContactForm, dealerSlug: string | null = null) {
  const errors: Partial<Record<keyof ContactForm, string>> = {}
  if (!contact.fullName.trim()) errors.fullName = 'Please enter your name.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim())) errors.email = 'Enter a valid email address.'
  if (!/^[+]?[\d\s().-]{7,20}$/.test(contact.phone.trim())) errors.phone = 'Enter a valid phone number.'
  if (!/^\d{5}(-\d{4})?$/.test(contact.zip.trim())) errors.zip = 'Enter a valid ZIP code.'
  // PSW only: visible name and email limits (same as the Door Builder quote form).
  if (!errors.fullName && customerNameTooLong(contact.fullName, dealerSlug)) errors.fullName = NAME_TOO_LONG_MESSAGE
  if (!errors.email && customerEmailTooLong(contact.email, dealerSlug)) errors.email = EMAIL_TOO_LONG_MESSAGE
  return errors
}

async function requestEntranceAnalysis(photoUrl: string, signal: AbortSignal) {
  const prepared = await prepareAiHousePhoto(photoUrl)
  const response = await fetch('/api/recommend-door', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ photo: prepared.photo }),
    signal,
  })
  const body = await response.json().catch(() => null) as { analysis?: EntranceAnalysis; error?: string; safeMode?: boolean } | null
  if (response.status === 422 || response.status === 413 || response.status === 400 || response.status === 429) {
    throw new Error(body?.error || 'We couldn’t use that photo. Please try another one.')
  }
  if (!response.ok || !body?.analysis) throw new Error('unavailable')
  return { analysis: body.analysis, mode: body.safeMode === true ? 'safe' as const : 'live' as const }
}

export function FindMyDoorPage({ embeddedBrand }: { embeddedBrand?: PublicDealerBrand } = {}) {
  const dealerSlug = useMemo(() => embeddedBrand?.slug ?? dealerFromLocation(), [embeddedBrand])
  const dealerSession = useDealerSession()
  const dealerMode = dealerSession.active
  const [gate, setGate] = useState(defaultContactGate)
  const [publicSetting, setPublicSetting] = useState<ContactFormSetting>(embeddedBrand ? 'required' : readPublicContactSetting)
  const [restoring, setRestoring] = useState(Boolean(embeddedBrand))
  const [viewedDoors, setViewedDoors] = useState(false)
  const testerSkip = skipFindMyDoorContact(gate, publicSetting)
  const presentAsDealer = presentFindMyDoorAsDealer(dealerMode, gate, publicSetting)
  const showContact = findMyDoorShowsContactForm(dealerMode, gate, publicSetting)
  const [dealerBrand, setDealerBrand] = useState<PublicDealerBrand | null>(embeddedBrand ?? null)
  const [bannerTarget, setBannerTarget] = useState<HTMLDivElement | null>(null)
  const [step, changeStep] = useState<Step>('photo')
  const setStep = (next: Step) => {
    if (embeddedBrand && next !== step) {
      try {
        history.replaceState({ ...history.state, finder: embeddedBrand.slug, step }, '')
        history.pushState({ ...history.state, finder: embeddedBrand.slug, step: next }, '')
      } catch { /* In-frame navigation still works without History access. */ }
    }
    changeStep(next)
  }
  const [photoUrl, setPhotoUrl] = useState('')
  const [photoKey, setPhotoKey] = useState('')
  const [photoName, setPhotoName] = useState('')
  const [mood, setMood] = useState<StyleMood | ''>('')
  const [light, setLight] = useState<LightPreference | ''>('')
  const [contact, setContact] = useState(emptyContact)
  const [errors, setErrors] = useState<Partial<Record<keyof ContactForm, string>>>({})
  const [pageError, setPageError] = useState('')
  const [reading, setReading] = useState(false)
  const [photoRead, setPhotoRead] = useState(true)
  const [analysis, setAnalysis] = useState<EntranceAnalysis | null>(null)
  const [confirmation, setConfirmation] = useState<EntranceAnalysis | null>(null)
  const [analysisAttempt, setAnalysisAttempt] = useState(0)
  const [recommendations, setRecommendations] = useState<ResolvedRecommendation[]>([])
  const [selected, setSelected] = useState(0)
  const [doorTabs, setDoorTabs] = useState<Record<string, DoorTab>>({})
  const [previewMode, setPreviewMode] = useState<DoorTab>('door')
  const [renderStatus, setRenderStatus] = useState<'idle' | 'working' | 'ready' | 'error'>('idle')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [popularStyleId, setPopularStyleId] = useState('')
  const [downloadState, setDownloadState] = useState<'idle' | 'png' | 'pdf'>('idle')
  const [downloadError, setDownloadError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const exploreAfterUpload = useRef(false)
  const houseRef = useRef<HouseRenderHandle>(null)
  const analysisSession = useRef(new EntranceAnalysisSession())
  const submitting = useRef(false)
  const pendingLead = useRef<{ id: string; signature: string } | null>(null)
  const leadRef = useRef<{ id: string; signature: string } | null>(null)
  const photoRef = useRef('')
  const seenPhoto = useRef('')
  const progressReady = useRef(false)
  const userActed = useRef(false)
  photoRef.current = photoUrl
  const homeHref = dealerSlug ? `/${dealerSlug}` : '/'
  const finderHomeHref = findMyDoorHref(dealerSlug)
  const current = recommendations[selected] ?? null
  const pageLogos = dealerBrand ? dealerLocationLogos(dealerBrand, 'page-header') : null
  const logo = pageLogos?.primary ?? null
  const pageSlots = pageLogos?.slots ?? ['primary']
  // A saved Header choice of None shows no logo here rather than the Home Guard logo.
  const headerLogoOff = Boolean(dealerBrand && !logo && dealerLogoLocations(dealerBrand).explicit)

  useEffect(() => {
    const previous = document.title
    document.title = 'HGI Door Finder | Home Guard Door Builder'
    return () => { document.title = previous }
  }, [])

  useEffect(() => {
    if (embeddedBrand || !dealerSlug) return
    const controller = new AbortController()
    void fetch(`/api/dealer-context?slug=${encodeURIComponent(dealerSlug)}`, { signal: controller.signal })
      .then(async (response) => response.ok ? response.json() as Promise<{ dealer?: PublicDealerBrand }> : null)
      .then((result) => { if (result?.dealer?.slug === dealerSlug) setDealerBrand(result.dealer) })
      .catch(() => undefined)
    return () => controller.abort()
  }, [dealerSlug, embeddedBrand])

  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl) }, [photoUrl])

  useEffect(() => {
    const controller = new AbortController()
    if (embeddedBrand) return
    void loadContactGate(controller.signal).then((next) => { if (!controller.signal.aborted) setGate(next) })
    return () => controller.abort()
  }, [dealerMode, embeddedBrand])

  useEffect(() => { window.scrollTo({ top: 0 }) }, [step])

  useEffect(() => {
    if (!embeddedBrand) return
    const restore = ({ state }: PopStateEvent) => {
      if (state?.customizing) return
      if (state?.finder !== embeddedBrand.slug || !photoKey) return
      if (state.step === 'glass' && !mood) return
      if (state.step === 'results' && (!mood || !light)) return
      if (['photo', 'style', 'glass', 'results', 'popular'].includes(state.step)) changeStep(state.step)
    }
    const submitted = () => setSent(true)
    window.addEventListener('popstate', restore)
    window.addEventListener('hgi:finder-sent', submitted)
    return () => {
      window.removeEventListener('popstate', restore)
      window.removeEventListener('hgi:finder-sent', submitted)
    }
  }, [embeddedBrand, photoKey, mood, light])

  useEffect(() => { if (photoUrl) houseImages(photoUrl) }, [photoUrl])

  useEffect(() => {
    if (!photoUrl || !photoKey) return
    void bindHouseSession(photoUrl, photoKey)
  }, [photoUrl, photoKey])

  useEffect(() => {
    let cancel = false
    void (async () => {
      const saved = readFinderProgress()
      const photo = saved?.photoKey ? await loadFinderPhoto(saved.photoKey) : null
      if (cancel) return
      if (saved && photo && !userActed.current) {
        const url = URL.createObjectURL(photo)
        await bindHouseSession(url, saved.photoKey)
        if (cancel) { URL.revokeObjectURL(url); return }
        setPhotoName(saved.photoName)
        setPhotoUrl(url)
        setPhotoKey(saved.photoKey)
        setMood(saved.mood)
        setLight(saved.light)
        changeStep(saved.step)
        setSelected(saved.selected)
        setDoorTabs(saved.tabs)
        setConfirmation(saved.confirmation)
        setContact(saved.contact)
        setSent(saved.sent || receipt() === 'sent')
        setPopularStyleId(saved.popularStyleId ?? '')
        pendingLead.current = saved.pendingLead ?? null
        leadRef.current = saved.lead
      }
      progressReady.current = true
      if (embeddedBrand) setRestoring(false)
    })()
    return () => { cancel = true }
  }, [])

  useEffect(() => {
    if (!progressReady.current || !photoKey) return
    writeFinderProgress({
      photoKey, photoName, step, mood, light, selected, tabs: doorTabs, confirmation, contact, sent, lead: leadRef.current, popularStyleId,
    })
  }, [photoKey, photoName, step, mood, light, selected, doorTabs, confirmation, contact, sent, popularStyleId])

  useEffect(() => {
    const url = photoRef.current
    if (!photoKey || !url) return
    const session = analysisSession.current
    let active = true
    const changedPhoto = seenPhoto.current !== '' && seenPhoto.current !== photoKey
    seenPhoto.current = photoKey
    if (changedPhoto) {
      setConfirmation(null)
      setRecommendations([])
      setSelected(0)
    }
    setReading(true)
    void session.start(photoKey, (signal) => requestEntranceAnalysis(url, signal)).then((next) => {
      if (active) setAnalysis(next)
    }).catch((error: unknown) => {
      if (!active || (error instanceof Error && error.name === 'AbortError')) return
      const message = error instanceof Error && error.message !== 'unavailable' ? error.message : 'We couldn’t read that photo. Please try another one.'
      if (active) setPageError(message)
    }).finally(() => { if (active) setReading(false) })
    return () => { active = false; session.invalidate() }
  }, [photoKey, analysisAttempt])

  useEffect(() => {
    if (!mood || !light) { setRecommendations([]); return }
    const decision = decideStructure(confirmation ?? analysis)
    if (decision.status !== 'ready') { setRecommendations([]); setPhotoRead(decision.status !== 'confirm'); return }
    setPhotoRead(true)
    const next = loadRecommendationDraw({ photoKey: photoKey || 'session', mood, light, house: decision.house, structure: decision.structure })
    setRecommendations(next)
    const saved = readFinderProgress()
    const sameVisit = saved?.photoKey === photoKey && saved.mood === mood && saved.light === light
    setSelected(sameVisit ? Math.min(saved.selected, Math.max(next.length - 1, 0)) : 0)
  }, [mood, light, analysis, confirmation, photoKey])

  useEffect(() => {
    const door = recommendations[selected]
    if (!door) return
    setPreviewMode(tabForDoor(doorTabs, door.cacheKey))
  }, [recommendations, selected, doorTabs])

  const onPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    userActed.current = true
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!PHOTO_TYPES.has(file.type.toLowerCase()) && !/\.(?:jpe?g|png|webp|avif|heic|heif)$/i.test(file.name)) {
      setPageError('Please choose a JPG, PNG, WebP, AVIF, or HEIC photo.')
      return
    }
    if (file.size > 50 * 1024 * 1024) {
      setPageError('That photo is larger than 50 MB. Please choose a smaller one.')
      return
    }
    setPageError('')
    try {
      const prepared = await normalizePhoto(file)
      const key = await photoCacheKey(await prepared.arrayBuffer())
      await saveFinderPhoto(key, prepared)
      const nextUrl = URL.createObjectURL(prepared)
      await bindHouseSession(nextUrl, key)
      setPhotoUrl((currentUrl) => { if (currentUrl) URL.revokeObjectURL(currentUrl); return nextUrl })
      setPhotoName(file.name)
      setPhotoKey((current) => current === key ? current : key)
      if (exploreAfterUpload.current) { exploreAfterUpload.current = false; setStep('popular') }
    } catch {
      setPageError('We couldn’t open that photo. Please try a different one.')
    }
  }

  const confirmEntrance = (choice: ConfirmChoice) => {
    setConfirmation(analysisFromConfirmation(choice, analysis))
    setPageError('')
    if (step === 'popular' || !light) return
    setStep('results')
  }

  const submitLead = async (event?: FormEvent) => {
    event?.preventDefault()
    if (!current || sending || submitting.current) return
    const nextErrors = contactErrors(contact, dealerSlug)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    if (sent || (embeddedBrand && receipt() === 'sent')) return
    if (embeddedBrand && receipt() === 'pending' && !pendingLead.current) {
      setPageError('Your earlier submission may have gone through. Check with your dealer before starting over.')
      return
    }
    const signature = `${contact.email.trim().toLowerCase()}|${contact.phone.trim()}|${current.cacheKey}`
    const pending = pendingLead.current
    const attempt = nextLeadSubmission(leadRef.current, signature, () => pending?.signature === signature ? pending.id : crypto.randomUUID())
    if (attempt.repeat) return
    submitting.current = true
    if (embeddedBrand) {
      receipt('pending')
      pendingLead.current = { id: attempt.id, signature }
      const progress = readFinderProgress()
      if (progress?.photoKey === photoKey) writeFinderProgress({ ...progress, pendingLead: pendingLead.current })
    }
    setSending(true)
    setPageError('')
    const notes = fitGeneratedNote(`HGI Door Finder: ${current.title}. ${current.reason}`, dealerSlug)
    const lead = { ...contact, notes }
    try {
      if (embeddedBrand) await flushSession()
      const payload = buildDoorBuilderSubmissionPayload({ contact: lead, configuration: current.configuration })
      await submitQuote({ ...payload, submissionId: attempt.id, doorConfiguration: { schemaVersion: 1, configuration: current.configuration }, dealerSlug })
      if (embeddedBrand) receipt('sent')
      setContact(lead)
      leadRef.current = { id: attempt.id, signature }
      setSent(true)
    } catch {
      setPageError('We couldn’t send that. Try again, or view the door first.')
    } finally {
      submitting.current = false
      setSending(false)
    }
  }

  const downloadSelectedPng = async () => {
    if (!current || !photoUrl || downloadState !== 'idle') return
    const houseImage = houseImages(photoUrl).get(current.cacheKey)
    if (previewMode === 'house' && !houseImage) return
    setDownloadError('')
    setDownloadState('png')
    try {
      if (previewMode === 'house' && houseImage) await downloadDataUrl(houseImage, finderDownloadName(current.title, 'png'))
      else await downloadDataUrl(await finderDoorImage(current), finderDownloadName(current.title, 'png'))
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : 'The picture could not be downloaded. Please try again.')
    } finally {
      setDownloadState('idle')
    }
  }

  const downloadSelectedPdf = async () => {
    if (!current || downloadState !== 'idle') return
    setDownloadError('')
    setDownloadState('pdf')
    try {
      const houseImage = photoUrl ? houseImages(photoUrl).get(current.cacheKey) : undefined
      const blob = await finderConfigurationPdf(current, houseImage, dealerBrand?.companyName)
      downloadBlob(blob, finderDownloadName(current.title, 'pdf'))
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : 'The configuration PDF could not be downloaded. Please try again.')
    } finally {
      setDownloadState('idle')
    }
  }

  const customize = () => {
    if (!current) return
    const notes = fitGeneratedNote(`HGI Door Finder: ${current.title}. ${current.reason}`, dealerSlug)
    // Dealers skip contact capture, the same way the builder skips the quote form.
    const alreadySent = sent && leadRef.current?.signature === `${contact.email.trim().toLowerCase()}|${contact.phone.trim()}|${current.cacheKey}`
    launchBuilder(current.draft, showContact ? { ...contact, notes } : { ...emptyContact, notes }, dealerSlug, { photoKey, photoName, sent: alreadySent })
  }

  const chooseGate = (contactForm: ContactFormSetting) => {
    writePublicContactSetting(contactForm)
    setPublicSetting(FIND_MY_DOOR_PUBLIC_CONTACT_SWITCH ? contactForm : 'required')
    if (findMyDoorShowsContactForm(dealerMode, gate, contactForm)) setViewedDoors(false)
  }

  const decision = decideStructure(confirmation ?? analysis)
  const rejection = decision.status === 'unsupported' || decision.status === 'failed' ? decision.summary : ''
  const knownDetection = decision.status === 'ready' ? toEntranceDetection(decision.structure, (confirmation ?? analysis)?.summary || decision.house.architecture) : null
  const confirmPanel = decision.status === 'confirm' ? <div className="find-door-choices find-door-confirm" role="group" aria-label="Confirm the entrance">
    <h2>What is in the photo?</h2>
    <p className="find-door-lead">{decision.summary}</p>
    {CONFIRM_CHOICES.map((choice) => <button type="button" key={choice.id} className="find-door-choice" onClick={() => confirmEntrance(choice.id)}><strong>{choice.name}</strong><span>{choice.description}</span></button>)}
    <button type="button" className="find-door-text" onClick={() => { setPageError(''); setStep('photo') }}>Use a clearer photo</button>
  </div> : null

  const continueFromGlass = async () => {
    setPageError('')
    if (decision.status === 'failed' || decision.status === 'unsupported') {
      setPageError(decision.summary)
      if (decision.status === 'failed') setStep('photo')
      return
    }
    if (decision.status === 'confirm') return
    const latest = embeddedBrand ? defaultContactGate : await loadContactGate()
    const setting = embeddedBrand ? 'required' : readPublicContactSetting()
    setGate(latest)
    setPublicSetting(setting)
    setStep('results')
  }

  const seeHouse = () => rememberTab('house')

  const chooseRecommendation = (index: number) => {
    setSelected(index)
  }

  const rememberTab = (mode: DoorTab) => {
    const door = recommendations[selected]
    if (!door) return
    setDoorTabs((currentTabs) => ({ ...currentTabs, [door.cacheKey]: mode }))
    setPreviewMode(mode)
    if (mode === 'house') houseRef.current?.seeOnHouse()
  }

  const startOver = () => {
    void clearFinderSession()
    resetHouseImages()
    analysisSession.current.invalidate()
    if (photoUrl) URL.revokeObjectURL(photoUrl)
    setPhotoUrl('')
    setPhotoKey('')
    setPhotoName('')
    setMood('')
    setLight('')
    setConfirmation(null)
    setAnalysis(null)
    setRecommendations([])
    setSelected(0)
    setDoorTabs({})
    setPreviewMode('door')
    setContact(emptyContact)
    setErrors({})
    setSent(false)
    setViewedDoors(false)
    setPageError('')
    setPopularStyleId('')
    exploreAfterUpload.current = false
    pendingLead.current = null
    leadRef.current = null
    seenPhoto.current = ''
    changeStep('photo')
  }

  useEffect(() => {
    if (!embeddedBrand) return
    window.addEventListener('hgi:new-design', startOver)
    return () => window.removeEventListener('hgi:new-design', startOver)
  })

  const explorePopular = () => {
    setPageError('')
    if (!photoUrl) { exploreAfterUpload.current = true; fileRef.current?.click(); return }
    setStep('popular')
  }

  const visualizePopular = (draft: DoorBuilderDraftConfiguration) => {
    const detection = analysisToEntranceDetection(confirmation ?? analysis)
    if (!detection || !photoKey) return
    const popularStyleIdForLaunch = POPULAR_STYLES.find((style) => style.configuration === draft)?.id || popularStyleId
    launchVisualizer(draft, showContact ? contact : { ...emptyContact, notes: contact.notes }, dealerSlug, {
      photoKey, photoName, detection, sent, lead: leadRef.current, popularStyleId: popularStyleIdForLaunch,
    })
  }

  const touch = (key: keyof ContactForm) => {
    const next = contactErrors(contact, dealerSlug)
    setErrors((currentErrors) => ({ ...currentErrors, [key]: next[key] }))
  }

  const openFinderHome = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    setPageError('')
    setStep('photo')
    window.scrollTo(0, 0)
  }

  const stepIndex = step === 'popular' ? -1 : flow.indexOf(step)
  const houseReady = previewMode === 'house' && renderStatus === 'ready'
  const upload = (primary: boolean) => <label className={primary ? 'next find-door-upload' : 'back find-door-upload'}>
    <Upload size={16} aria-hidden="true" />
    {photoUrl ? 'Change photo' : 'Upload a photo of your home'}
    <input ref={fileRef} className="find-door-file" type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif" onChange={(event) => void onPhoto(event)} />
  </label>

  return <div className={`shared-footer-shell find-my-door-app builder-typography${dealerBrand ? ' dealer-cobranded' : ''}`} data-finder-session={finderBuildStamp} data-appearance-mode={dealerBrand ? appearanceMode(dealerBrand.appearance) : undefined} style={dealerBrand ? dealerBrandStyle(dealerBrand) : undefined}>
    <div ref={setBannerTarget} className="dealer-mode-banner-slot" />
    {!embeddedBrand && <header className="find-my-door-header">
      {/* The header logo always goes to this page's home, never to a saved logo website address. */}
      <a className="brand" href={finderHomeHref} aria-label="HGI Door Finder home" onClick={openFinderHome}>
        {dealerBrand && logo ? <DealerBrandMark brand={dealerBrand} onDarkBackground={logo.usesDarkSurface} logoUrl={logo.logoUrl} secondaryLogoUrl={pageLogos?.showPair ? pageLogos.secondary?.logoUrl : null} contrastContainer={logo.needsContrastContainer} innerHeader slots={pageSlots} /> : headerLogoOff ? null : <img src="/assets/branding/hgi-logo-black.webp" alt="Home Guard Industries" />}
        <span className="app-name"><strong>HGI Door Finder</strong></span>
      </a>
      <a className="home-return find-my-door-builder-link" href={homeHref}>Door Builder</a>
    </header>}
    {!embeddedBrand && FIND_MY_DOOR_PUBLIC_CONTACT_SWITCH && step === 'photo' && <div className="find-door-contact-toggle">
      <div role="group" aria-label="Contact form">
        <span>Contact form</span>
        <button type="button" aria-pressed={publicSetting === 'required'} onClick={() => chooseGate('required')}>On</button>
        <button type="button" aria-pressed={publicSetting === 'skipped'} onClick={() => chooseGate('skipped')}>Off</button>
      </div>
      <p>On asks for your name before the doors. Off shows the doors right away and does not send your information.</p>
    </div>}
    {step !== 'popular' && <ol className="find-door-steps" aria-label="Progress">
      {flow.map((item, index) => <li key={item}>
        {index < stepIndex
          ? <button type="button" className="done" onClick={() => setStep(item)}><i>{index + 1}</i>{STEP_LABEL[item]}</button>
          : <span className={index === stepIndex ? 'current' : 'upcoming'} aria-current={index === stepIndex ? 'step' : undefined}><i>{index + 1}</i>{STEP_LABEL[item]}</span>}
      </li>)}
    </ol>}
    <main className="find-my-door-main">
      {restoring ? <p role="status">Loading your design…</p> : step === 'photo' && embeddedBrand && !photoUrl && receipt() ? <section className="find-door-question">
        <h1>{receipt() === 'sent' ? 'Your details were sent.' : 'Your last submission may have gone through.'}</h1>
        <p>Please check with your dealer before submitting again. This browser could not restore your photo.</p>
        <button type="button" className="next" onClick={startOver}>Start a new design</button>
      </section> : step === 'photo' && <>
        <div className="find-door-open">
          <div>
            <p className="find-door-name">HGI Door Finder</p>
            <h1>Find the right front door for your home.</h1>
            <p className="find-door-lead">{presentAsDealer ? 'Upload a photo of the customer’s house. We’ll suggest Home Guard doors that fit its style, then show you one on their home.' : 'Upload a photo of your house. We’ll suggest Home Guard doors that fit its style, then show you one on your home.'}</p>
            {photoUrl && <img className="find-door-photo" src={photoUrl} alt={photoName ? `Uploaded photo ${photoName}` : 'Uploaded entry'} />}
            {(rejection || pageError) && <p className="find-door-note find-door-note-error" role="alert">{rejection || pageError}</p>}
            <div className="find-door-actions builder-actions">
              {upload(!photoUrl)}
              {photoUrl && <button type="button" className="next" onClick={() => { setPageError(''); setStep('style') }}>Continue <ArrowRight size={16} /></button>}
            </div>
            <p className="find-door-hint">{reading ? 'Reading the entrance in the background.' : 'Best results: daylight, straight on, whole entry in frame.'}</p>
          </div>
          <figure className="find-door-feature">
            <img src={FEATURED_DOOR.src} width={FEATURED_DOOR.width} height={FEATURED_DOOR.height} alt={FEATURED_DOOR.alt} />
          </figure>
        </div>
        <section className="find-door-gallery" aria-labelledby="find-door-gallery-title">
          <div className="find-door-gallery-heading">
            <h2 id="find-door-gallery-title">Start with one of our popular styles</h2>
            <button type="button" className="find-door-browse" onClick={explorePopular}>Browse popular doors <ArrowRight size={16} /></button>
          </div>
          <div className="find-door-marquee">
            <div className="find-door-marquee-track">
              <div className="find-door-marquee-set">
                {popularDoors.map((door) => <figure className="find-door-marquee-item" key={door.id}>
                  <img src={door.src} width={door.width} height={door.height} alt={door.alt} loading="lazy" decoding="async" />
                </figure>)}
              </div>
              <div className="find-door-marquee-set" aria-hidden="true">
                {popularDoors.map((door) => <figure className="find-door-marquee-item" key={door.id}>
                  <img src={door.src} width={door.width} height={door.height} alt="" aria-hidden="true" loading="lazy" decoding="async" />
                </figure>)}
              </div>
            </div>
          </div>
        </section>
      </>}
      {step === 'popular' && <PopularStylesView selectedId={popularStyleId} analysis={analysis} confirmation={confirmation} reading={reading} customerHouse={presentAsDealer} onSelect={setPopularStyleId} onConfirm={confirmEntrance} onBack={() => setStep('photo')} onVisualize={visualizePopular} onOpenBuilder={(draft) => launchBuilder(draft, showContact ? contact : { ...emptyContact, notes: contact.notes }, dealerSlug, { photoKey, photoName, sent })} />}
      {step === 'style' && <section className="find-door-question">
        <h1>What should it feel like?</h1>
        <div className="find-door-choices" role="group" aria-label="Door style">
          {STYLE_CHOICES.map((choice) => <button type="button" key={choice.id} className={mood === choice.id ? 'find-door-choice selected' : 'find-door-choice'} aria-pressed={mood === choice.id} onClick={() => setMood(choice.id)}><strong>{choice.name}</strong><span>{choice.description}</span></button>)}
        </div>
        {rejection && <p className="find-door-note find-door-note-error" role="alert">{rejection}</p>}
        <div className="builder-actions find-door-actions">
          <button type="button" className="back" onClick={() => setStep('photo')}><ArrowLeft size={16} /> Back</button>
          <button type="button" className="next" disabled={!mood} onClick={() => setStep('glass')}>Next <ArrowRight size={16} /></button>
        </div>
      </section>}
      {step === 'glass' && <section className="find-door-question">
        <h1>How much glass?</h1>
        <div className="find-door-choices" role="group" aria-label="Glass and privacy">
          {LIGHT_CHOICES.map((choice) => <button type="button" key={choice.id} className={light === choice.id ? 'find-door-choice selected' : 'find-door-choice'} aria-pressed={light === choice.id} onClick={() => setLight(choice.id)}><strong>{choice.name}</strong><span>{choice.description}</span></button>)}
        </div>
        {rejection && <p className="find-door-note find-door-note-error" role="alert">{rejection}</p>}
        <div className="builder-actions find-door-actions">
          <button type="button" className="back" onClick={() => setStep('style')}><ArrowLeft size={16} /> Back</button>
          {rejection ? <>
            <button type="button" className="next" onClick={() => { setPageError(''); setStep('photo') }}>Use a clearer photo</button>
            <button type="button" className="find-door-text" onClick={startOver}>Start over</button>
          </> : <button type="button" className="next" disabled={!light || decision.status === 'confirm'} onClick={() => void continueFromGlass()}>See options <ArrowRight size={16} /></button>}
        </div>
        {light && !rejection && confirmPanel}
      </section>}
      {step === 'results' && showContact && !sent && !viewedDoors && <form className="find-door-question" onSubmit={(event) => void submitLead(event)}>
        <h1>Where should we send it?</h1>
        <p className="find-door-lead">A dealer follows up from here. Your ZIP stays with the quote.</p>
        <div className="find-door-fields">
          <label htmlFor="find-door-name">Full name<input id="find-door-name" name="fullName" autoComplete="name" value={contact.fullName} aria-invalid={!!errors.fullName} aria-describedby={errors.fullName ? 'find-door-name-error' : undefined} onBlur={() => touch('fullName')} onChange={(event) => setContact({ ...contact, fullName: event.target.value })} />{errors.fullName && <small id="find-door-name-error">{errors.fullName}</small>}</label>{pswContactLimitsApply(dealerSlug) && <span id="find-door-name-count" className={`find-door-counter${[...contact.fullName.trim()].length > PSW_NAME_MAX_CHARS ? ' find-door-counter-over' : ''}`} aria-live="polite">{[...contact.fullName.trim()].length} / {PSW_NAME_MAX_CHARS} characters{[...contact.fullName.trim()].length > PSW_NAME_MAX_CHARS ? ` · ${[...contact.fullName.trim()].length - PSW_NAME_MAX_CHARS} over the limit` : ''}</span>}
          <label htmlFor="find-door-email">Email<input id="find-door-email" name="email" type="email" autoComplete="email" value={contact.email} aria-invalid={!!errors.email} aria-describedby={errors.email ? 'find-door-email-error' : undefined} onBlur={() => touch('email')} onChange={(event) => setContact({ ...contact, email: event.target.value })} />{errors.email && <small id="find-door-email-error">{errors.email}</small>}</label>{pswContactLimitsApply(dealerSlug) && <span id="find-door-email-count" className={`find-door-counter${[...contact.email.trim()].length > PSW_EMAIL_MAX_CHARS ? ' find-door-counter-over' : ''}`} aria-live="polite">{[...contact.email.trim()].length} / {PSW_EMAIL_MAX_CHARS} characters{[...contact.email.trim()].length > PSW_EMAIL_MAX_CHARS ? ` · ${[...contact.email.trim()].length - PSW_EMAIL_MAX_CHARS} over the limit` : ''}</span>}
          <label htmlFor="find-door-phone">Phone<input id="find-door-phone" name="phone" type="tel" autoComplete="tel" value={contact.phone} aria-invalid={!!errors.phone} aria-describedby={errors.phone ? 'find-door-phone-error' : undefined} onBlur={() => touch('phone')} onChange={(event) => setContact({ ...contact, phone: event.target.value })} />{errors.phone && <small id="find-door-phone-error">{errors.phone}</small>}</label>
          <label htmlFor="find-door-zip">ZIP code<input id="find-door-zip" name="zip" autoComplete="postal-code" inputMode="numeric" value={contact.zip} aria-invalid={!!errors.zip} aria-describedby={errors.zip ? 'find-door-zip-error' : undefined} onBlur={() => touch('zip')} onChange={(event) => setContact({ ...contact, zip: event.target.value })} />{errors.zip && <small id="find-door-zip-error">{errors.zip}</small>}</label>
        </div>
        {reading && <div aria-hidden="true"><div className="find-door-skeleton" /><div className="find-door-skeleton" /></div>}
        {!rejection && confirmPanel}
        {!rejection && <p className="find-door-note" role="status">{decision.status === 'confirm' ? 'Confirm the entrance to continue.' : reading ? 'Choosing doors.' : current ? 'Your door is ready.' : analysis ? 'We don’t have a door that keeps this entrance as it is.' : 'Choose a photo and a style to continue.'}</p>}
        {rejection && <p className="find-door-note find-door-note-error" role="alert">{rejection}</p>}
        {pageError && <p className="find-door-note find-door-note-error" role="alert">{pageError}</p>}
        <div className="builder-actions find-door-actions">
          <button type="button" className="back" onClick={() => setStep('glass')}><ArrowLeft size={16} /> Back</button>
          <button type="submit" className="next" disabled={sending || reading || !current || decision.status === 'confirm'}>{sending ? 'Sending…' : 'Show my door'}</button>
          {pageError && current && <button type="button" className="find-door-quiet" onClick={() => setViewedDoors(true)}>View the door first</button>}
          <button type="button" className="find-door-text" onClick={startOver}>Start over</button>
        </div>
      </form>}
      {step === 'results' && !current && (!showContact || sent || viewedDoors) && <section className="find-door-question" aria-live="polite">
        <h1>{rejection || pageError ? 'No door yet.' : reading ? 'Choosing doors.' : decision.status === 'confirm' ? 'Confirm the entrance.' : 'No matching door.'}</h1>
        {!rejection && confirmPanel}
        {reading && <div aria-hidden="true"><div className="find-door-skeleton" /><div className="find-door-skeleton" /><div className="find-door-skeleton-stage find-door-skeleton" /></div>}
        {rejection && <p className="find-door-note find-door-note-error" role="alert">{rejection}</p>}
        {pageError && <p className="find-door-note find-door-note-error" role="alert">{pageError}</p>}
        {rejection && <div className="builder-actions find-door-actions"><button type="button" className="next" onClick={() => { setPageError(''); setStep('photo') }}>Use a clearer photo</button><button type="button" className="find-door-text" onClick={startOver}>Start over</button></div>}
        {!rejection && pageError && <button type="button" className="next" onClick={() => setAnalysisAttempt((value) => value + 1)}>Try again</button>}
      </section>}
      {step === 'results' && current && photoUrl && (!showContact || sent || viewedDoors) && <div className="find-door-results">
        <div className="find-door-options">
          {!photoRead && <p className="find-door-read">These follow your style and glass choices.</p>}
          <div className="find-door-picks" role="group" aria-label="Recommended doors">
            {recommendations.map((item, index) => <div className={index === selected ? 'find-door-pick selected' : 'find-door-pick'} key={item.cacheKey}>
              <OptionCard title={item.title} description={recommendationSubtitle(item.finishName, item.glassName)} selected={index === selected} onClick={() => chooseRecommendation(index)} visual={<span className="find-door-mini"><DoorPreview {...item.preview} view="Exterior" showViewToggle={false} /></span>} />
              <CardGeneration doorKey={item.cacheKey} />
            </div>)}
          </div>
          <section className="find-door-why" aria-labelledby="find-door-why-title">
            <h2 id="find-door-why-title">Why we selected this door</h2>
            <p>{current.reason}</p>
          </section>
          <section className="find-door-config" aria-label="Door configuration">
            <h2>Door configuration</h2>
            <dl>
              {finderConfigurationRows(current).map((row) => <div key={row.label} className={row.value.length > 36 ? 'find-door-config-wide' : undefined}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
            </dl>
          </section>
          <div className="find-door-downloads">
            <button type="button" disabled={downloadState !== 'idle' || (previewMode === 'house' && !houseImages(photoUrl).get(current.cacheKey))} onClick={() => void downloadSelectedPng()}>{downloadState === 'png' ? 'Preparing PNG…' : 'Download PNG'}</button>
            <button type="button" disabled={downloadState !== 'idle'} onClick={() => void downloadSelectedPdf()}>{downloadState === 'pdf' ? 'Preparing PDF…' : 'Download PDF'}</button>
          </div>
          {downloadError && <p className="find-door-note find-door-note-error" role="alert">{downloadError}</p>}
          <button type="button" className="next find-door-customize" onClick={customize}>Customize this door <ArrowRight size={16} /></button>
          <div className="find-door-results-nav">
            <button type="button" className="back" onClick={() => setStep('glass')}><ArrowLeft size={16} /> Back</button>
            <button type="button" className="find-door-text" onClick={startOver}>Start over</button>
          </div>
          {sent && showContact && <p className="find-door-sent">Your details were sent.</p>}
          {presentAsDealer && <p className="find-door-sent">Dealer Mode skips the contact form.</p>}
          {dealerBrand && <p className="find-door-sent">Shared with {dealerBrand.companyName}</p>}
        </div>
        <aside className="find-door-stage">
          <div className="preview-view-toggle" role="group" aria-label="Preview">
            <button type="button" className={previewMode === 'door' ? 'active' : ''} aria-pressed={previewMode === 'door'} onClick={() => rememberTab('door')}>Door</button>
            <button type="button" className={previewMode === 'house' ? 'active' : ''} aria-pressed={previewMode === 'house'} onClick={seeHouse}>On my house</button>
          </div>
          <PreviewFit>
            {!houseReady && <DoorPreview {...current.preview} view="Exterior" showViewToggle={false} />}
            <HouseRender ref={houseRef} photoUrl={photoUrl} resolved={current} showHouse={previewMode === 'house'} entranceDetection={knownDetection} onProgress={setRenderStatus} />
          </PreviewFit>
        </aside>
      </div>}
    </main>
    {!embeddedBrand && <SiteFooter currentStep="find-my-door" configuration={{ 'HGI Door Finder': current?.title ?? '' }} dealerBrand={dealerBrand} dealerAccess={<DealerMode session={dealerSession} bannerTarget={testerSkip ? null : bannerTarget} onExit={() => undefined} />} />}
  </div>
}
