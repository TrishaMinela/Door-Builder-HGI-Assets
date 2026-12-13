import { useEffect, useState } from 'react'
import { POPULAR_STYLES } from '../data/popularStyles'
import './PopularStyles.css'

type Props = {
  selectedId: string | null
  onSelect: (id: string) => void
}

const promptThumbIds = ['modern-farmhouse', 'craftsman', 'stacked-3-lite']

function StyleImage({ src, lazy }: { src: string; lazy?: boolean }) {
  const webp = src.replace(/\.png$/i, '.webp')
  return (
    <picture>
      <source srcSet={webp} type="image/webp" />
      <img src={src} alt="" decoding="async" loading={lazy ? 'lazy' : undefined} />
    </picture>
  )
}

export function PopularStyles({ selectedId, onSelect }: Props) {
  const [open, setOpen] = useState(Boolean(selectedId))
  const promptThumbs = promptThumbIds.map((id) => POPULAR_STYLES.find((style) => style.id === id)).filter((style) => style != null)

  useEffect(() => {
    if (selectedId) setOpen(true)
  }, [selectedId])

  return (
    <section className="popular-styles">
      <button
        id="popular-styles-launch"
        type="button"
        className={`popular-styles-launch${open ? ' open' : ''}`}
        aria-expanded={open}
        aria-controls="popular-styles-library"
        onClick={() => setOpen((current) => !current)}
      >
        <span className="popular-styles-launch-thumbs" aria-hidden="true">
          {promptThumbs.map((style) => (
            <StyleImage key={style.id} src={style.thumbnail} />
          ))}
        </span>
        <span className="popular-styles-launch-copy">
          <strong>Not sure where to start?</strong>
          <span className="popular-styles-launch-cta">See some of our styles</span>
        </span>
      </button>
      {open && (
        <div id="popular-styles-library" className="popular-styles-library">
          <h2>Some of our styles</h2>
          <p className="popular-styles-note">These are not all the doors we offer. This is just a selection.</p>
          <div className="popular-styles-row">
            {POPULAR_STYLES.map((style) => {
              const selected = selectedId === style.id
              return (
                <button
                  key={style.id}
                  type="button"
                  className={selected ? 'selected' : undefined}
                  aria-pressed={selected}
                  data-popular-style={style.id}
                  onClick={() => onSelect(style.id)}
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
