import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import playwright from 'playwright-core'
import { dealerBrandStyle } from '../src/utils/dealerBranding'
import { accentMatchesButton, appearanceForStorage, appearanceFromStorage, appearanceMode, appearanceUsesLegacyMapping, contrastRatio, dealerAccent, visibleAccent, type DoorBuilderAppearance } from '../src/utils/doorBuilderAppearance'
import type { PublicDealerBrand } from '../src/types/dealerBranding'

// --- Resolution rules (pure) ---------------------------------------------------------------
const brand = (primary: string) => ({ primary, secondary: '#05040b' })
assert.equal(dealerAccent(null, brand('#ce0e2d')).visible, '#ce0e2d', 'no accent saved: follow the Button color')
assert.equal(dealerAccent({ accentColor: '' }, brand('#ce0e2d')).visible, '#ce0e2d', 'empty draft: follow the Button color')
assert.equal(dealerAccent({ accentColor: 'primary' }, brand('#ce0e2d')).visible, '#ce0e2d', "'primary': follow the Button color")
assert.equal(dealerAccent(null, brand('#235176')).visible, '#235176', 'a later Button color change is followed')
assert.equal(dealerAccent({ accentColor: '#1b7f3a' }, brand('#ce0e2d')).visible, '#1b7f3a', 'custom accent wins')
assert.equal(dealerAccent({ accentColor: '#1b7f3a' }, brand('#235176')).visible, '#1b7f3a', 'custom accent is kept when the Button color changes')
assert.equal(dealerAccent({ accentColor: '#1b7f3a' }, brand('#ce0e2d')).matchesButton, false)
assert.equal(accentMatchesButton({ accentColor: '#1b7f3a' }), false)
assert.equal(accentMatchesButton({ headerBackground: '#111111' }), true)

// Light and white accents stay visible: darkened only as far as 3:1 on white.
for (const light of ['#ffffff', '#ffe14d', '#f8d30e', '#d9f2ff']) {
  const accent = dealerAccent({ accentColor: light }, brand('#ce0e2d'))
  assert.equal(accent.adjusted, true, `${light} is adjusted`)
  assert.ok(contrastRatio(accent.visible, '#ffffff') >= 3, `${light} -> ${accent.visible} has 3:1 on white`)
  assert.ok(contrastRatio(accent.visible, '#ffffff') < 3.6, `${light} -> ${accent.visible} is darkened no further than needed`)
  assert.equal(contrastRatio(accent.visible, accent.foreground) >= 4.5 || contrastRatio(accent.visible, accent.foreground) >= 3, true)
}
assert.equal(visibleAccent('#ce0e2d'), '#ce0e2d', 'a strong color is never changed')
// A light simple-mode main background is taken into account as well.
const onGray = dealerAccent({ bodyBackground: '#e8e8e8', accentColor: '#9a9a9a' }, brand('#ce0e2d'))
assert.ok(contrastRatio(onGray.visible, '#e8e8e8') >= 3)

// Storage: accentColor is a known key that never changes a document's mode.
assert.deepEqual(appearanceForStorage({ accentColor: '#1B7F3A' }), { ok: true, value: { accentColor: '#1b7f3a' } })
assert.deepEqual(appearanceFromStorage({ headerBackground: '#d12120', headerText: '#ffffff', accentColor: '#1b7f3a' }), { headerBackground: '#d12120', headerText: '#ffffff', accentColor: '#1b7f3a' })
assert.equal(appearanceUsesLegacyMapping({ headerBackground: '#d12120', headerText: '#ffffff', accentColor: '#1b7f3a' } as DoorBuilderAppearance), false)
assert.equal(appearanceMode({ headerBackground: '#d12120', accentColor: '#1b7f3a' }), 'simple')
assert.equal(appearanceMode({ accentColor: '#1b7f3a' }), undefined, 'an accent alone keeps the original CSS')
assert.equal(appearanceForStorage({ accentColor: 'url(javascript:alert(1))' }).ok, false)

// --- Rendered CSS ---------------------------------------------------------------------------
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const css = ['../src/styles.css', '../src/components/PopularStyles.css', '../src/styles/dealerAppearance.css', '../src/styles/dealerAccent.css'].map(read).join('\n')

const dealer = (primaryColor: string | null, appearance: DoorBuilderAppearance | null = null) => ({ slug: 'test-accent', companyName: 'TEST Accent Dealer', primaryColor, secondaryColor: '#05040b', appearance } as unknown as PublicDealerBrand)
const styleAttr = (brandInput: PublicDealerBrand) => Object.entries(dealerBrandStyle(brandInput)).map(([key, value]) => `${key}:${value}`).join(';')

const body = `
  <div class="builder-toolbar"><nav class="stepper"><button class="done" data-probe="done">Door</button><button class="active" data-probe="step">Finish</button><button>Glass</button></nav></div>
  <div class="section-heading"><h1 data-probe="heading">Choose Your Door Configuration</h1></div>
  <section class="popular-styles"><h2 data-probe="popular" id="popular-styles-heading">Popular</h2><div class="popular-styles-row"><button><span class="popular-styles-visual" data-probe="preset">x</span></button></div></section>
  <main class="configuration-step"><div class="builder-options-scroll"><div class="options-grid" data-equal-product-grid>
    <button class="option-card" data-probe="card">Single</button>
    <button class="option-card selected" data-probe="selected">French<span class="check" data-probe="check">✓</span></button>
  </div></div></main>
  <p class="availability-notice" data-probe="notice">Availability Notice</p>
  <svg><polygon class="entrance-selection-polygon" data-probe="overlay" points="0,0 10,0 10,10"/></svg>`

const shell = (id: string, style: string, cobranded: boolean) => `<div class="app${cobranded ? ' dealer-cobranded' : ''}" id="${id}"${style ? ` style="${style}"` : ''}>${body}</div>`

const html = `<!doctype html><style>${css}*{transition:none!important;animation:none!important}</style>
${shell('root', '', false)}
${shell('psw', styleAttr(dealer('#ce0e2d')), true)}
${shell('blue', styleAttr(dealer('#235176')), true)}
${shell('custom', styleAttr(dealer('#ce0e2d', { accentColor: '#1b7f3a' })), true)}
${shell('white', styleAttr(dealer('#ce0e2d', { accentColor: '#ffffff' })), true)}
${shell('unsaved', styleAttr(dealer(null)), true)}`

const YELLOW = 'rgb(248, 211, 14)'
const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(', ')})`

const browser = await playwright.chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } })
  await page.setContent(html, { waitUntil: 'load' })
  // A string keeps the bundler's helper names out of the page.
  const probe = (id: string) => page.evaluate(`(() => {
    const q = (name) => document.querySelector('#${id} [data-probe="' + name + '"]')
    return {
      step: getComputedStyle(q('step'), '::before').backgroundColor,
      done: getComputedStyle(q('done'), '::after').backgroundColor,
      heading: getComputedStyle(q('heading'), '::after').backgroundColor,
      popular: getComputedStyle(q('popular'), '::after').backgroundColor,
      preset: getComputedStyle(q('preset')).borderBottomColor,
      selected: getComputedStyle(q('selected')).boxShadow,
      selectedBorder: getComputedStyle(q('selected')).borderTopColor,
      check: getComputedStyle(q('check')).backgroundColor,
      card: getComputedStyle(q('card')).boxShadow + ' ' + getComputedStyle(q('card')).borderTopColor,
      notice: getComputedStyle(q('notice')).borderLeftColor,
      overlay: getComputedStyle(q('overlay')).getPropertyValue('--gold').trim(),
    }
  })()`) as Promise<Record<string, string>>

  const root = await probe('root')
  assert.equal(root.step, YELLOW, 'root active step stays HGI yellow')
  assert.equal(root.popular, YELLOW, 'root heading underline stays HGI yellow')
  assert.equal(root.preset, YELLOW, 'root preset card accent stays HGI yellow')
  assert.match(root.selected, /248, 211, 14/, 'root selected card stays HGI yellow')

  const white = dealerAccent({ accentColor: '#ffffff' }, brand('#ce0e2d')).visible
  for (const [id, hex] of [['psw', '#ce0e2d'], ['blue', '#235176'], ['custom', '#1b7f3a'], ['white', white], ['unsaved', '#0d666c']] as const) {
    const color = rgb(hex)
    const shown = await probe(id)
    for (const key of ['step', 'done', 'heading', 'popular', 'preset', 'selectedBorder', 'check'] as const) assert.equal(shown[key], color, `${id} ${key} uses the accent ${hex}`)
    assert.ok(shown.selected.includes(color.slice(4, -1)), `${id} selected card bar uses the accent: ${shown.selected}`)
    assert.ok(!/248, 211, 14/.test(shown.selected + shown.card), `${id} cards carry no yellow`)
    assert.ok(!shown.card.includes(color.slice(4, -1)), `${id} unselected card has no accent`)
    assert.equal(shown.notice, YELLOW, `${id} availability notice keeps the HGI yellow`)
    assert.equal(shown.overlay, '#f8d30e', `${id} photo overlay keeps the HGI yellow`)
  }
  // A white accent also gets a dark ring around the selected card; normal accents do not.
  const outline = (id: string) => page.evaluate(`getComputedStyle(document.querySelector('#${id} [data-probe="selected"]')).outline`) as Promise<string>
  assert.match(await outline('white'), /rgb\(16, 20, 23\) solid 2px/, 'white accent selected card has a dark ring')
  assert.match(await outline('psw'), /rgb\(206, 14, 45\) solid 2px/, 'normal accent outline is the accent itself')
  // Isolation: each dealer root only sees its own accent.
  assert.notEqual((await probe('psw')).heading, (await probe('custom')).heading)
  console.log('Verified Accent Color: Match Button Color by default, custom accents kept across Button changes, light accents kept visible, root stays HGI yellow, per-dealer isolation, notices and photo overlays stay yellow.')
} finally {
  await browser.close()
}
