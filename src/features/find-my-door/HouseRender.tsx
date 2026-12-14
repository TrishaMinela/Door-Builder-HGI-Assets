import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type CSSProperties } from 'react'
import { CleanupComparisonSlider } from '../home-visualizer/CleanupComparisonSlider'
import { ConfiguredDoorSource, type DoorSourceState } from '../home-visualizer/ConfiguredDoorSource'
import { AiVisualizationError, generateAiVisualization } from '../home-visualizer/aiVisualization'
import { detectEntranceStructure } from '../home-visualizer/entranceDetection'
import type { EntranceDetection } from '../home-visualizer/entranceFitStrategy'
import { boundHousePhoto, houseImages } from './houseImageCache'
import { clearHouseInFlight, clearInterruptedHouseJob, houseJob, INTERRUPTED_HOUSE_MESSAGE, markHouseInFlight, startHouseJob, subscribeHouseJobs, type HouseJobState } from './houseGeneration'
import type { ResolvedRecommendation } from './resolveRecommendation'

type Props = {
  photoUrl: string
  resolved: ResolvedRecommendation
  showHouse: boolean
  /** Pass null while Find My Door is still reading the photo. Omit it only for the old detect-on-mount path. */
  entranceDetection?: EntranceDetection | null
  onProgress?: (status: 'idle' | 'working' | 'ready' | 'error') => void
}

export type HouseRenderHandle = { seeOnHouse: () => void }

const emptySource: DoorSourceState = { url: '', width: 0, height: 0, error: '', ready: false }

async function snapshotDoor(url: string) {
  const blob = await fetch(url).then((response) => response.blob())
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('We couldn’t prepare this door. Try again.'))
    reader.readAsDataURL(blob)
  })
}

function failureMessage(error: unknown, aborted: boolean) {
  if (aborted) return 'That took too long. Choose On my house to try again.'
  if (error instanceof AiVisualizationError) return error.userMessage
  if (error instanceof Error && error.message) return error.message
  return 'We couldn’t place the door on your photo. Choose On my house to try again.'
}

function waitForDoorSource(doorKey: string, sourceDoorRef: { current: string }, sourceRef: { current: DoorSourceState }, signal: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    const started = performance.now()
    const check = () => {
      if (signal.aborted) { reject(new DOMException('Aborted', 'AbortError')); return }
      const latest = sourceRef.current
      if (sourceDoorRef.current === doorKey && latest.ready && latest.url) { resolve(latest.url); return }
      if (sourceDoorRef.current !== doorKey && performance.now() - started > 400) { reject(new Error('Choose On my house to try again.')); return }
      if (sourceDoorRef.current === doorKey && latest.error && performance.now() - started > 1000) { reject(new Error(latest.error)); return }
      if (performance.now() - started > 30_000) { reject(new Error('We couldn’t prepare this door. Try again.')); return }
      window.setTimeout(check, 200)
    }
    check()
  })
}

export const HouseRender = forwardRef<HouseRenderHandle, Props>(function HouseRender({ photoUrl, resolved, showHouse, entranceDetection, onProgress }, ref) {
  const [doorSource, setDoorSource] = useState<DoorSourceState>(emptySource)
  const [photoRatio, setPhotoRatio] = useState('3 / 2')
  const [job, setJob] = useState<HouseJobState>({ status: 'idle', message: '' })
  const detection = useRef<EntranceDetection | null>(null)
  const sourceRef = useRef(doorSource)
  const sourceDoorRef = useRef(resolved.cacheKey)
  const resolvedRef = useRef(resolved)
  const photoRef = useRef(photoUrl)
  const onProgressRef = useRef(onProgress)
  // A new callback every render restarts the door snapshot and can abandon it before the picture is ready.
  const onDoorSource = useCallback((state: DoorSourceState) => {
    sourceDoorRef.current = resolvedRef.current.cacheKey
    setDoorSource((current) => current.url === state.url && current.error === state.error && current.ready === state.ready && current.width === state.width && current.height === state.height ? current : state)
  }, [])
  sourceRef.current = doorSource
  resolvedRef.current = resolved
  photoRef.current = photoUrl
  onProgressRef.current = onProgress

  const images = houseImages(photoUrl)
  const doorKey = resolved.cacheKey
  const cached = images.get(doorKey) ?? ''
  const status = cached ? 'ready' : job.status === 'working' ? 'working' : job.status === 'error' ? 'error' : 'idle'
  const message = job.message

  useEffect(() => {
    if (entranceDetection !== undefined) {
      detection.current = entranceDetection
      return
    }
    const controller = new AbortController()
    detection.current = null
    void detectEntranceStructure(photoUrl, controller.signal).then((found) => { detection.current = found }).catch(() => undefined)
    return () => controller.abort()
  }, [photoUrl, entranceDetection])

  useEffect(() => {
    const image = new Image()
    image.onload = () => {
      if (image.naturalWidth && image.naturalHeight) setPhotoRatio(`${image.naturalWidth} / ${image.naturalHeight}`)
    }
    image.src = photoUrl
  }, [photoUrl])

  useEffect(() => { onProgressRef.current?.(status) }, [status])

  useEffect(() => {
    setJob(houseJob(doorKey))
    return subscribeHouseJobs(() => setJob(houseJob(doorKey)))
  }, [doorKey])

  const seeOnHouse = useCallback(() => {
    const photo = photoRef.current
    const current = resolvedRef.current
    const activeDoor = current.cacheKey
    if (houseJob(activeDoor).message === INTERRUPTED_HOUSE_MESSAGE) return
    if (houseImages(photo).begin(activeDoor) !== 'start') return
    const configuration = current.configuration
    const finish = current.finish
    const glassFrameFinish = current.preview.glassFrameFinish ?? null
    const entranceDetection = detection.current
    startHouseJob(activeDoor, async () => {
      const controller = new AbortController()
      const timeout = window.setTimeout(() => controller.abort(), 170_000)
      try {
        let sourceUrl = sourceDoorRef.current === activeDoor && sourceRef.current.ready ? sourceRef.current.url : ''
        if (!sourceUrl) {
          if (sourceRef.current.error && sourceDoorRef.current === activeDoor) sourceRef.current.retry?.()
          sourceUrl = await waitForDoorSource(activeDoor, sourceDoorRef, sourceRef, controller.signal)
        }
        if (sourceDoorRef.current !== activeDoor) throw new Error('Choose On my house to try again.')
        const productReferenceUrl = await snapshotDoor(sourceUrl)
        if (boundHousePhoto() !== photo) return
        markHouseInFlight(activeDoor)
        const result = await generateAiVisualization({
          photoUrl: photo,
          productReferenceUrl,
          configuration,
          jambFinish: finish,
          glassFrameFinish,
          entranceDetection,
          fitStrategy: 'preserve-opening',
          signal: controller.signal,
        })
        if (boundHousePhoto() !== photo) return
        houseImages(photo).fulfill(activeDoor, result.image, result.sessionMode)
        clearHouseInFlight(activeDoor)
      } catch (error) {
        const unanswered = controller.signal.aborted
          || (error instanceof Error && error.name === 'AbortError')
          || (error instanceof AiVisualizationError && error.errorCode === 'AI_TEMPORARILY_UNAVAILABLE')
        if (!unanswered) clearHouseInFlight(activeDoor)
        if (boundHousePhoto() === photo) houseImages(photo).fail(activeDoor)
        // This project's TypeScript lib cannot represent Error's cause argument.
        // eslint-disable-next-line preserve-caught-error
        throw new Error(failureMessage(error, unanswered))
      } finally {
        window.clearTimeout(timeout)
      }
    })
  }, [])

  useImperativeHandle(ref, () => ({ seeOnHouse }), [seeOnHouse])

  return <>
    <ConfiguredDoorSource configurationKey={doorKey} previewProps={resolved.preview} onStateChange={onDoorSource} />
    {showHouse && status === 'ready' && cached && <div className="find-door-comparison" style={{ '--find-door-photo-ratio': photoRatio } as CSSProperties}><CleanupComparisonSlider key={`${doorKey}:${cached}`} originalSrc={photoUrl} cleanupSrc={cached} imageAlt={`${resolved.title} on your house`} originalLabel="Before" resultLabel="After" ariaLabel="Before and after comparison of your house and this door" visible /></div>}
    {showHouse && status === 'working' && <div className="find-door-house-status" role="status"><span className="find-door-progress" /><p>Placing this door on your photo.</p></div>}
    {showHouse && status === 'error' && <div className="find-door-house-status" role="alert"><p className="find-door-note find-door-note-error">{message}</p><button type="button" className="find-door-quiet" onClick={() => { clearInterruptedHouseJob(doorKey); seeOnHouse() }}>Try again</button></div>}
  </>
})
