import type { EntranceAnalysis } from './entranceStructure.js'
import { currentFinderSessionMode, type FinderSessionMode } from './finderSessionMode.js'
import { readStoredAnalysis, writeStoredAnalysis } from './findMyDoorPersistence.js'

/** Stable identity for one uploaded photo. The same bytes reuse the saved reading. */
export async function photoCacheKey(bytes: BufferSource) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((part) => part.toString(16).padStart(2, '0')).join('')
}

type AnalysisRunResult = EntranceAnalysis | { analysis: EntranceAnalysis; mode: FinderSessionMode }

function asAnalysisResult(value: AnalysisRunResult): { analysis: EntranceAnalysis; mode: FinderSessionMode } {
  if (value && typeof value === 'object' && 'analysis' in value && value.analysis && typeof value.analysis.photoUsable === 'boolean') {
    return { analysis: value.analysis, mode: value.mode === 'safe' ? 'safe' : 'live' }
  }
  return { analysis: value as EntranceAnalysis, mode: currentFinderSessionMode() }
}

/** One analysis per photo. A new photo cancels the previous request and drops its result. */
export class EntranceAnalysisSession {
  private generation = 0
  private key = ''
  private current: Promise<EntranceAnalysis> | null = null
  private ready: { key: string; analysis: EntranceAnalysis } | null = null
  private stop: (() => void) | null = null

  lookup(photoKey: string) {
    return this.ready?.key === photoKey ? this.ready.analysis : null
  }

  inflight(photoKey: string) {
    return this.current !== null && this.key === photoKey
  }

  invalidate() {
    this.stop?.()
    this.stop = null
    this.generation += 1
    this.current = null
    this.ready = null
    this.key = ''
  }

  start(photoKey: string, run: (signal: AbortSignal) => Promise<AnalysisRunResult>, timeoutMs = 50_000) {
    const cached = this.lookup(photoKey) ?? readStoredAnalysis(photoKey)
    if (cached) {
      this.ready = { key: photoKey, analysis: cached }
      return Promise.resolve(cached)
    }
    if (this.current && this.key === photoKey) return this.current
    this.stop?.()
    const generation = ++this.generation
    this.key = photoKey
    this.ready = null
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    this.stop = () => { clearTimeout(timer); controller.abort() }
    const pending = run(controller.signal).then((result) => {
      if (generation !== this.generation) throw new DOMException('Aborted', 'AbortError')
      const packed = asAnalysisResult(result)
      this.ready = { key: photoKey, analysis: packed.analysis }
      writeStoredAnalysis(photoKey, packed.analysis, packed.mode)
      return packed.analysis
    }).finally(() => {
      if (generation === this.generation) { this.current = null; clearTimeout(timer) }
    })
    this.current = pending
    return pending
  }
}

export function nextLeadSubmission(previous: { id: string; signature: string } | null, signature: string, createId: () => string) {
  if (previous?.signature === signature) return { id: previous.id, signature, repeat: true }
  return { id: createId(), signature, repeat: false }
}
