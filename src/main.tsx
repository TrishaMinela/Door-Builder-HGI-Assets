import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
const FindMyDoorPage = lazy(() => import('./features/find-my-door/FindMyDoorPage').then((module) => ({ default: module.FindMyDoorPage })))
import './fonts.css'
import './styles.css'
import './typography.css'
import './components/DoorStyleCard.css'
import './home.css'
import './components/SiteFooter.css'
import './components/DealerLinkState.css'
import './components/DoorConfigurationStep.css'
import './components/ButtonInteraction.css'
import './styles/logoPair.css'
import './styles/logoWidth.css'
import './styles/logoLocations.css'
import './styles/dealerAppearance.css'
import './styles/dealerAccent.css'
import './styles/mainHgiBrand.css'
import './styles/compactBuilder.css'
import { installStaleChunkRecovery } from './utils/staleChunkRecovery'
import { captureLeadTracking } from './utils/leadTracking'
import { captureSourceBrand } from './utils/sourceBrand'

import { embeddedDealer } from './embed/route'
import { installResize } from './embed/resize'
const Embed = lazy(async () => {
  const { prepareSession } = await import('./embed/session')
  await prepareSession()
  return { default: (await import('./embed/Embed')).Embed }
})
if (embeddedDealer) {
  document.documentElement.dataset.hgiEmbed = ''
  installResize(document.getElementById('root')!)
}
installStaleChunkRecovery()
// Prairie Home Alliance only: remembers an approved ?source= website for this visit. Other dealers are untouched.
captureSourceBrand(window.location)
// Euro-Tech only: remembers utm_content and utm_term when the URL actually has them.
captureLeadTracking(window.location)

const findMyDoor = window.location.pathname.replace(/\/+$/, '') === '/findmydoor'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {embeddedDealer ? <Suspense fallback={<p>Loading…</p>}><Embed /></Suspense> : findMyDoor ? <Suspense fallback={<main className="find-my-door-main"><p className="find-door-lead">Loading HGI Door Finder…</p></main>}><FindMyDoorPage /></Suspense> : <App />}
  </StrictMode>,
)
