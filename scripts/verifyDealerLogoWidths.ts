// Optional dealer logo widths: public lookup, missing-column fallback, and the shared sizing math.
// Synthetic dealer only. No network: fetch is answered in-process.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import dealerContext from '../api/dealer-context'
import {
  LOGO_BOX,
  LOGO_WIDTH_STEPS,
  logoWidthScale,
  automaticLogoWidth,
  clampLogoWidth,
  largestLogoWidth,
  logoWidthAttributes,
  logoWidthRange,
  normalizeLogoWidth,
  scaledLogoWidth,
} from '../src/utils/logoWidth'

process.env.SUPABASE_URL = 'https://hgi-portal-dev.supabase.invalid'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'server-only-test-key'

const dealer = {
  id: '9f2c6160-4f8a-4709-b851-811d9bd726d1',
  is_active: true,
  slug: 'synthetic-logo-widths-test',
  company_name: 'Synthetic Logo Widths (TEST ONLY)',
  logo_url: 'https://cdn.example.invalid/logo.png',
  logo_light_url: null,
  logo_generated_light_url: null,
  logo_placement: 'hero',
  primary_color: '#1d4e89',
  secondary_color: '#12233d',
  website: null,
  heading_font_family: null, heading_font_weight: null, heading_font_size: null,
  body_font_family: null, body_font_weight: null, body_font_size: null,
  custom_heading_font_url: null, custom_heading_font_name: null, custom_heading_font_weight: null,
  custom_body_font_url: null, custom_body_font_name: null, custom_body_font_weight: null,
}

type Brand = Record<string, unknown>
const selects: string[] = []

async function lookup(row: Record<string, unknown>, { widthColumnsExist = true } = {}): Promise<Brand> {
  selects.length = 0
  globalThis.fetch = async (url) => {
    const select = new URL(String(url)).searchParams.get('select') ?? ''
    selects.push(select)
    if (!widthColumnsExist && /logo_header_width/.test(select)) {
      return Response.json({ code: '42703', message: 'column dealers.logo_header_width does not exist' }, { status: 400 })
    }
    return Response.json([row])
  }
  const result: { status: number; body: { dealer?: Brand } | null } = { status: 0, body: null }
  await dealerContext(
    { method: 'GET', query: { slug: dealer.slug } },
    {
      setHeader() {},
      status(code: number) { result.status = code; return this },
      json(body: { dealer?: Brand }) { result.body = body },
    },
  )
  assert.equal(result.status, 200)
  assert.ok(result.body?.dealer)
  return result.body.dealer
}

// 1. Saved widths reach the public brand unchanged; each location and logo is independent.
const saved = await lookup({ ...dealer, logo_header_width: 180, logo_hero_width: 300, logo_secondary_header_width: 120, logo_secondary_hero_width: 240 })
assert.deepEqual(
  [saved.logoHeaderWidth, saved.logoHeroWidth, saved.logoSecondaryHeaderWidth, saved.logoSecondaryHeroWidth],
  [180, 300, 120, 240],
)
assert.match(selects[0], /logo_header_width,logo_hero_width,logo_secondary_header_width,logo_secondary_hero_width/)

// 2. Null (never set) stays null, so the automatic size is kept.
const unset = await lookup({ ...dealer, logo_header_width: null, logo_hero_width: null, logo_secondary_header_width: null, logo_secondary_hero_width: null })
assert.deepEqual([unset.logoHeaderWidth, unset.logoHeroWidth, unset.logoSecondaryHeaderWidth, unset.logoSecondaryHeroWidth], [null, null, null, null])

// 3. Out-of-range or malformed values are dropped, never passed to the page.
const bad = await lookup({ ...dealer, logo_header_width: 9999, logo_hero_width: -4, logo_secondary_header_width: 'wide', logo_secondary_hero_width: 15 })
assert.deepEqual([bad.logoHeaderWidth, bad.logoHeroWidth, bad.logoSecondaryHeaderWidth, bad.logoSecondaryHeroWidth], [null, null, null, null])

// 4. Before the migration: the lookup repeats without the width columns and every other field is identical.
const before = await lookup(dealer, { widthColumnsExist: false })
assert.equal(selects.length, 2)
assert.doesNotMatch(selects[1], /logo_header_width/)
assert.deepEqual([before.logoHeaderWidth, before.logoHeroWidth, before.logoSecondaryHeaderWidth, before.logoSecondaryHeroWidth], [null, null, null, null])
const after = await lookup(dealer)
assert.deepEqual(before, after)

// 5. Shared math.
assert.equal(normalizeLogoWidth(240), 240)
assert.equal(normalizeLogoWidth('240'), 240)
assert.equal(normalizeLogoWidth(240.4), 240)
assert.equal(normalizeLogoWidth(null), null)
assert.equal(normalizeLogoWidth(undefined), null)
assert.equal(normalizeLogoWidth(15), null)
assert.equal(normalizeLogoWidth(721), null)
assert.equal(normalizeLogoWidth(Number.NaN), null)
assert.deepEqual(logoWidthAttributes('hero', null), {})
assert.deepEqual(logoWidthAttributes('hero', 300), { 'data-logo-area': 'hero', 'data-logo-width': '300', style: { '--logo-w': '300px' } })

const wide = { width: 1600, height: 400 }
const square = { width: 800, height: 800 }
const tall = { width: 400, height: 900 }
const small = { width: 120, height: 40 }
// Never wider than the location, never taller than it.
assert.equal(largestLogoWidth('header', false, wide), 288) // 72 px tall at 4:1
assert.equal(largestLogoWidth('hero', false, wide), 560)
assert.equal(largestLogoWidth('header', false, square), 72)
assert.equal(largestLogoWidth('hero', false, square), 165)
assert.equal(largestLogoWidth('hero', false, tall), 73)
assert.equal(largestLogoWidth('header', true, wide), 288)
assert.equal(largestLogoWidth('hero', true, wide), 294)
assert.deepEqual(logoWidthRange('header', false, tall), { min: 32, max: 32 })
assert.deepEqual(logoWidthRange('hero', false, wide), { min: 60, max: 560 })
// Automatic size is what the page shows today without a width, and never enlarges the file.
assert.equal(automaticLogoWidth('hero', false, wide), 560)
assert.equal(automaticLogoWidth('header', false, wide), 288)
assert.equal(automaticLogoWidth('header', false, small), 120)
assert.equal(automaticLogoWidth('hero', false, null), null)
assert.equal(clampLogoWidth(9000, 'hero', false, wide), 560)
assert.equal(clampLogoWidth(1, 'hero', false, wide), 60)
// Smaller screens shrink a saved width by the same ratio the automatic size already shrinks.
assert.equal(logoWidthScale('header', false, 1440), 1)
assert.equal(logoWidthScale('header', false, 768), 220 / 330)
assert.equal(logoWidthScale('header', false, 390), 155 / 330)
assert.equal(logoWidthScale('hero', false, 768), 1)
assert.equal(logoWidthScale('hero', false, 390), 360 / 560)
assert.equal(logoWidthScale('hero', true, 390), 180 / 340)
assert.equal(scaledLogoWidth(330, 'header', false, 390), 155)
for (const [area, kinds] of Object.entries(LOGO_WIDTH_STEPS) as Array<[keyof typeof LOGO_WIDTH_STEPS, (typeof LOGO_WIDTH_STEPS)['header']]>) {
  for (const [kind, steps] of Object.entries(kinds) as Array<['single' | 'pair', Array<{ maxViewport: number; scale: number }>]>) {
    for (const step of steps) {
      assert.ok(step.scale > 0 && step.scale <= 1)
      // A saved width at the desktop limit lands exactly on that breakpoint's existing limit.
      assert.ok(Math.abs(scaledLogoWidth(LOGO_BOX[area][kind].width, area, kind === 'pair', step.maxViewport) - LOGO_BOX[area][kind].width * step.scale) < 1e-9)
    }
  }
}
// The CSS uses the same numbers as the TypeScript, at the same breakpoints.
const css = await readFile(new URL('../src/styles/logoWidth.css', import.meta.url), 'utf8')
for (const [area, kinds] of Object.entries(LOGO_WIDTH_STEPS)) {
  for (const [kind, steps] of Object.entries(kinds)) {
    for (const step of steps) {
      const block = css.split('@media (max-width: ' + step.maxViewport + 'px)')[1]?.split('\n}\n')[0] ?? ''
      const selector = kind === 'pair' ? `.dealer-brand-mark--pair img[data-logo-area="${area}"]` : `.dealer-brand-mark img[data-logo-area="${area}"]`
      const line = block.split('\n').find((text) => text.trim().startsWith(selector))
      assert.ok(line, `${area} ${kind} rule at ${step.maxViewport}px`)
      assert.ok(line.includes(`--logo-w-scale: ${step.scale.toFixed(6).replace(/0+$/, '')}`), `${area} ${kind} ${step.maxViewport}px scale ${step.scale}`)
    }
  }
}

console.log('Verified saved logo widths reach the Door Builder, unset widths keep the automatic size, bad values are dropped, the lookup works before the migration, and the shared sizing math matches the CSS.')
