import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { ZoomIn, ZoomOut } from 'lucide-react'
import { resultNeedsLetterbox } from './comparisonFit'
import { usePhotoZoom } from './usePhotoZoom'

type Props = {
  originalSrc: string
  cleanupSrc: string
  imageAlt: string
  originalLabel?: string
  resultLabel?: string
  ariaLabel?: string
  onReady?: () => void
  onError?: () => void
  visible?: boolean
}

/** Room for half of the 56px phone handle so 0% and 100% stay inside the editor. */
const HANDLE_GUTTER = 32
const HANDLE_RADIUS = 28

function ZoomControls({ className, zoom, zoomIn, zoomOut, resetZoom }: { className: string; zoom: number; zoomIn: () => void; zoomOut: () => void; resetZoom: () => void }) {
  return <div className={className} role="group" aria-label="Photo zoom controls">
    <button type="button" aria-label="Zoom out" disabled={zoom <= 1} onClick={zoomOut}><ZoomOut size={17} /></button>
    <span aria-live="polite">{Math.round(zoom * 100)}%</span>
    <button type="button" aria-label="Zoom in" disabled={zoom >= 4} onClick={zoomIn}><ZoomIn size={17} /></button>
    <button type="button" onClick={resetZoom}>Reset Zoom</button>
  </div>
}

export function CleanupComparisonSlider({ originalSrc, cleanupSrc, imageAlt, originalLabel = 'Original', resultLabel = 'Cleanup Preview', ariaLabel = 'Cleanup before and after comparison', onReady, onError, visible = true }: Props) {
  const editorRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const naturalSizeRef = useRef({ width: 0, height: 0 })
  const activePointerRef = useRef<number | null>(null)
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 })
  const [editorSize, setEditorSize] = useState({ width: 0, height: 0 })
  const [stageOffset, setStageOffset] = useState({ left: 0, top: 0 })
  const [position, setPosition] = useState(50)
  const [originalSize, setOriginalSize] = useState({ width: 0, height: 0, src: '' })
  const [resultSize, setResultSize] = useState({ width: 0, height: 0, src: '' })
  const [loaded, setLoaded] = useState({ original: '', result: '' })
  const letterbox = originalSize.src === originalSrc && resultSize.src === cleanupSrc && resultNeedsLetterbox(originalSize.width, originalSize.height, resultSize.width, resultSize.height)
  useEffect(() => {
    if (loaded.original === originalSrc && loaded.result === cleanupSrc) onReady?.()
  }, [loaded, originalSrc, cleanupSrc, onReady])
  const { zoom, pan, isPanning, onWheel, beginPan, movePan, endPan, zoomIn, zoomOut, resetZoom } = usePhotoZoom(editorRef, stageSize)
  const resetZoomRef = useRef(resetZoom)
  resetZoomRef.current = resetZoom

  const updateStageSize = () => {
    const editor = editorRef.current
    const natural = naturalSizeRef.current
    if (!editor || !natural.width || !natural.height) return
    const editorWidth = editor.clientWidth
    const editorHeight = editor.clientHeight
    const availW = Math.max(1, editorWidth - HANDLE_GUTTER * 2)
    const availH = Math.max(1, editorHeight)
    const scale = Math.min(availW / natural.width, availH / natural.height)
    const width = natural.width * scale
    const height = natural.height * scale
    setEditorSize((current) => current.width === editorWidth && current.height === editorHeight ? current : { width: editorWidth, height: editorHeight })
    setStageSize((current) => current.width === width && current.height === height ? current : { width, height })
  }

  useEffect(() => {
    if (!visible) return
    const frame = requestAnimationFrame(updateStageSize)
    return () => cancelAnimationFrame(frame)
  }, [visible])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateStageSize)
    observer.observe(editor)
    return () => observer.disconnect()
  }, [])

  // Stage size changes when the window resizes. That must not snap the slider or the zoom back.
  useEffect(() => {
    setPosition(50)
    resetZoomRef.current()
  }, [originalSrc, cleanupSrc])

  const positionFromPointer = (event: ReactPointerEvent) => {
    const stage = stageRef.current
    if (!stage) return
    const bounds = stage.getBoundingClientRect()
    if (!bounds.width) return
    setPosition(Math.max(0, Math.min(100, ((event.clientX - bounds.left) / bounds.width) * 100)))
  }

  const beginDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    activePointerRef.current = event.pointerId
    positionFromPointer(event)
  }

  const continueDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (activePointerRef.current !== event.pointerId) return
    event.preventDefault()
    event.stopPropagation()
    positionFromPointer(event)
  }

  const endDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (activePointerRef.current !== event.pointerId) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    activePointerRef.current = null
  }

  const adjustFromKeyboard = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowLeft') setPosition((value) => Math.max(0, value - 2))
    else if (event.key === 'ArrowRight') setPosition((value) => Math.min(100, value + 2))
    else if (event.key === 'Home') setPosition(0)
    else if (event.key === 'End') setPosition(100)
    else return
    event.preventDefault()
  }

  const onStagePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest('.cleanup-comparison-handle')) return
    beginPan(event)
  }

  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    setStageOffset((current) => current.left === stage.offsetLeft && current.top === stage.offsetTop ? current : { left: stage.offsetLeft, top: stage.offsetTop })
  }, [stageSize.width, stageSize.height, editorSize.width, editorSize.height])

  const visualWidth = stageSize.width * zoom
  const visualHeight = stageSize.height * zoom
  const visualLeft = stageOffset.left + pan.x - (stageSize.width * (zoom - 1)) / 2
  const visualTop = stageOffset.top + pan.y - (stageSize.height * (zoom - 1)) / 2
  const handleLeft = Math.max(HANDLE_RADIUS, Math.min(Math.max(HANDLE_RADIUS, editorSize.width - HANDLE_RADIUS), visualLeft + (position / 100) * visualWidth))
  const handleTop = Math.max(HANDLE_RADIUS, Math.min(Math.max(HANDLE_RADIUS, editorSize.height - HANDLE_RADIUS), visualTop + visualHeight / 2))

  return <>
    <div ref={editorRef} className="visualizer-editor cleanup-comparison-editor" aria-label={ariaLabel}>
      <div ref={stageRef} className={`entrance-image-stage cleanup-comparison-stage ${zoom > 1 ? 'photo-pan-enabled' : ''} ${isPanning ? 'photo-panning' : ''}`} style={stageSize.width ? { width: stageSize.width, height: stageSize.height, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` } : undefined} onWheel={onWheel} onPointerDown={onStagePointerDown} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan}>
        <img className="cleanup-comparison-original" src={originalSrc} alt={imageAlt} draggable={false} onError={onError} onLoad={(event) => { const width = event.currentTarget.naturalWidth; const height = event.currentTarget.naturalHeight; naturalSizeRef.current = { width, height }; updateStageSize(); setOriginalSize({ width, height, src: originalSrc }); setLoaded(value => ({ ...value, original: originalSrc })) }} />
        <img className="cleanup-comparison-proposed" src={cleanupSrc} alt="" draggable={false} onError={onError} onLoad={(event) => { setResultSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight, src: cleanupSrc }); setLoaded(value => ({ ...value, result: cleanupSrc })) }} style={{ clipPath: `inset(0 0 0 ${position}%)`, objectFit: letterbox ? 'contain' : 'fill', background: letterbox ? '#d5dee0' : 'transparent' }} />
        <span className="cleanup-comparison-label cleanup-comparison-label-original">{originalLabel}</span>
        <span className="cleanup-comparison-label cleanup-comparison-label-proposed">{resultLabel}</span>
        <span className="cleanup-comparison-divider" aria-hidden="true" style={{ left: `${position}%` }} />
      </div>
      <button
        type="button"
        className="cleanup-comparison-handle"
        role="slider"
        aria-label={`Drag to compare ${originalLabel.toLowerCase()} with ${resultLabel.toLowerCase()}.`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(position)}
        style={stageSize.width ? { left: handleLeft, top: handleTop } : { visibility: 'hidden' }}
        onPointerDown={beginDrag}
        onPointerMove={continueDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={adjustFromKeyboard}
      ><span aria-hidden="true">‹ ›</span></button>
      <ZoomControls className="visualizer-zoom-controls" zoom={zoom} zoomIn={zoomIn} zoomOut={zoomOut} resetZoom={resetZoom} />
    </div>
    <ZoomControls className="visualizer-zoom-controls mobile-external-zoom-controls" zoom={zoom} zoomIn={zoomIn} zoomOut={zoomOut} resetZoom={resetZoom} />
  </>
}
