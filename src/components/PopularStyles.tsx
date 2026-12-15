import { useEffect, useState } from 'react'
import { STYLE_LIBRARY } from '../data/popularStyles'
import { INSPIRATION } from '../features/find-my-door/inspiration'
import './PopularStyles.css'

type Props = {
  selectedId: string | null
  onSelect: (id: string) => void
}

const HASH = '#popular-styles'

function StyleImage({ src, lazy }: { src: string; lazy?: boolean }) {
  const webp = src.replace(/\.png$/i, '.webp')
  return (
    <picture>
      <source srcSet={webp} type="image/webp" />
      <img src={src} alt="" decoding="async" loading={lazy ? 'lazy' : undefined} />
    </picture>
  )
}

function HomePhotoStrip() {
  useEffect(() => {
    for (const photo of INSPIRATION) {
      const img = new Image()
      img.decoding = 'async'
      img.src = photo.src
    }
  }, [])

  const frames = (copy: boolean) => INSPIRATION.map((photo) => (
    <span className={copy ? 'popular-styles-home popular-styles-home-copy' : 'popular-styles-home'} key={copy ? `${photo.id}-copy` : photo.id}>
      <img src={photo.src} alt="" draggable={false} />
    </span>
  ))

  return (
    <span className="popular-styles-launch-thumbs" aria-hidden="true">
      <span className="popular-styles-marquee-track">
        {frames(false)}
        {frames(true)}
      </span>
    </span>
  )
}

export function PopularStyles({ selectedId, onSelect }: Props) {
  const [open, setOpen] = useState(() => window.location.hash === HASH)

  useEffect(() => {
    const onHash = () => setOpen(window.location.hash === HASH)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    const step = document.querySelector('.builder-panel.configuration-step')
    step?.classList.toggle('popular-styles-open', open)
    if (!open) return () => step?.classList.remove('popular-styles-open')
    const scroller = step?.querySelector('.builder-step-body')
    if (scroller instanceof HTMLElement) scroller.scrollTop = 0
    window.scrollTo(0, 0)
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('popular-styles-library')?.scrollIntoView({ block: 'start' })
    })
    return () => {
      window.cancelAnimationFrame(frame)
      step?.classList.remove('popular-styles-open')
    }
  }, [open])

  useEffect(() => () => {
    if (window.location.hash === HASH) {
      const next = `${window.location.pathname}${window.location.search}`
      window.history.replaceState(window.history.state, '', next)
    }
  }, [])

  const openLibrary = () => {
    if (window.location.hash === HASH) setOpen(true)
    else window.location.hash = 'popular-styles'
  }

  const closeLibrary = () => {
    if (window.location.hash === HASH) window.history.back()
    else setOpen(false)
  }

  const chooseStyle = (id: string) => {
    if (window.location.hash === HASH) {
      const next = `${window.location.pathname}${window.location.search}`
      window.history.replaceState(window.history.state, '', next)
    }
    onSelect(id)
  }

  return (
    <section className={`popular-styles${open ? ' popular-styles-view' : ''}`}>
      {!open && (
        <button
          id="popular-styles-launch"
          type="button"
          className="popular-styles-launch"
          onClick={openLibrary}
        >
          <HomePhotoStrip />
          <span className="popular-styles-launch-copy">
            <strong>Need some inspiration?</strong>
            <span className="popular-styles-launch-sub">See our most popular styles on your own home.</span>
            <span className="popular-styles-launch-cta">Browse popular styles →</span>
          </span>
        </button>
      )}
      {open && (
        <div id="popular-styles-library" className="popular-styles-library">
          <button type="button" className="popular-styles-back" onClick={closeLibrary}>← Back to door types</button>
          <h2>Popular styles</h2>
          <p className="popular-styles-note">Start with a favorite, then make it yours. Color, glass, and hardware can all be changed.</p>
          <div className="popular-styles-row">
            {STYLE_LIBRARY.map((style) => {
              const selected = selectedId === style.id
              return (
                <button
                  key={style.id}
                  type="button"
                  className={selected ? 'selected' : undefined}
                  aria-pressed={selected}
                  data-popular-style={style.id}
                  onClick={() => chooseStyle(style.id)}
                >
                  <span className="popular-styles-visual">
                    <StyleImage src={style.thumbnail} lazy />
                  </span>
                  <span className="popular-styles-copy">
                    <strong>{style.name}</strong>
                    <span>{style.detail}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
