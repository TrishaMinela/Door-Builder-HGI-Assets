import assert from 'node:assert/strict'
import { BRAND_TEXT_SURFACES, CONTRAST_BLACK, CONTRAST_WHITE, WCAG_AA_NORMAL_TEXT, brandContrastVars, contrastRatio, parseHexColor, readableColorText, readableTextOn, relativeLuminance } from '../src/utils/contrast'
import { dealerBrandStyle } from '../src/utils/dealerBranding'
import type { PublicDealerBrand } from '../src/types/dealerBranding'

const close = (actual: number, expected: number, digits = 2) => assert.equal(Number(actual.toFixed(digits)), expected)

// WCAG 2.x reference values.
assert.equal(parseHexColor('#ABC'), '#aabbcc')
assert.equal(parseHexColor(' #F4DEB2 '), '#f4deb2')
assert.equal(parseHexColor('red'), null)
assert.equal(parseHexColor('url(javascript:x)'), null)
close(relativeLuminance('#ffffff'), 1)
close(relativeLuminance('#000000'), 0)
close(contrastRatio('#000000', '#ffffff'), 21)
close(contrastRatio('#ffffff', '#ffffff'), 1)
close(contrastRatio('#777777', '#ffffff'), 4.48)
close(contrastRatio('#767676', '#ffffff'), 4.54)
assert.equal(contrastRatio('#0d666c', '#ffffff'), contrastRatio('#ffffff', '#0d666c'))
assert.equal(WCAG_AA_NORMAL_TEXT, 4.5)

// Buttons: black or white, whichever is higher, for any background.
const buttons: [string, string][] = [
  ['#ffffff', CONTRAST_BLACK], ['#f5f0e1', CONTRAST_BLACK], ['#fff3a3', CONTRAST_BLACK], ['#aec6cf', CONTRAST_BLACK], ['#f4c2c2', CONTRAST_BLACK],
  ['#f4deb2', CONTRAST_BLACK], ['#c8102e', CONTRAST_WHITE], ['#1f2a44', CONTRAST_WHITE], ['#1b4d3e', CONTRAST_WHITE], ['#000000', CONTRAST_WHITE], ['#0d666c', CONTRAST_WHITE],
]
for (const [background, ink] of buttons) {
  assert.equal(readableTextOn(background), ink, background)
  const other = ink === CONTRAST_BLACK ? CONTRAST_WHITE : CONTRAST_BLACK
  assert.ok(contrastRatio(ink, background) >= contrastRatio(other, background), `${background} picks the higher ratio`)
}
// Mid tones pick by ratio, not by a brightness threshold: #777777 is 4.48 on white but 4.69 on black.
assert.equal(readableTextOn('#777777'), CONTRAST_BLACK)
assert.equal(readableTextOn('#757575'), CONTRAST_WHITE)
for (let v = 0; v <= 255; v += 5) {
  const hex = `#${v.toString(16).padStart(2, '0').repeat(3)}`
  const ink = readableTextOn(hex)
  assert.ok(contrastRatio(ink, hex) >= Math.max(contrastRatio(CONTRAST_BLACK, hex), contrastRatio(CONTRAST_WHITE, hex)) - 1e-9)
}

// Brand/accent text: kept at >= 4.5 on every surface, else black.
assert.equal(readableColorText('#c8102e', '#ffffff'), '#c8102e')
assert.equal(readableColorText('#1f2a44', BRAND_TEXT_SURFACES), '#1f2a44')
assert.equal(readableColorText('#0d666c', BRAND_TEXT_SURFACES), '#0d666c')
for (const light of ['#ffffff', '#f5f0e1', '#fff3a3', '#aec6cf', '#f4c2c2', '#f4deb2']) assert.equal(readableColorText(light, BRAND_TEXT_SURFACES), CONTRAST_BLACK, light)
assert.equal(readableColorText('#777777', '#ffffff'), CONTRAST_BLACK, '4.48:1 is below AA')
assert.equal(readableColorText('#767676', '#ffffff'), '#767676', '4.54:1 meets AA')
assert.equal(readableColorText('#c8102e', ['#ffffff', '#c8102e']), CONTRAST_BLACK, 'every background must pass')
assert.equal(readableColorText('#1f2a44', ['#112233']), CONTRAST_WHITE, 'black also fails on a dark page: best of black/white')
for (const color of ['#ffffff', '#f5f0e1', '#c8102e', '#1f2a44', '#1b4d3e', '#000000', '#aec6cf']) {
  const text = readableColorText(color, BRAND_TEXT_SURFACES)
  for (const surface of BRAND_TEXT_SURFACES) assert.ok(contrastRatio(text, surface) >= 4.5, `${color} on ${surface}`)
}

assert.deepEqual(brandContrastVars({ button: '#f4deb2', accent: '#c8102e' }), { '--brand-text': '#000000', '--brand-ink': '#000000', '--accent-text': '#c8102e', '--accent-ink': '#ffffff' })
assert.deepEqual(brandContrastVars({ button: '#1f2a44', accent: '#f5f0e1' }), { '--brand-text': '#1f2a44', '--brand-ink': '#ffffff', '--accent-text': '#000000', '--accent-ink': '#000000' })

// Dealer styles: derived at runtime from the effective colors; saved values are only read.
const brand = { slug: 'qa', companyName: 'QA', primaryColor: '#f4deb2', secondaryColor: null, appearance: { headerBackground: '#39833d', accentColor: '#f4deb2' } } as unknown as PublicDealerBrand
const before = JSON.stringify(brand)
const style = dealerBrandStyle(brand) as Record<string, string>
assert.equal(JSON.stringify(brand), before, 'branding object is not modified')
assert.equal(style['--peacock'], '#f4deb2', 'Button color itself is unchanged')
assert.equal(style['--brand-text'], '#000000')
assert.equal(style['--brand-ink'], '#000000')
assert.equal(style['--dealer-primary-foreground'], '#000000')
assert.equal(style['--accent-ink'], readableTextOn(style['--dealer-accent']))
assert.equal(style['--dealer-accent-foreground'], style['--accent-ink'])
for (const surface of BRAND_TEXT_SURFACES) assert.ok(contrastRatio(style['--accent-text'], surface) >= 4.5)
// Match Button Color (no saved accent) resolves to the Button color first.
const matched = dealerBrandStyle({ ...brand, primaryColor: '#1f2a44', appearance: null }) as Record<string, string>
assert.equal(matched['--dealer-accent'], '#1f2a44'); assert.equal(matched['--accent-text'], '#1f2a44'); assert.equal(matched['--accent-ink'], '#ffffff')
// A dark custom main background is one more surface the text must read on.
const darkBody = dealerBrandStyle({ ...brand, primaryColor: '#1f2a44', appearance: { bodyBackground: '#112233', bodyText: '#ffffff' } } as unknown as PublicDealerBrand) as Record<string, string>
assert.notEqual(darkBody['--brand-text'], '#1f2a44')
console.log('Contrast utility checks passed.')
