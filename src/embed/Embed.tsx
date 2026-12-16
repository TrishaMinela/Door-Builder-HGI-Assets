import { lazy, Suspense, useEffect, useState } from 'react'
import { DoorBuilderApp } from '../App'
import { DealerContextGate } from '../components/DealerContextGate'
import { readFindMyDoorLaunch } from '../features/find-my-door/launch'
import { handoff } from './session'
import './embed.css'

const Finder = lazy(() => import('../features/find-my-door/FindMyDoorPage').then(m => ({ default: m.FindMyDoorPage })))

export function Embed() {
  const [building, setBuilding] = useState(() => handoff.getItem('building') === 'yes' && !!readFindMyDoorLaunch())
  const close = () => {
    if (history.state?.customizing) {
      try { history.replaceState({ ...history.state, customizing: false }, '') } catch { /* only the frame state changes */ }
    }
    handoff.removeItem('building')
    setBuilding(false)
  }
  useEffect(() => {
    const open = () => {
      handoff.setItem('building', 'yes')
      try { history.pushState({ ...history.state, customizing: true }, '') } catch { /* in-app Back remains available */ }
      setBuilding(true)
      window.scrollTo(0, 0)
    }
    const restore = () => {
      if (history.state?.customizing && readFindMyDoorLaunch()) {
        handoff.setItem('building', 'yes')
        setBuilding(true)
      } else close()
    }
    window.addEventListener('hgi:customize', open)
    window.addEventListener('popstate', restore)
    return () => {
      window.removeEventListener('hgi:customize', open)
      window.removeEventListener('popstate', restore)
    }
  }, [])
  return <DealerContextGate>{(slug, brand) => slug && brand && <>
    <div hidden={building}>
      <Suspense fallback={<p>Loading door finder…</p>}><Finder embeddedBrand={brand} /></Suspense>
    </div>
    {building && <DoorBuilderApp dealerSlug={slug} dealerBrand={brand} returnToFinder={close} />}
    <footer className="embed-credit">
      <a href="https://homeguardindustries.com/" target="_blank" rel="noreferrer">Powered by Home Guard Industries</a>
      <a href="https://schoolradius.co/" target="_blank" rel="noreferrer">Built by School Radius</a>
      <a href="https://homeguardindustries.com/privacy-policy-2/" target="_blank" rel="noreferrer">Privacy</a>
      <a href="https://homeguardindustries.com/terms-conditions/" target="_blank" rel="noreferrer">Terms</a>
    </footer>
  </>}</DealerContextGate>
}
