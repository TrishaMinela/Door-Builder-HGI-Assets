import { createHash, randomUUID } from 'node:crypto'
import { AI_MAX_REQUEST_BYTES, AI_MODEL, AI_QUALITY, AiGenerationError, AiInputError, aiPrompt, entranceFitContext, loadAiReference, objectValue, optionalCorners, prepareConfiguredProductReferences, prepareHouseAndMask, resolveAiProduct, type AiErrorCode } from '../server/aiDoorVisualization.js'
import { publicAiErrorCode, publicAiFailure, safeProviderFailureCategory } from '../server/aiPublicErrors.js'
import { aiUsageEnvironment, completeAiVisualizationWorkflow, estimateImageGenerationCost, normalizeImageUsage, recordAiGenerationUsage, validateAiVisualizationWorkflowCorrelation, type OpenAiImageUsage } from '../server/aiUsage.js'
import { findMyDoorLeadDeliveryBlocked, findMyDoorSafeModeEnabled, safeImageDelayMs } from '../server/findMyDoorSafeModeFlag.js'
import { safeHouseVisualization } from '../server/findMyDoorSafeImage.js'

type ApiRequest = { method?: string; body?: unknown; headers?: Record<string, string | string[] | undefined> }
type ApiResponse = { status: (code: number) => ApiResponse; json: (body: unknown) => void; setHeader: (name: string, value: string) => void }
type OpenAiResult = { data?: Array<{ b64_json?: string }>; error?: { code?: string; type?: string; message?: string }; usage?: OpenAiImageUsage }
type GeneratedVisualization = { image: string; requestId: string; completionToken: string }
const inFlight = new Map<string, Promise<GeneratedVisualization>>()
const OPENAI_TIMEOUT_MS = 140_000
const SERVERLESS_BUDGET_MS = 165_000

function technicalError(error: unknown) {
  if (!(error instanceof Error)) return { value: String(error) }
  const cause = error.cause instanceof Error ? { name: error.cause.name, message: error.cause.message, stack: error.cause.stack } : error.cause ? { value: String(error.cause) } : undefined
  return { name: error.name, message: error.message, stack: error.stack, cause }
}

function uploadMetadata(value: unknown) {
  const source = objectValue(value)
  if (!source) return undefined
  const mimeType = typeof source.mimeType === 'string' && /^image\/[a-z0-9.+-]{1,32}$/i.test(source.mimeType) ? source.mimeType : undefined
  const format = typeof source.format === 'string' && /^(jpeg|png|webp|avif|heif|unknown)$/.test(source.format) ? source.format : undefined
  const byteSize = typeof source.byteSize === 'number' && Number.isFinite(source.byteSize) && source.byteSize >= 0 ? Math.round(source.byteSize) : undefined
  const width = typeof source.width === 'number' && Number.isFinite(source.width) && source.width > 0 ? Math.round(source.width) : undefined
  const height = typeof source.height === 'number' && Number.isFinite(source.height) && source.height > 0 ? Math.round(source.height) : undefined
  return { mimeType, format, byteSize, width, height }
}

function originalImageDiagnostic(value: unknown, decoded: { declaredMimeType: string; format: string; width: number; height: number; orientation: number; byteSize: number }) {
  const browser = uploadMetadata(value)
  return {
    format: browser?.format && browser.format !== 'unknown' ? browser.format : decoded.format,
    width: browser?.width ?? decoded.width,
    height: browser?.height ?? decoded.height,
    byteSize: browser?.byteSize ?? decoded.byteSize,
    orientation: decoded.orientation,
    declaredMimeType: browser?.mimeType ?? decoded.declaredMimeType,
    serverDecodedWorkingFormat: decoded.format,
  }
}

function withServerlessDeadline<T>(operation: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new AiGenerationError('SERVERLESS_TIMEOUT', 'The server ran out of time while creating the visualization.', 504)), SERVERLESS_BUDGET_MS)
  })
  return Promise.race([operation, deadline]).finally(() => { if (timer) clearTimeout(timer) })
}

const safeProviderRequestId = (value: string | null) => value && /^req_[a-zA-Z0-9_-]{1,120}$/.test(value) ? value : null

async function generate(source: Record<string, unknown>, apiKey: string, requestId: string, completionToken: string, apiStartedAt: number, workflowRequestId: string | null): Promise<GeneratedVisualization> {
  const startedAt = Date.now()
  const corners = optionalCorners(source.corners)
  const fitContext = entranceFitContext(source.entranceDetection, source.fitStrategy)
  const product = resolveAiProduct(source.configuration, source.jambFinishId, source.glassFrameFinishId)
  const prepared = await prepareHouseAndMask(source.photo, corners)
  const configuredReferences = source.productReference ? await prepareConfiguredProductReferences(source.productReference) : null
  const intendedReferenceCount = configuredReferences?.length ?? product.references.length
  console.info('[ai-visualizer:image-prepared]', { request_id: requestId, original_image: originalImageDiagnostic(source.uploadMetadata, prepared.original), normalized_ai_input: prepared.normalized, placement_mode: corners ? 'user-corners' : 'automatic', product_reference_mode: configuredReferences ? 'flattened-configured-render' : 'catalog-fallback', product_reference_count: intendedReferenceCount })
  const form = new FormData()
  form.append('model', AI_MODEL)
  form.append('image[]', new Blob([new Uint8Array(prepared.photo)], { type: 'image/webp' }), 'house.webp')
  if (prepared.mask) form.append('mask', new Blob([new Uint8Array(prepared.mask)], { type: 'image/webp' }), 'doorway-mask.webp')
  const labels: string[] = []
  const referenceSizes: number[] = []
  if (configuredReferences) {
    for (const reference of configuredReferences) {
      labels.push(reference.label)
      referenceSizes.push(reference.bytes.length)
      form.append('image[]', new Blob([new Uint8Array(reference.bytes)], { type: 'image/png' }), `reference-${labels.length}.png`)
    }
  } else for (const reference of product.references) {
    try {
      const bytes = await loadAiReference(reference.paths)
      labels.push(reference.label)
      referenceSizes.push(bytes.length)
      form.append('image[]', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), `reference-${labels.length}.png`)
    } catch (error) {
      throw new AiGenerationError('REFERENCE_IMAGE_FAILED', `Product reference failed to load: ${reference.label}`, 500, { cause: error })
    }
  }
  const prompt = aiPrompt(product.snapshot, corners, labels, fitContext)
  form.append('prompt', prompt)
  form.append('n', '1')
  form.append('size', 'auto')
  form.append('quality', AI_QUALITY)
  form.append('output_format', 'jpeg')
  form.append('output_compression', '100')
  const approximateRequestBytes = prepared.photo.length + (prepared.mask?.length ?? 0) + referenceSizes.reduce((sum, size) => sum + size, 0) + Buffer.byteLength(prompt)
  const multipartBytes = (await new Response(form).blob()).size
  console.info('[ai-visualizer:payload-components]', { request_id: requestId, house: { ...prepared.normalized, mime: 'image/webp' }, mask_bytes: prepared.mask?.length ?? 0, references: configuredReferences?.map(reference => ({ label: reference.label, width: reference.width, height: reference.height, mime: 'image/png', bytes: reference.bytes.length })) ?? referenceSizes.map(bytes => ({ bytes })), customer_image_count: 1, reference_image_count: labels.length, approximate_image_and_prompt_bytes: approximateRequestBytes, multipart_bytes: multipartBytes, preparation_ms: Date.now() - startedAt })
  console.info('[ai-visualizer:request]', { request_id: requestId, original_image: originalImageDiagnostic(source.uploadMetadata, prepared.original), normalized_ai_input: prepared.normalized, placement_mode: corners ? 'user-corners' : 'automatic', product_reference_mode: configuredReferences ? 'flattened-configured-render' : 'catalog-fallback', product_reference_count: labels.length, product_reference_bytes: referenceSizes, approximate_request_bytes: approximateRequestBytes })

  let upstream: Response
  const openAiStartedAt = Date.now()
  const writeUsage = async (status: 'succeeded' | 'failed', errorCode: string | null, usageValue: unknown, providerRequestId: string | null) => {
    const usage = normalizeImageUsage(usageValue)
    await recordAiGenerationUsage({
      completedAt: new Date().toISOString(), status, model: AI_MODEL, quality: AI_QUALITY,
      outputSize: 'auto', outputFormat: 'jpeg', usage,
      estimatedCostUsd: estimateImageGenerationCost(AI_MODEL, usage),
      openAiGenerationDurationMs: Date.now() - openAiStartedAt,
      totalApiDurationMs: Date.now() - apiStartedAt,
      requestId, providerRequestId, workflowRequestId, errorCode,
      environment: aiUsageEnvironment(),
      completionTokenHash: status === 'succeeded' ? createHash('sha256').update(completionToken).digest('hex') : null,
    })
  }
  try {
    upstream = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: form, signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS) })
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
    const internalCategory = timedOut ? 'provider_timeout' : 'provider_network_failure'
    await writeUsage('failed', internalCategory, null, null)
    if (timedOut) throw new AiGenerationError('AI_GENERATION_TIMEOUT', 'AI generation timed out.', 504, { cause: error, internalCategory })
    throw new AiGenerationError('OPENAI_REQUEST_REJECTED', 'AI generation provider request failed.', 502, { cause: error, internalCategory })
  }
  const upstreamRequestId = safeProviderRequestId(upstream.headers.get('x-request-id'))
  const result = await upstream.json().catch(() => null) as OpenAiResult | null
  const upstreamError = result?.error
  if (!upstream.ok) {
    console.error('[ai-visualizer:openai]', { request_id: requestId, openai_request_id: upstreamRequestId, status: upstream.status, code: upstreamError?.code, type: upstreamError?.type, message: upstreamError?.message, duration_ms: Date.now() - startedAt })
    const internalCategory = safeProviderFailureCategory(upstreamError?.code, upstream.status, upstreamError?.type)
    const publicCode = publicAiErrorCode(internalCategory, 'image_generation')
    const errorCode: AiErrorCode = publicCode === 'AI_BUSY' ? 'OPENAI_RATE_LIMITED' : publicCode === 'AI_TEMPORARILY_UNAVAILABLE' ? 'SERVER_CONFIGURATION_ERROR' : 'OPENAI_REQUEST_REJECTED'
    await writeUsage('failed', internalCategory, result?.usage, upstreamRequestId)
    throw new AiGenerationError(errorCode, 'Provider rejected image generation.', publicCode === 'AI_BUSY' ? 429 : publicCode === 'AI_TEMPORARILY_UNAVAILABLE' ? 503 : upstream.status >= 500 ? 502 : 422, { internalCategory })
  }
  const image = result?.data?.[0]?.b64_json
  if (!image) { await writeUsage('failed', 'NO_GENERATED_IMAGE', result?.usage, upstreamRequestId); throw new AiGenerationError('NO_GENERATED_IMAGE', 'The AI service completed without returning an image. Please try again.', 502) }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(image)) { await writeUsage('failed', 'NO_GENERATED_IMAGE', result?.usage, upstreamRequestId); throw new AiGenerationError('NO_GENERATED_IMAGE', 'The generated image could not be read. Please try again.', 502) }
  if (image.length > 4 * 1024 * 1024) { await writeUsage('failed', 'generated_payload_too_large', result?.usage, upstreamRequestId); throw new AiGenerationError('PAYLOAD_TOO_LARGE', 'Generated visualization exceeded the response budget.', 502, { internalCategory: 'generated_payload_too_large' }) }
  await writeUsage('succeeded', null, result?.usage, upstreamRequestId)
  console.info('[ai-visualizer:success]', { request_id: requestId, openai_request_id: upstreamRequestId, generation_duration_ms: Date.now() - startedAt, output_base64_bytes: image.length })
  return { image: `data:image/jpeg;base64,${image}`, requestId, completionToken }
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  const requestId = randomUUID()
  const startedAt = Date.now()
  let workflowRequestId: string | null = null
  response.setHeader('Content-Type', 'application/json')
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('X-Request-Id', requestId)
  if (findMyDoorSafeModeEnabled()) response.setHeader('X-Find-My-Door-Safe-Mode', '1')
  else if (findMyDoorLeadDeliveryBlocked()) response.setHeader('X-Find-My-Door-Leads', 'blocked')
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    response.status(405).json(publicAiFailure('INVALID_REQUEST', 'application_infrastructure', requestId))
    return
  }
  try {
    if (findMyDoorSafeModeEnabled()) {
      const delay = safeImageDelayMs()
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
      response.setHeader('X-Find-My-Door-Safe-Mode', '1')
      response.status(200).json({ image: await safeHouseVisualization(), request_id: requestId, completion_token: 'safe-mode', safeMode: true })
      return
    }
    const serialized = typeof request.body === 'string' ? request.body : JSON.stringify(request.body ?? null)
    const headerBytes = Number(request.headers?.['content-length'] ?? 0)
    const bodyBytes = Buffer.byteLength(serialized)
    if (headerBytes > AI_MAX_REQUEST_BYTES || bodyBytes > AI_MAX_REQUEST_BYTES) {
      let parts: Record<string, unknown> = {}
      try {
        const rejected = JSON.parse(serialized)
        const stats = (value: unknown) => typeof value === 'string' ? { data_url_bytes: Buffer.byteLength(value), base64_characters: value.length - value.indexOf(',') - 1, mime: value.slice(5, value.indexOf(';')) } : undefined
        parts = { photo: stats(rejected.photo), product_reference: stats(rejected.productReference), configuration_bytes: Buffer.byteLength(JSON.stringify(rejected.configuration ?? null)), original: uploadMetadata(rejected.uploadMetadata) }
      } catch { /* Do not log malformed request contents. */ }
      console.warn('[ai-visualizer:payload-rejected]', { request_id: requestId, rejecting_layer: 'api-json-body-budget', header_bytes: headerBytes, body_bytes: bodyBytes, limit_bytes: AI_MAX_REQUEST_BYTES, ...parts })
      throw new AiInputError('PAYLOAD_TOO_LARGE', 'The AI request is too large. Please choose a smaller photo.', 413)
    }
    let source: Record<string, unknown> | null
    try { source = objectValue(JSON.parse(serialized)) } catch { source = null }
    if (!source) throw new AiInputError('INVALID_REQUEST', 'The visualization request is invalid.')
    const nestedWorkflowRequestId = typeof objectValue(source.entranceDetection)?.telemetryRequestId === 'string'
      ? String(objectValue(source.entranceDetection)?.telemetryRequestId)
      : null
    const nestedCompletionToken = typeof objectValue(source.entranceDetection)?.telemetryCompletionToken === 'string'
      ? String(objectValue(source.entranceDetection)?.telemetryCompletionToken)
      : null
    const explicitWorkflowRequestId = typeof source.workflow_request_id === 'string' ? source.workflow_request_id : null
    const explicitCompletionToken = typeof source.workflow_completion_token === 'string' ? source.workflow_completion_token : null
    const candidateWorkflowRequestId = explicitWorkflowRequestId ?? nestedWorkflowRequestId
    const candidateCompletionToken = explicitCompletionToken ?? nestedCompletionToken
    const correlationSourcesAgree = !explicitWorkflowRequestId || !nestedWorkflowRequestId || explicitWorkflowRequestId === nestedWorkflowRequestId
    const tokensAgree = !explicitCompletionToken || !nestedCompletionToken || explicitCompletionToken === nestedCompletionToken
    if (candidateWorkflowRequestId && candidateCompletionToken && correlationSourcesAgree && tokensAgree) {
      workflowRequestId = await validateAiVisualizationWorkflowCorrelation(candidateWorkflowRequestId, candidateCompletionToken)
        ? candidateWorkflowRequestId
        : null
    }
    if (!workflowRequestId) {
      console.warn('[ai-visualizer:workflow-correlation-missing]', {
        request_id: requestId,
        reason: !candidateWorkflowRequestId || !candidateCompletionToken ? 'metadata_missing' : !correlationSourcesAgree || !tokensAgree ? 'metadata_mismatch' : 'validation_rejected',
      })
    }
    const suppliedCorners = optionalCorners(source.corners)
    const product = resolveAiProduct(source.configuration, source.jambFinishId, source.glassFrameFinishId)
    console.info('[ai-visualizer:received]', { request_id: requestId, uploaded_image: uploadMetadata(source.uploadMetadata), placement_mode: suppliedCorners ? 'user-corners' : 'automatic', product_reference_count: product.references.length, browser_request_bytes: Buffer.byteLength(serialized) })
    if (!source.photo) throw new AiInputError('INVALID_IMAGE_INPUT', 'Your house photo is missing.')
    const apiKey = process.env.OPENAI_API_KEY
    if (!apiKey) throw new AiGenerationError('SERVER_CONFIGURATION_ERROR', 'AI visualization is temporarily unavailable. Manual mode is still available.', 503)
    const key = createHash('sha256').update(serialized).digest('hex')
    let pending = inFlight.get(key)
    if (!pending) {
      pending = generate(source, apiKey, requestId, randomUUID(), startedAt, workflowRequestId)
      inFlight.set(key, pending)
      void pending.finally(() => { if (inFlight.get(key) === pending) inFlight.delete(key) }).catch(() => {})
    }
    const generated = await withServerlessDeadline(pending)
    if (workflowRequestId) {
      const completed = await completeAiVisualizationWorkflow({
        workflowRequestId,
        status: 'succeeded',
        generationRequestId: generated.requestId,
      })
      if (!completed) console.warn('[ai-visualizer:workflow-completion-rejected]', { request_id: generated.requestId, workflow_request_id: workflowRequestId, status: 'succeeded' })
    }
    response.status(200).json({ image: generated.image, request_id: generated.requestId, completion_token: generated.completionToken })
  } catch (error) {
    const duration = Date.now() - startedAt
    const errorCode = error instanceof AiInputError || error instanceof AiGenerationError ? error.code : 'UNKNOWN_ERROR'
    const internalCategory = error instanceof AiInputError || error instanceof AiGenerationError ? error.internalCategory : 'UNKNOWN_ERROR'
    const failureStage = ['SERVER_CONFIGURATION_ERROR', 'REFERENCE_IMAGE_FAILED', 'INVALID_REQUEST', 'UNKNOWN_ERROR'].includes(errorCode)
      ? 'application_infrastructure'
      : errorCode === 'INVALID_IMAGE_INPUT' || errorCode === 'IMAGE_DECODE_FAILED' || (errorCode === 'PAYLOAD_TOO_LARGE' && internalCategory === 'PAYLOAD_TOO_LARGE')
        ? 'entrance_analysis'
        : 'image_generation'
    if (workflowRequestId) await completeAiVisualizationWorkflow({
      workflowRequestId,
      status: 'failed',
      failureStage,
      failureCategory: internalCategory,
      generationRequestId: requestId,
    })
    if (error instanceof AiInputError || error instanceof AiGenerationError) {
      console.error('[ai-visualizer:failure]', { request_id: requestId, error_code: error.code, internal_category: internalCategory, duration_ms: duration, technical_error: technicalError(error) })
      response.status(error.status).json(publicAiFailure(internalCategory, failureStage, requestId))
      return
    }
    console.error('[ai-visualizer:failure]', { request_id: requestId, error_code: 'UNKNOWN_ERROR', duration_ms: duration, technical_error: technicalError(error) })
    response.status(500).json(publicAiFailure('UNKNOWN_ERROR', 'application_infrastructure', requestId))
  }
}
