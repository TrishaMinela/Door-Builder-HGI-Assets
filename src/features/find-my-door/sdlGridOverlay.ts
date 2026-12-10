import type { GridPattern } from '../../types'

const GRID_PATTERN_CODE: Partial<Record<GridPattern, string>> = {
  '4 Lite': '4L', '6 Lite': '6L', '8 Lite': '8L', '12 Lite': '12L', '15 Lite': '15L',
}

// Only tokens that exist as internal-grid artwork. A missing file leaves the snapshot unfinished.
const GRID_TOKENS_ON_FILE: Record<string, readonly string[]> = {
  S: ['2L', '4L', '9L'],
  F: ['4L', '6L', '8L', '10L', '12L', '15L'],
  F48: ['3L', '4L', '6L', '8L', '12L'],
  F482: ['3L', '4L', '6L', '8L', '12L'],
}

/** The white grid file the Builder uses for an SDL pattern. Null when that pattern has no artwork. */
export function sdlOverlay(code: string, pattern: GridPattern) {
  const token = GRID_PATTERN_CODE[pattern]
  const available = GRID_TOKENS_ON_FILE[code]
  if (!token || !available?.includes(token)) return null
  if (code === 'F48' || code === 'F482') return `/assets/hgi-assets/Glass/F48/INTERNAL GRIDS/F48INT${token}WH.webp`
  if (code === 'F') return `/assets/hgi-assets/Glass/F/INTERNAL GRIDS/FINT${token}WH.webp`
  if (code === 'S') return `/assets/hgi-assets/Glass/S/INTERNAL GRIDS/SINT${token}WH.webp`
  return null
}
