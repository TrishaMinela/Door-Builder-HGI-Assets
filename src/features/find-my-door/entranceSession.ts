import type { EntranceAnalysis } from './entranceStructure.js'

/** Stable identity for one uploaded photo. The same bytes reuse the saved reading. */
export async function photoCacheKey(bytes: BufferSource) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((part) => part.toString(16).padStart(2, '0')).join('')
}

const ANALYSIS_STORAGE_KEY = 'hgi-find-my-door-analysis'

function readStoredAnalysis(photoKey: string): EntranceAnalysis | null {
  try {
    const raw = sessionStorage.getItem(ANALYSIS_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) as { key?: string; analysis?: EntranceAnalysis } : null
    if (parsed?.key === photoKey && parsed.analysis?.photoUsable) return parsed.analysis
  } catch { /* private browsing or an older value */ }
  return null
}

function writeStoredAnalysis(photoKey: string, analysis: EntranceAnalysis) {
  try { sessionStorage.setItem(ANALYSIS_STORAGE_KEY, JSON.stringify({ key: photoKey, analysis })) } catch { /* private browsing */ }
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

  start(photoKey: string, run: (signal: AbortSignal) => Promise<EntranceAnalysis>, timeoutMs = 50_000) {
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
    const pending = run(controller.signal).then((analysis) => {
      if (generation !== this.generation) throw new DOMException('Aborted', 'AbortError')
      this.ready = { key: photoKey, analysis }
      writeStoredAnalysis(photoKey, analysis)
      return analysis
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
