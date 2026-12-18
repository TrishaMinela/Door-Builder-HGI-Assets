import type { GridColor, GridPattern } from '../types.js'
import { glassOptions } from './glassOptions.js'
import type { SideliteGlassCategory, SideliteGlassOption } from './fslGlass.js'
import { s2slStyleRules } from './s2slGlass.js'
import { isApprovedPrivacyGlassName } from './privacyGlass.js'

export const cr14slGlassOptions: SideliteGlassOption[] = glassOptions
  .filter((option) => Boolean(option.overlaysByDoorStyle.CR14))
  .map((option) => ({
    id: option.id,
    name: option.name,
    category: (option.id === 'clear' ? 'clear' : isApprovedPrivacyGlassName(option.name) ? 'privacy' : 'decorative') as SideliteGlassCategory,
    asset: option.overlaysByDoorStyle.CR14,
  }))

const categories = [
  { id: 'clear', name: 'Clear Glass', image: '/assets/glass/thumbnails/Clear-option.webp' },
  { id: 'decorative', name: 'Decorative Glass', image: '/assets/glass/thumbnails/Decorative.webp' },
  { id: 'privacy', name: 'Privacy Glass', image: '/assets/glass/thumbnails/Privacy.webp' },
] as const

export const cr14slGlassCategories = categories.filter((category) => cr14slGlassOptions.some((option) => option.category === category.id))
export const cr14slStyleRules = s2slStyleRules
export const cr14slGridAsset = (_pattern: GridPattern, _color: GridColor) => {
  void _pattern
  void _color
  return ''
}
