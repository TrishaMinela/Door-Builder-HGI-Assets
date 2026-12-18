import { DoorBuilderApp } from '../App'
import { DealerContextGate } from '../components/DealerContextGate'
import { footerPhone, footerWebsite } from '../utils/dealerCopy'
import './embed.css'

export function Embed() {
  return <DealerContextGate>{(slug, brand) => slug && brand && <>
    <DoorBuilderApp dealerSlug={slug} dealerBrand={brand} embedded />
    <footer className="embed-credit">
      {brand.phone && <a href={footerPhone(brand.phone, brand.companyName).href}>{footerPhone(brand.phone, brand.companyName).display}</a>}
      {brand.websiteUrl && <a href={footerWebsite(brand.websiteUrl).href} target="_blank" rel="noreferrer">{footerWebsite(brand.websiteUrl).label}</a>}
      <a href="https://homeguardindustries.com/" target="_blank" rel="noreferrer">Powered by Home Guard Industries</a>
      <a href="https://schoolradius.co/" target="_blank" rel="noreferrer">Built by School Radius</a>
      <a href="https://homeguardindustries.com/privacy-policy-2/" target="_blank" rel="noreferrer">Privacy</a>
      <a href="https://homeguardindustries.com/terms-conditions/" target="_blank" rel="noreferrer">Terms</a>
    </footer>
  </>}</DealerContextGate>
}
