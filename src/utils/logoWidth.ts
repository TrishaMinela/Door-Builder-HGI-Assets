/**
 * Optional dealer logo widths, shared by the Portal draft preview and the live Door Builder.
 * Keep this file identical in both repos (src/utils/logoWidth.ts), next to src/styles/logoWidth.css.
 *
 * A saved width is the CSS width in px for one logo in one location (header, hero, or footer).
 * It is the same number on every screen, from 16 to 720. A narrow column shrinks it with
 * max-width: 100% (logoWidth.css) so the row never overflows. Null means automatic: the size
 * each location shows today, untouched.
 * The logo keeps its aspect ratio (height: auto, object-fit: contain). It is never stretched,
 * and the page does not draw it wider than the file's own pixel width.
 */

export type LogoWidthArea = 'header' | 'hero' | 'footer'

export const LOGO_WIDTH_LIMITS = { min: 16, max: 720 } as const

/**
 * Desktop size of each location when no width is saved. These limits are only the automatic
 * size. A saved width is not clipped to this box.
 */
export const LOGO_BOX: Record<LogoWidthArea, { single: { width: number; height: number }; pair: { width: number; height: number } }> = {
  header: { single: { width: 330, height: 72 }, pair: { width: 320, height: 72 } },
  hero: { single: { width: 560, height: 165 }, pair: { width: 294, height: 140 } },
  footer: { single: { width: 220, height: 56 }, pair: { width: 160, height: 48 } },
}

/** Smallest slider value offered for a location. */
export const LOGO_WIDTH_SLIDER_MIN: Record<LogoWidthArea, number> = { header: 40, hero: 60, footer: 40 }

/** A stored width, or null when it is missing, not a whole number, or out of range. */
export function normalizeLogoWidth(value: unknown): number | null {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  if (typeof number !== 'number' || !Number.isFinite(number)) return null
  const rounded = Math.round(number)
  if (rounded < LOGO_WIDTH_LIMITS.min || rounded > LOGO_WIDTH_LIMITS.max) return null
  return rounded
}

export type LogoNaturalSize = { width: number; height: number }

function box(area: LogoWidthArea, pair: boolean) {
  return pair ? LOGO_BOX[area].pair : LOGO_BOX[area].single
}

/**
 * Widest width the slider may offer. The location box no longer caps it.
 * Never wider than the file: enlarging a small logo only blurs it.
 */
export function largestLogoWidth(_area: LogoWidthArea, _pair: boolean, natural: LogoNaturalSize | null): number {
  if (!natural || natural.width <= 0 || natural.height <= 0) return LOGO_WIDTH_LIMITS.max
  return Math.max(LOGO_WIDTH_LIMITS.min, Math.min(LOGO_WIDTH_LIMITS.max, natural.width))
}

/** Slider range for a logo in a location. */
export function logoWidthRange(area: LogoWidthArea, pair: boolean, natural: LogoNaturalSize | null) {
  const max = largestLogoWidth(area, pair, natural)
  const min = Math.min(LOGO_WIDTH_SLIDER_MIN[area], max)
  return { min, max }
}

/** The automatic desktop width shown today when no width is saved (the file is never enlarged). */
export function automaticLogoWidth(area: LogoWidthArea, pair: boolean, natural: LogoNaturalSize | null): number | null {
  if (!natural || natural.width <= 0 || natural.height <= 0) return null
  const limit = box(area, pair)
  const fit = Math.min(1, limit.width / natural.width, limit.height / natural.height)
  return Math.round(natural.width * fit)
}

/** Keep a width inside the slider range for this logo and location. */
export function clampLogoWidth(value: number, area: LogoWidthArea, pair: boolean, natural: LogoNaturalSize | null): number {
  const { min, max } = logoWidthRange(area, pair, natural)
  return Math.min(max, Math.max(min, Math.round(value)))
}

export type LogoWidthAttributes = {
  'data-logo-area': LogoWidthArea
  'data-logo-width': string
  style: Record<string, string>
}

/** Attributes for a logo <img>. Null (automatic) returns nothing, so today's CSS applies unchanged. */
export function logoWidthAttributes(area: LogoWidthArea, width: number | null | undefined): LogoWidthAttributes | Record<string, never> {
  const safe = normalizeLogoWidth(width)
  if (safe == null) return {}
  return { 'data-logo-area': area, 'data-logo-width': String(safe), style: { '--logo-w': `${safe}px` } }
}

/**
 * Saved widths are not scaled down at breakpoints. Narrow screens use max-width: 100%
 * on the column instead, so a 480px logo stays 480px wherever the column is at least that wide.
 */
export function logoWidthScale(_area: LogoWidthArea, _pair: boolean, _viewport: number): number {
  return 1
}

/** Width the CSS asks for. The column may still shrink it with max-width: 100%. */
export function scaledLogoWidth(width: number, area: LogoWidthArea, pair: boolean, viewport: number): number {
  return width * logoWidthScale(area, pair, viewport)
}
