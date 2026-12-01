import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import playwright from 'playwright-core'
import { dealerBrandStyle } from '../src/utils/dealerBranding'
import type { PublicDealerBrand } from '../src/types/dealerBranding'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const css = ['../src/styles.css', '../src/components/PopularStyles.css', '../src/styles/dealerAppearance.css', '../src/styles/dealerAccent.css'].map(read).join('\n')

const brand = (primaryColor: string | null) => ({ slug: 'test-accent', companyName: 'TEST Accent Dealer', primaryColor, secondaryColor: '#05040b', appearance: null } as unknown as PublicDealerBrand)
const styleAttr = (primaryColor: string | null) => Object.entries(dealerBrandStyle(brand(primaryColor))).map(([key, value]) => `${key}:${value}`).join(';')

const body = `
  <div class="builder-toolbar"><nav class="stepper"><button class="active" data-probe="step">Door</button><button>Finish</button></nav></div>
  <div class="section-heading"><h1 data-probe="heading">Choose Your Door Configuration</h1></div>
  <section class="popular-styles"><h2 data-probe="popular" id="popular-styles-heading">Popular</h2><div class="popular-styles-row"><button><span class="popular-styles-visual" data-probe="preset">x</span></button></div></section>
  <main class="configuration-step"><div class="builder-options-scroll"><div class="options-grid" data-equal-product-grid>
    <button class="option-card" data-probe="card">Single</button>
    <button class="option-card selected" data-probe="selected">French</button>
  </div></div></main>
  <p class="availability-notice" data-probe="notice">Availability Notice</p>
  <svg><polygon class="entrance-selection-polygon" data-probe="overlay" points="0,0 10,0 10,10"/></svg>`

const shell = (id: string, style: string, cobranded: boolean) => `<div class="app${cobranded ? ' dealer-cobranded' : ''}" id="${id}"${style ? ` style="${style}"` : ''}>${body}</div>`

const html = `<!doctype html><style>${css}*{transition:none!important;animation:none!important}</style>
${shell('root', '', false)}
${shell('psw', styleAttr('#ce0e2d'), true)}
${shell('blue', styleAttr('#235176'), true)}
${shell('unsaved', styleAttr(null), true)}`

const YELLOW = 'rgb(248, 211, 14)'
const RED = 'rgb(206, 14, 45)'
const BLUE = 'rgb(35, 81, 118)'

const browser = await playwright.chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } })
  await page.setContent(html, { waitUntil: 'load' })
  // A string keeps the bundler's helper names out of the page.
  const read = (id: string) => page.evaluate(`(() => {
    const q = (probe) => document.querySelector('#${id} [data-probe="' + probe + '"]')
    return {
      step: getComputedStyle(q('step'), '::before').backgroundColor,
      heading: getComputedStyle(q('heading'), '::after').backgroundColor,
      popular: getComputedStyle(q('popular'), '::after').backgroundColor,
      preset: getComputedStyle(q('preset')).borderBottomColor,
      selected: getComputedStyle(q('selected')).boxShadow,
      card: getComputedStyle(q('card')).boxShadow,
      notice: getComputedStyle(q('notice')).borderLeftColor,
      overlay: getComputedStyle(q('overlay')).getPropertyValue('--gold').trim(),
    }
  })()`) as Promise<Record<'step' | 'heading' | 'popular' | 'preset' | 'selected' | 'card' | 'notice' | 'overlay', string>>

  const root = await read('root')
  assert.equal(root.step, YELLOW, 'root active step stays HGI yellow')
  assert.equal(root.popular, YELLOW, 'root heading underline stays HGI yellow')
  assert.equal(root.preset, YELLOW, 'root preset card accent stays HGI yellow')
  assert.match(root.selected, /248, 211, 14/, 'root selected card stays HGI yellow')

  for (const [id, color] of [['psw', RED], ['blue', BLUE]] as const) {
    const dealer = await read(id)
    assert.equal(dealer.step, color, `${id} active step uses the Button color`)
    assert.equal(dealer.popular, color, `${id} heading underline uses the Button color`)
    assert.equal(dealer.preset, color, `${id} preset card accent uses the Button color`)
    assert.ok(dealer.selected.includes(color.slice(4, -1)), `${id} selected card uses the Button color: ${dealer.selected}`)
    assert.ok(!/248, 211, 14/.test(dealer.selected + dealer.card), `${id} cards carry no yellow`)
    assert.equal(dealer.notice, YELLOW, `${id} availability notice keeps the HGI yellow`)
    assert.equal(dealer.overlay, "#f8d30e", `${id} photo overlay keeps the HGI yellow`)
  }

  const unsaved = await read('unsaved')
  assert.equal(unsaved.step, YELLOW, 'a dealer without a saved Button color keeps the HGI yellow')
  assert.equal(unsaved.popular, YELLOW)
  console.log('Verified dealer accents follow the saved Button color, root and unsaved dealers keep HGI yellow, and notices and photo overlays stay yellow.')
} finally {
  await browser.close()
}
