import { useEffect, useState } from 'react'
import { POPULAR_STYLES } from '../data/popularStyles'
import './PopularStyles.css'

type Props = {
  selectedId: string | null
  onSelect: (id: string) => void
}

export function PopularStyles({ selectedId, onSelect }: Props) {
  const [open, setOpen] = useState(Boolean(selectedId))

  useEffect(() => {
    if (selectedId) setOpen(true)
  }, [selectedId])

  return (
    <section className="popular-styles" aria-labelledby="popular-styles-launch">
      <button
        id="popular-styles-launch"
        type="button"
        className={`popular-styles-launch${open ? ' open' : ''}`}
        aria-expanded={open}
        aria-controls="popular-styles-library"
        onClick={() => setOpen((current) => !current)}
      >
        Not sure where to start? Click here to view many of our popular styles.
      </button>
      {open && (
        <div id="popular-styles-library" className="popular-styles-library">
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
                    <img src={style.thumbnail} alt="" />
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
