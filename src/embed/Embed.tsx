import { lazy, Suspense, useEffect, useState } from 'react'
import { DoorBuilderApp } from '../App'
import { DealerContextGate } from '../components/DealerContextGate'
import './embed.css'

const Finder = lazy(() => import('../features/find-my-door/FindMyDoorPage').then(m => ({ default: m.FindMyDoorPage })))

export function Embed() {
  const [building, setBuilding] = useState(false)
  useEffect(() => {
    const open = () => { setBuilding(true); window.scrollTo(0, 0) }
    const close = () => setBuilding(false)
    window.addEventListener('hgi:customize', open)
    window.addEventListener('popstate', close)
    return () => {
      window.removeEventListener('hgi:customize', open)
      window.removeEventListener('popstate', close)
    }
  }, [])
  return <DealerContextGate>{(slug, brand) => slug && brand && <>
    <div hidden={building}>
      <Suspense fallback={<p>Loading door finder…</p>}><Finder embeddedBrand={brand} /></Suspense>
    </div>
    {building && <DoorBuilderApp dealerSlug={slug} dealerBrand={brand} returnToFinder={() => setBuilding(false)} />}
    <footer className="embed-credit">
      <a href="https://homeguardindustries.com/" target="_blank" rel="noreferrer">Powered by Home Guard Industries</a>
      <a href="https://schoolradius.co/" target="_blank" rel="noreferrer">Built by School Radius</a>
      <a href="https://homeguardindustries.com/privacy-policy-2/" target="_blank" rel="noreferrer">Privacy</a>
      <a href="https://homeguardindustries.com/terms-conditions/" target="_blank" rel="noreferrer">Terms</a>
    </footer>
  </>}</DealerContextGate>
}
