import assert from 'node:assert/strict'
import { mainHgiBrandFromRow } from '../server/mainHgiBranding.ts'
import type { PublicDealerBrand } from '../src/types/dealerBranding.ts'
import { contrastRatio, readableTextOn } from '../src/utils/contrast.ts'
import { dealerBrandStyle, dealerFooterContrast } from '../src/utils/dealerBranding.ts'

// Footer text, links, icons and the HGI logo follow the footer's own background, not the brand secondary color.
// Pure functions only: no network, nothing saved.
const dealer = (secondaryColor: string | null, appearance: PublicDealerBrand['appearance']) =>
  ({ slug: 'qa-footer', companyName: 'QA', primaryColor: '#238d59', secondaryColor, appearance } as unknown as PublicDealerBrand)
const style = (brand: PublicDealerBrand) => dealerBrandStyle(brand) as Record<string, string>
const BLACK = '#000000'
const WHITE = '#ffffff'

// 1. Dark footer + dark secondary color: white, as before.
{
  const brand = dealer('#0c4c91', { footerBackground: '#0c4c91' })
  const footer = dealerFooterContrast(brand)
  assert.equal(footer.background, '#0c4c91')
  assert.equal(footer.text, WHITE)
  assert.equal(footer.onDark, true)
  assert.equal(style(brand)['--dealer-footer-foreground'], undefined, 'same as the secondary-based color: nothing extra is set')
  assert.equal(style(brand)['--dealer-secondary-foreground'], WHITE)
}

// 2. Light footer + dark secondary color: the old rule gave white text (1.2:1) on the light footer. Now black.
{
  const brand = dealer('#0c4c91', { footerBackground: '#f4deb2' })
  const footer = dealerFooterContrast(brand)
  assert.equal(footer.background, '#f4deb2')
  assert.equal(footer.text, BLACK)
  assert.equal(footer.onDark, false, 'the HGI logo variant follows the footer: dark logo on a light footer')
  assert.equal(style(brand)['--dealer-footer-foreground'], BLACK)
  assert.ok(contrastRatio(style(brand)['--dealer-footer-foreground'], '#f4deb2') >= 4.5)
  assert.equal(style(brand)['--dealer-secondary-foreground'], WHITE, 'the header keeps following the secondary color')
}

// 3. Dark footer + light secondary color (the reverse): white on the dark footer.
{
  const brand = dealer('#f4deb2', { footerBackground: '#05040b' })
  assert.equal(dealerFooterContrast(brand).text, WHITE)
  assert.equal(style(brand)['--dealer-footer-foreground'], WHITE)
}

// 4. No saved footer color: the footer sits on the secondary color and nothing changes for any dealer.
for (const secondary of ['#40454c', '#e0c833', '#05040b', '#ffffff', '#808080', null]) {
  const brand = dealer(secondary, null)
  const vars = style(brand)
  assert.equal(vars['--dealer-footer-foreground'], undefined, `unchanged for secondary ${secondary}`)
  assert.equal(dealerFooterContrast(brand).text, vars['--dealer-secondary-foreground'], `same text color as before for secondary ${secondary}`)
  assert.equal(dealerFooterContrast(brand).background, vars['--dealer-secondary'])
  for (const name of ['--db-footer-text', '--db-footer-link', '--db-footer-icon']) assert.equal(vars[name], undefined, 'nothing is invented when no footer color is saved')
}

// 5. Saved footer text/link/icon colors win when readable (4.5:1), else the readable color replaces them.
{
  const readable = dealer('#0c4c91', { footerBackground: '#0c4c91', footerText: '#ffffff', footerLink: '#f8d30e', footerIcon: '#f8d30e' })
  const vars = style(readable)
  assert.equal(vars['--db-footer-text'], WHITE)
  assert.equal(vars['--db-footer-link'], '#f8d30e')
  assert.equal(vars['--db-footer-icon'], '#f8d30e')
  const unreadable = dealer('#0c4c91', { footerBackground: '#f4deb2', footerText: '#ffffff', footerLink: '#ffffff', footerIcon: '#e8d9a8' })
  const fixed = style(unreadable)
  assert.equal(fixed['--db-footer-text'], BLACK)
  assert.equal(fixed['--db-footer-link'], BLACK)
  assert.equal(fixed['--db-footer-icon'], BLACK)
  assert.equal(fixed['--db-footer-background'], '#f4deb2', 'the saved footer background is never changed')
  // Simplified settings: text is saved as black or white only.
  const simple = dealer('#05040b', { footerBackground: '#05040b', footerText: '#000000' })
  assert.equal(style(simple)['--db-footer-text'], WHITE)
  assert.equal(style(simple)['--db-footer-link'], WHITE)
}

// 6. Saved Main HGI branding with a black footer. A saved header color is the "secondary" color, so a white header
//    used to turn the footer text black on the black footer.
{
  const SUPABASE = 'https://example.supabase.co'
  const empty = { logo_url: null, logo_light_url: null, primary_color: null, secondary_color: null, door_builder_appearance: null }
  const logoOnly = mainHgiBrandFromRow({ ...empty, logo_url: `${SUPABASE}/storage/v1/object/public/dealer-logos/main-hgi/logo.png` }, SUPABASE)!
  assert.equal(logoOnly.secondaryColor, '#ffffff')
  assert.equal(logoOnly.appearance?.footerBackground, '#05040b')
  const footer = dealerFooterContrast(logoOnly)
  assert.equal(footer.background, '#05040b')
  assert.equal(footer.text, WHITE)
  assert.equal(footer.onDark, true)
  assert.equal(style(logoOnly)['--dealer-footer-foreground'], WHITE)
  assert.equal(style(logoOnly)['--dealer-secondary-foreground'], BLACK, 'the white header keeps black text')
  const black = mainHgiBrandFromRow({ ...empty, primary_color: '#f8d30e', secondary_color: '#ffffff', door_builder_appearance: { headerBackground: '#ffffff', footerBackground: '#000000' } }, SUPABASE)!
  assert.equal(dealerFooterContrast(black).text, WHITE)
  assert.equal(dealerFooterContrast(black).onDark, true)
  assert.equal(style(black)['--dealer-footer-foreground'], WHITE)
  assert.ok(contrastRatio(style(black)['--dealer-footer-foreground'], '#000000') >= 4.5)
  // Nothing saved: the classic root has no brand at all, so none of this applies and it renders as today.
  assert.equal(mainHgiBrandFromRow(empty, SUPABASE), null)
}

// 7. Exhaustive: whatever the footer color, the footer text is readable and is the more readable of black and white.
for (const secondary of ['#05040b', '#ffffff', '#808080', '#40454c', '#e0c833', '#f4deb2']) {
  for (const footerBackground of ['#000000', '#ffffff', '#767676', '#777777', '#39833d', '#d21f24', '#1a1364', '#f8d30e', '#0c4c91']) {
    const brand = dealer(secondary, { footerBackground })
    const text = dealerFooterContrast(brand).text
    assert.equal(text, readableTextOn(footerBackground))
    assert.ok(contrastRatio(text, footerBackground) >= 4.5, `${text} on ${footerBackground}`)
  }
}

console.log('Footer text contrast checks passed.')
