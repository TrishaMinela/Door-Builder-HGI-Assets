import { useEffect, useState } from 'react'
import { POPULAR_STYLES } from '../data/popularStyles'
import './PopularStyles.css'

type Props = {
  selectedId: string | null
  onSelect: (id: string) => void
}

const promptThumbIds = ['modern-farmhouse', 'craftsman', 'stacked-3-lite']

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
            <img key={style.id} src={style.thumbnail} alt="" />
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
                    <img src={style.thumbnail} alt="" loading="lazy" decoding="async" />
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
