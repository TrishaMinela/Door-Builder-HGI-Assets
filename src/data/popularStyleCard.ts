import { doorStyles, finishes, glassOptions, hardwareOptions } from './options'
import { resolveDoorProduct } from './productCatalog'
import { sdlOverlay } from '../features/find-my-door/sdlGridOverlay'
import type { PopularStyle } from './popularStyles'
import type { DoorConfiguration, Finish, GlassOption, HardwareOption } from '../types'

export type PopularStyleCardAssets = {
  id: string
  doorCode: string
  finish: Finish
  hardware: HardwareOption
  /** Glass passed to the renderer. An SDL pattern already replaces the catalog default overlay. */
  glass: GlassOption | null
  /** The overlay file the card will paint. Null when the door has no glass. */
  glassOverlay: string | null
  configuration: DoorConfiguration
}

const swing = { id: 'LHI' as const, name: 'Left Hand Inswing', image: '' }

/** Resolve one popular preset the way the card renderer should paint it. */
export function resolvePopularStyleCard(preset: PopularStyle): PopularStyleCardAssets {
  const draft = preset.configuration
  const style = doorStyles.find((item) => item.id === draft.styleId)
  const finish = finishes.find((item) => item.id === (draft.selectedFinishType === 'stain' ? draft.selectedStain : draft.selectedPaint))
  const hardware = hardwareOptions.find((item) => item.id === draft.hardwareId)
  const catalogGlass = draft.glassId ? glassOptions.find((item) => item.id === draft.glassId) ?? null : null
  if (!style || !finish || !hardware || (draft.glassId && !catalogGlass)) throw new Error(`Popular style ${preset.id} does not resolve.`)
  const product = resolveDoorProduct(style, finish, draft.grainId || undefined, draft.doorLineId)
  const doorCode = product.styleCodes.find((code) => catalogGlass?.overlaysByDoorStyle[code]) ?? product.styleCodes[0] ?? style.code
  const patternOverlay = draft.gridPathId === 'sdl' && draft.gridPattern
    ? sdlOverlay(doorCode, draft.gridPattern)
    : null
  const glass = catalogGlass && patternOverlay
    ? { ...catalogGlass, overlaysByDoorStyle: { ...catalogGlass.overlaysByDoorStyle, [doorCode]: patternOverlay } }
    : catalogGlass
  const glassOverlay = glass ? glass.overlaysByDoorStyle[doorCode] || null : null
  const configuration: DoorConfiguration = {
    doorConfigurationType: 'single',
    product,
    doorLine: draft.doorLineId,
    style,
    grain: draft.grainId || null,
    finish,
    glass,
    mainDoorGlass: glass,
    grid: draft.gridPathId === 'sdl' && draft.gridPattern
      ? { glassCoating: 'Low-E', gridLocation: 'SDL', gridPattern: draft.gridPattern }
      : null,
    hardware,
    doorSwing: swing,
    sidelites: 'none',
    jambType: 'timber',
    jambFinishType: finish.finishType,
    jambFinishColor: finish.name,
  }
  return { id: preset.id, doorCode, finish, hardware, glass, glassOverlay, configuration }
}
