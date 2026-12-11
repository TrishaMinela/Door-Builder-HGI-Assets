/** A one-pixel difference should not add bars. Larger differences keep the result's true shape. */
const ASPECT_TOLERANCE = 0.02

export function resultNeedsLetterbox(originalWidth: number, originalHeight: number, resultWidth: number, resultHeight: number) {
  if (originalWidth <= 0 || originalHeight <= 0 || resultWidth <= 0 || resultHeight <= 0) return false
  const original = originalWidth / originalHeight
  const result = resultWidth / resultHeight
  return Math.abs(original - result) / original > ASPECT_TOLERANCE
}
