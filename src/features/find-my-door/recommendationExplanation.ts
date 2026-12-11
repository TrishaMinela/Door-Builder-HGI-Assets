import { doorStyleCardName, doorStyleDisplayName } from '../../data/productDisplayNames.js'
import { hashSeed } from './recommendationVariety.js'
import type { ResolvedRecommendation } from './resolveRecommendation.js'
import type { HouseReading, LightPreference, StyleMood } from './types.js'

const STOP = new Set(['with', 'your', 'that', 'this', 'from', 'door', 'the', 'and', 'for'])

function pick<T>(choices: readonly T[], seed: number, salt: number) {
  const mixed = Math.imul(seed ^ salt, 16777619) >>> 0
  return choices[mixed % choices.length]
}

function facets(house: HouseReading) {
  const siding = house.siding.trim()
  const trim = house.trim.trim()
  return [
    siding,
    trim && !siding.toLowerCase().includes(trim.toLowerCase()) ? `${trim} trim` : '',
  ].filter(Boolean)
}

function architecture(house: HouseReading) {
  const value = house.architecture.trim()
  if (!value || /unknown|not sure|n\/a/i.test(value)) return ''
  return value
}

function tone(house: HouseReading): 'traditional' | 'craftsman' | 'modern' | 'farmhouse' | 'general' {
  const text = `${house.architecture} ${house.siding}`.toLowerCase()
  if (/farmhouse|country/.test(text)) return 'farmhouse'
  if (/craftsman|bungalow|prairie|arts/.test(text)) return 'craftsman'
  if (/modern|contemporary|mid-century|midcentury/.test(text)) return 'modern'
  if (/colonial|traditional|georgian|federal|victorian|tudor|cape|brick/.test(text)) return 'traditional'
  return 'general'
}

function isDark(name: string) {
  return /black|navy|iron|charcoal|forest|bronze|mahogany|espresso|walnut|cherry|brown|slate|graphite/i.test(name)
}

function spokenFinish(name: string) {
  return /^(white|black|navy)$/i.test(name) ? name.toLowerCase() : name
}

function sentence(text: string) {
  const trimmed = text.trim()
  return trimmed ? `${trimmed[0].toUpperCase()}${trimmed.slice(1)}` : trimmed
}

function isLight(name: string) {
  return /white|cream|ivory|eggshell|alabaster|linen|beige|wicker|wheat|pale|light/i.test(name)
}

function relation(finishName: string, finishType: string, houseFace: string): 'contrast' | 'harmony' | 'warmth' | 'plain' {
  if (finishType === 'stain') return 'warmth'
  if (!houseFace) return 'plain'
  const faceDark = isDark(houseFace)
  const faceLight = isLight(houseFace) || (/clapboard|siding/.test(houseFace) && !faceDark)
  if (isDark(finishName) && (faceLight || /white|cream|gray|grey|beige/.test(houseFace))) return 'contrast'
  if (isLight(finishName) && (faceLight || /white|cream/.test(houseFace))) return 'harmony'
  if (isDark(finishName) && faceDark) return 'harmony'
  if (isLight(finishName) && faceDark) return 'contrast'
  return 'plain'
}

function friendlyDoor(item: ResolvedRecommendation) {
  const style = item.configuration.style
  const described = `${style.code} ${doorStyleDisplayName(style)} ${doorStyleCardName(style)}`.toLowerCase()
  if (/craftsman|cr14/.test(described)) return 'craftsman door'
  if (/shaker/.test(described)) return 'shaker door'
  if (/plank/.test(described)) return 'plank door'
  if (/six panel|6 panel|\bs1\b/.test(described)) return 'six-panel door'
  if (/eight panel|8 panel/.test(described)) return 'eight-panel door'
  if (/diamond/.test(described)) return 'diamond-glass door'
  if (/full lite|^f\b|\/f\b/.test(described) && !/3\/4|half|twin|two/.test(described)) return 'full-glass door'
  if (/3\/4|three.quarter|f48/.test(described)) return 'three-quarter glass door'
  if (/half lite|^s\b/.test(described) && !/six|panel/.test(described)) return 'half-glass door'
  if (/twin|two tall|two lite|double lite/.test(described)) return 'door with two tall glass panels'
  if (/stack|three lite|3 lite/.test(described)) return 'door with stacked glass'
  return 'front door'
}

function gridPhrase(pattern: string) {
  const named: Record<string, string> = {
    '4 Lite': 'a simple four-pane grid',
    '6 Lite': 'a six-pane grid',
    '8 Lite': 'an eight-pane grid',
    '9 Lite': 'a nine-pane grid',
    '10 Lite': 'a ten-pane grid',
    '12 Lite': 'a finer divided-light grid',
    '15 Lite': 'a fine divided-light grid',
  }
  return named[pattern] ?? 'divided-light bars'
}

function glassKind(item: ResolvedRecommendation): 'none' | 'textured' | 'decorative' | 'clear-grid' | 'clear' {
  const glass = item.configuration.glass
  if (!glass) return 'none'
  const name = `${glass.id} ${glass.name}`.toLowerCase()
  if (/rain|chinchilla|reed|granite|obscure|privacy|hammered/.test(name)) return 'textured'
  if (item.configuration.grid?.gridPattern || /grid/.test(name)) return 'clear-grid'
  if (/clear|low-e|lite/.test(name)) return 'clear'
  return 'decorative'
}

/** Two sentences. The same door, house, and preferences always return the same wording. */
export function explainDoor(item: ResolvedRecommendation, house: HouseReading, mood: StyleMood, light: LightPreference) {
  const config = item.configuration
  const finishName = spokenFinish(item.finishName.trim() || config.finish.name)
  const choices = facets(house)
  const styleName = architecture(house)
  const home = tone(house)
  const kind = glassKind(item)
  const seed = hashSeed([
    config.style.id, config.finish.id, config.glass?.id ?? 'none', config.grid?.gridPattern ?? '',
    config.hardware.id, config.grain ?? '', config.sidelites, choices.join('/'), styleName, mood, light,
  ].join('|'))
  const face = choices.length ? pick(choices, seed, 1) : ''
  const link = relation(finishName, config.finish.finishType, `${face} ${styleName}`)
  const door = friendlyDoor(item)

  const colorLead = face
    ? {
        contrast: [
          `${finishName} stands clearly against the ${face}, so the entry is easy to pick out.`,
          `${finishName} gives this ${door} an edge the ${face} does not have.`,
          `${finishName} is the stronger note here, and it keeps the opening from blending into the ${face}.`,
        ],
        harmony: [
          `${finishName} stays in the same range as the ${face}, so the ${door} feels settled.`,
          `Nothing in the ${finishName} color argues with the ${face}.`,
          `The ${door} borrows the quieter tone of the ${face} through its ${finishName} finish.`,
        ],
        warmth: [
          `${finishName} stain puts a warmer wood color next to the ${face}.`,
          `The stained ${finishName} surface is softer beside the ${face} than a solid paint would be.`,
          `Wood color from the ${finishName} stain keeps the ${door} from looking cold against the ${face}.`,
        ],
        plain: [
          `${finishName} carries the ${moodLabel(mood)} direction you chose, set against the ${face}.`,
          `The ${finishName} finish is a simple color next to the ${face}.`,
          `Against the ${face}, this ${door} stays plain and uses ${finishName}.`,
        ],
      }[link]
    : [
        `${finishName} sets the color for this ${door} in the ${moodLabel(mood)} direction you chose.`,
        `This ${door} is finished in ${finishName}, which carries the preference on its own.`,
        `Without a clear siding color in the photo, ${finishName} does the color work on this ${door}.`,
      ]
  const first = pick(colorLead, seed, 3)

  const grid = config.grid?.gridPattern
  const bars = grid ? gridPhrase(grid) : ''
  const titledBars = bars ? `${bars[0].toUpperCase()}${bars.slice(1)}` : ''
  const woodHouse = /wood|timber|shingle|cedar|oak/i.test(`${house.siding} ${house.architecture}`)
  const glassLines = kind === 'clear-grid' && titledBars
    ? [
        home === 'modern'
          ? `${titledBars} keeps the glass orderly without copying old divided windows.`
          : home === 'traditional' || home === 'craftsman' || home === 'farmhouse'
            ? `${titledBars} echoes the divided windows on a ${styleName || home} front.`
            : `${titledBars} breaks the glass into smaller panes.`,
        `Small panes stop the glass from reading as one empty sheet.`,
        `Bars across the glass give the opening a measured rhythm.`,
        `The pattern adds structure while daylight still passes.`,
      ]
    : kind === 'textured'
      ? light === 'privacy'
        ? [
            `Textured glass lets daylight through and softens the view, which matches the privacy you wanted.`,
            `A cloudy pane keeps the rooms from reading clearly at the street.`,
            `Privacy comes from the glass texture, not from covering the opening.`,
            `Brightness stays, and the pattern blocks a direct look inside.`,
          ]
        : [
            `Textured glass softens the view and still brings in light.`,
            `The pane is patterned, so the opening is bright without being a clear window.`,
            `The pane has a pattern, so the view is softer than clear glass.`,
            `Daylight comes through a softened pane rather than a plain sheet.`,
          ]
      : kind === 'decorative'
        ? [
            `Patterned glass gives the opening its own detail beyond the paint.`,
            `The decorative glass keeps the door from relying on color alone.`,
            `Figured glass adds character across the opening.`,
          ]
        : kind === 'clear' && light === 'lots'
          ? [
              `Clear glass is the bright opening you asked for, with little between the room and the daylight.`,
              `A broad clear opening keeps the entry open and bright.`,
              `Daylight is the point of this glass, and the pane stays clear so it can do that job.`,
            ]
          : kind === 'none' && light === 'privacy'
            ? [
                `Little or no glass holds the private front you asked for, and the ${finishName} finish carries the look.`,
                `A solid face matches a privacy-first choice and stays calm.`,
                `Leaving the glass out keeps the rooms from showing at the street.`,
              ]
            : kind === 'none'
              ? [
                  `The solid layout puts the focus on the ${finishName} finish.`,
                  `Panel shape and color do the work because the glass is minimal.`,
                  `A quieter front comes from less glass and a clear finish.`,
                ]
              : light === 'some'
                ? [
                    `The glass area is moderate, so daylight arrives without opening the whole door to the street.`,
                    `That amount of glass sits between a full window and a solid door.`,
                    `Some light gets in, and most of the slab stays finished and closed.`,
                  ]
                : [
                    `The glass is sized for light rather than covering the whole door.`,
                    `Light still reaches the entry, while most of the door stays a solid surface.`,
                    `The opening is generous enough for daylight and still leaves a finished face.`,
                  ]
  const extra = [
    ...(config.grain && config.finish.finishType === 'stain'
      ? [
          `Visible ${config.grain.toLowerCase()} grain in the stain warms the slab in a way paint cannot.`,
          woodHouse
            ? `The wood figure fits a house that already shows timber outside.`
            : `The stain reads as timber rather than a flat coat of paint.`,
        ]
      : []),
    ...(config.sidelites !== 'none'
      ? [
          `Sidelights beside the slab make the doorway wider than the door alone.`,
          `Narrow windows at the sides stretch the entry without changing the slab.`,
        ]
      : []),
  ]
  const second = pick(extra.length && (seed & 1) === 0 ? extra : glassLines, seed, 11)
  const metal = config.hardware.finish.trim()
  const hardware = metal && seed % 4 === 0
    ? isDark(finishName) && isDark(metal)
      ? `and the ${metal} handle stays in that same dark family`
      : isLight(finishName) && isLight(metal)
        ? `and the ${metal} handle stays as light as the door`
        : `and the ${metal} handle reads as a smaller metal detail`
    : ''
  const lead = hardware && !/\band\b/.test(first) ? first.replace(/\.$/, `, ${hardware}.`) : first
  return `${sentence(lead)} ${sentence(second)}`.replace(/\s+/g, ' ').trim()
}

function moodLabel(mood: StyleMood) {
  const names: Record<StyleMood, string> = {
    timeless: 'classic',
    warm: 'welcoming',
    bold: 'bolder',
    modern: 'clean',
    rustic: 'relaxed',
    coastal: 'lighter',
  }
  return names[mood]
}

export function explanationWords(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((word) => word.length > 3 && !STOP.has(word))
}
