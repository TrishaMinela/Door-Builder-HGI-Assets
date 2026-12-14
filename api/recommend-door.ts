import { randomUUID } from 'node:crypto'
import { AiInputError, objectValue, prepareHouseAndMask } from '../server/aiImagePreprocessing.js'
import { AI_MAX_REQUEST_BYTES } from '../src/features/home-visualizer/aiImagePreparation.js'
import { assembleRecommendations } from '../src/features/find-my-door/assembleRecommendations.js'
import { decideStructure, type EntranceAnalysis } from '../src/features/find-my-door/entranceStructure.js'
import { LIGHT_CHOICES, STYLE_CHOICES, type LightPreference, type StyleMood } from '../src/features/find-my-door/types.js'
import { allowFindMyDoorAnalysis } from '../server/findMyDoorAnalysisLimit.js'
import { findMyDoorSafeModeEnabled, safeEntranceAnalysis } from '../server/findMyDoorSafeMode.js'
import { findMyDoorLeadDeliveryBlocked } from '../server/findMyDoorSafeModeFlag.js'

type ApiRequest = { method?: string; body?: unknown; headers?: Record<string, string | string[] | undefined> }
type ApiResponse = { status: (code: number) => ApiResponse; json: (body: unknown) => void; setHeader: (name: string, value: string) => void }

const MODEL = process.env.OPENAI_DOOR_RECOMMENDATION_MODEL || process.env.OPENAI_ENTRANCE_DETECTION_MODEL || 'gpt-5.4-mini'
const moods = new Set<StyleMood>(STYLE_CHOICES.map((choice) => choice.id))
const lights = new Set<LightPreference>(LIGHT_CHOICES.map((choice) => choice.id))
const counts = new Set(['single', 'double', 'unknown'])
const sidelights = new Set(['none', 'left', 'right', 'both', 'unknown'])
const shapes = new Set(['rectangular', 'arched', 'unknown'])

// Compatible results prefer minItems: 3 visually distinct doors. Hardware finish and door swing do not make a door different.
const schema = {
  type: 'object', additionalProperties: false,
  properties: {
    photoUsable: { type: 'boolean' },
    confidence: { type: 'number' },
    doorStructure: { type: 'string', enum: ['single', 'double', 'unknown'] },
    sidelites: { type: 'string', enum: ['none', 'left', 'right', 'both', 'unknown'] },
    transom: { type: ['boolean', 'null'] },
    shape: { type: 'string', enum: ['rectangular', 'arched', 'unknown'] },
    architecture: { type: 'string' },
    siding: { type: 'string' },
    trim: { type: 'string' },
    existingDoor: { type: 'string' },
    summary: { type: 'string' },
  },
  required: ['photoUsable', 'confidence', 'doorStructure', 'sidelites', 'transom', 'shape', 'architecture', 'siding', 'trim', 'existingDoor', 'summary'],
} as const

function text(value: unknown, max = 80) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''
}

function outputText(result: Record<string, unknown>) {
  const output = Array.isArray(result.output) ? result.output : []
  for (const item of output) {
    const contents = objectValue(item)?.content
    if (!Array.isArray(contents)) continue
    for (const content of contents) {
      const value = objectValue(content)?.text
      if (typeof value === 'string') return value
    }
  }
  return ''
}

function choice<T extends string>(value: unknown, allowed: Set<string>, fallback: T) {
  const cleaned = text(value, 20)
  return allowed.has(cleaned) ? cleaned as T : fallback
}

function analysisFromModel(source: Record<string, unknown> | null): EntranceAnalysis {
  const confidence = typeof source?.confidence === 'number' && Number.isFinite(source.confidence) ? Math.max(0, Math.min(1, source.confidence)) : 0
  return {
    photoUsable: source?.photoUsable !== false,
    confidence,
    doorStructure: choice(source?.doorStructure, counts, 'unknown'),
    sidelites: choice(source?.sidelites, sidelights, 'unknown'),
    transom: typeof source?.transom === 'boolean' ? source.transom : null,
    shape: choice(source?.shape, shapes, 'unknown'),
    architecture: text(source?.architecture),
    siding: text(source?.siding),
    trim: text(source?.trim),
    existingDoor: text(source?.existingDoor, 120),
    summary: text(source?.summary, 240),
  }
}

function unreadAnalysis(): EntranceAnalysis {
  return { photoUsable: true, confidence: 0, doorStructure: 'unknown', sidelites: 'unknown', transom: null, shape: 'unknown', architecture: '', siding: '', trim: '', existingDoor: '', summary: 'We couldn’t read that photo clearly.' }
}

function analysisResponse(analysis: EntranceAnalysis, mood: string, light: string) {
  const decision = decideStructure(analysis)
  const recommendations = decision.status === 'ready' && moods.has(mood as StyleMood) && lights.has(light as LightPreference)
    ? assembleRecommendations({ mood: mood as StyleMood, light: light as LightPreference, house: decision.house, structure: decision.structure }).map((item) => ({ id: item.id, finishId: item.finish.id, reason: item.reason }))
    : undefined
  return {
    photoRead: decision.status === 'ready',
    analysis,
    house: decision.status === 'ready' ? decision.house : { architecture: analysis.architecture, siding: analysis.siding, trim: analysis.trim, opening: 'unknown' as const },
    ...(recommendations ? { recommendations } : {}),
  }
}

function respond(response: ApiResponse, status: number, body: unknown) {
  response.status(status).json(body)
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  const requestId = randomUUID()
  response.setHeader('Content-Type', 'application/json')
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('X-Request-Id', requestId)
  if (findMyDoorSafeModeEnabled()) response.setHeader('X-Find-My-Door-Safe-Mode', '1')
  else if (findMyDoorLeadDeliveryBlocked()) response.setHeader('X-Find-My-Door-Leads', 'blocked')
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    respond(response, 405, { error: 'Method not allowed.' })
    return
  }
  try {
    const serialized = typeof request.body === 'string' ? request.body : JSON.stringify(request.body ?? null)
    if (Buffer.byteLength(serialized) > AI_MAX_REQUEST_BYTES) {
      respond(response, 413, { error: 'That photo is too large. Please choose a smaller one.' })
      return
    }
    const source = objectValue(JSON.parse(serialized))
    const mood = text(source?.mood, 20)
    const light = text(source?.light, 20)
    const moodSet = Boolean(mood)
    const lightSet = Boolean(light)
    if (!source || typeof source.photo !== 'string' || moodSet !== lightSet || (moodSet && !moods.has(mood as StyleMood)) || (lightSet && !lights.has(light as LightPreference))) {
      respond(response, 400, { error: 'Choose a style and a light preference, then try the photo again.' })
      return
    }
    if (findMyDoorSafeModeEnabled()) {
      response.setHeader('X-Find-My-Door-Safe-Mode', '1')
      respond(response, 200, { ...analysisResponse(safeEntranceAnalysis(), mood, light), safeMode: true, request_id: requestId })
      return
    }
    const forwarded = request.headers?.['x-vercel-forwarded-for']
    const ip = Array.isArray(forwarded) ? forwarded[0] ?? '' : forwarded ?? ''
    if (!allowFindMyDoorAnalysis(ip)) {
      respond(response, 429, { error: 'Please wait a few minutes and try that photo again.', request_id: requestId })
      return
    }
    const prepared = await prepareHouseAndMask(source.photo, null)
    const apiKey = process.env.OPENAI_API_KEY
    if (!apiKey) {
      respond(response, 200, { ...analysisResponse(unreadAnalysis(), mood, light), request_id: requestId })
      return
    }
    let upstream: Response
    try {
      upstream = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(45_000),
        body: JSON.stringify({
          model: MODEL,
          store: false,
          input: [{ role: 'user', content: [
            { type: 'input_text', text: [
              'Describe the existing front entrance in this house photo. Do not recommend a product.',
              'doorStructure is single or double from the main door slabs. sidelites is none, left, right, or both, viewed from outside. A sidelite is a glazed panel in the same door assembly. A nearby house window is not a sidelite, even if it flanks the door.',
              'transom is true only for a glazed panel directly above the door. shape is rectangular or arched. Use unknown or null when that part is unclear. confidence is 0 to 1 for the whole reading.',
              'architecture, siding, trim, and existingDoor are short descriptions of what you can see. summary is one sentence. Set photoUsable to false only when the image is not a house entrance.',
              'Hardware finish and door swing do not make a door different.',
            ].join('\n') },
            { type: 'input_image', image_url: `data:image/webp;base64,${prepared.photo.toString('base64')}`, detail: 'high' },
          ] }],
          text: { format: { type: 'json_schema', name: 'entrance_analysis', strict: true, schema } },
        }),
      })
    } catch (error) {
      console.error('[find-my-door:provider]', { request_id: requestId, timeout: error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError') })
      respond(response, 200, { ...analysisResponse(unreadAnalysis(), mood, light), request_id: requestId })
      return
    }
    const result = await upstream.json().catch(() => null) as Record<string, unknown> | null
    if (!upstream.ok || !result) {
      console.error('[find-my-door:provider-status]', { request_id: requestId, status: upstream.status })
      respond(response, 200, { ...analysisResponse(unreadAnalysis(), mood, light), request_id: requestId })
      return
    }
    let parsed: Record<string, unknown> | null = null
    try { parsed = objectValue(JSON.parse(outputText(result))) } catch { parsed = null }
    const analysis = analysisFromModel(parsed)
    if (parsed?.photoUsable === false) {
      respond(response, 422, { error: 'We couldn’t find a front door in that photo. Try a daylight photo with the whole entry in the frame.', request_id: requestId })
      return
    }
    respond(response, 200, { ...analysisResponse(parsed ? analysis : unreadAnalysis(), mood, light), request_id: requestId })
  } catch (error) {
    const status = error instanceof AiInputError ? error.status : 400
    const message = error instanceof AiInputError && status === 413
      ? 'That photo is too large. Please choose a smaller one.'
      : 'We couldn’t read that photo. Please try another one with the whole front door visible.'
    respond(response, status === 413 ? 413 : 400, { error: message, request_id: requestId })
  }
}
