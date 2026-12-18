/** Customer-facing dealer copy. Manufacturer attribution stays "Home Guard Industries" on the root builder. */

export const HOME_GUARD_NAME = 'Home Guard Industries'
export const REVIEW_HEADING = 'Review Your Door'
export const HOME_GUARD_PHONE_DISPLAY = '1-800-525-1885'
export const HOME_GUARD_PHONE_HREF = 'tel:+18005251885'
export const HOME_GUARD_WEBSITE_HREF = 'https://homeguardindustries.com'
export const HOME_GUARD_WEBSITE_LABEL = 'homeguardindustries.com'

export function quoteRecipientName(companyName: string | null | undefined) {
  const name = companyName?.trim()
  return name || HOME_GUARD_NAME
}

export function reviewDescription(companyName: string | null | undefined) {
  return `Send your door configuration to ${quoteRecipientName(companyName)} to request a quote and discuss next steps.`
}

/** A saved dealer ZIP, or a neutral hint. Never a value that should be submitted. */
export function zipPlaceholder(zip: string | null | undefined) {
  const value = zip?.trim() ?? ''
  return /^\d{5}(?:-\d{4})?$/.test(value) ? value : 'ZIP code'
}

export function footerPhone(phone: string | null | undefined, companyName: string | null | undefined) {
  const display = phone?.trim()
  if (!display) {
    return {
      display: HOME_GUARD_PHONE_DISPLAY,
      href: HOME_GUARD_PHONE_HREF,
      label: `Call Home Guard Industries at ${HOME_GUARD_PHONE_DISPLAY}`,
    }
  }
  const href = `tel:${display.replace(/[^\d+]/g, '')}`
  return { display, href, label: `Call ${quoteRecipientName(companyName)} at ${display}` }
}

export function footerWebsite(websiteUrl: string | null | undefined) {
  if (!websiteUrl) return { href: HOME_GUARD_WEBSITE_HREF, label: HOME_GUARD_WEBSITE_LABEL }
  try {
    const url = new URL(websiteUrl)
    const label = url.hostname.replace(/^www\./, '')
    return { href: url.href, label }
  } catch {
    return { href: HOME_GUARD_WEBSITE_HREF, label: HOME_GUARD_WEBSITE_LABEL }
  }
}
