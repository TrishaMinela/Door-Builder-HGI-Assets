# Popular-style renders

Photo-quality product renders were not generated in this change. This environment has no image-generation API key, and a general image model cannot faithfully reproduce each Home Guard slab, grid count, finish, sidelite, and hardware set. The files in `current/` are the builder preview images the library uses today.

## Where the library loads images

Each card reads `thumbnail` in `src/data/popularStyles.ts`. Those paths are served from `public/`:

| Card | Library path | Current file | Current pixels |
| --- | --- | --- | --- |
| Modern Farmhouse | `/popular-styles/01-modern-farmhouse.png` | `public/popular-styles/01-modern-farmhouse.png` | 155×320 |
| Craftsman | `/popular-styles/02-craftsman.png` | `public/popular-styles/02-craftsman.png` | 155×320 |
| Farmhouse with Sidelites | `/popular-styles/03-farmhouse-sidelites.png` | `public/popular-styles/03-farmhouse-sidelites.png` | 261×320 |
| French Double Door | `/popular-styles/04-french-double.png` | `public/popular-styles/04-french-double.png` | 292×320 |
| Stacked 3 Lite | `/popular-styles/05-stacked-3-lite.png` | `public/popular-styles/05-stacked-3-lite.png` | 155×320 |
| Retro Red Stacked 4 Lite | `/popular-styles/06-retro-red-stacked-4-lite.png` | `public/popular-styles/06-retro-red-stacked-4-lite.png` | 142×320 |
| Retro Stepped Lites | `/popular-styles/07-retro-stepped-lites.png` | `public/popular-styles/07-retro-stepped-lites.png` | 142×320 |
| Navy with Sidelites | `/popular-styles/08-navy-sidelites.png` | `public/popular-styles/08-navy-sidelites.png` | 253×320 |
| Mahogany Half Lite | `/popular-styles/09-mahogany-half-lite.png` | `public/popular-styles/09-mahogany-half-lite.png` | 142×320 |
| Light Oak Full Lite | `/popular-styles/10-light-oak-full-lite.png` | `public/popular-styles/10-light-oak-full-lite.png` | 143×320 |
| Cottage Craftsman | `/popular-styles/11-cottage-craftsman.png` | `public/popular-styles/11-cottage-craftsman.png` | 143×320 |
| Savannah Door | `/popular-styles/12-savannah-door.png` | `public/popular-styles/12-savannah-door.png` | 285×320 |
| Classic Six Panel | `/popular-styles/13-classic-six-panel.png` | `public/popular-styles/13-classic-six-panel.png` | 155×320 |
| Flat Panel Slab | `/popular-styles/14-flat-panel-slab.png` | `public/popular-styles/14-flat-panel-slab.png` | 155×320 |
| Retro Twin Lite | `/popular-styles/15-retro-twin-lite.png` | `public/popular-styles/15-retro-twin-lite.png` | 142×320 |

Replacing a file at the same path and filename updates the card with no code change. A WebP or AVIF file needs the `thumbnail` string in `src/data/popularStyles.ts` changed to that filename.

## How the cards display them

- The picture sits in a light gray well with a gold line under the picture. That gold line is part of the library card, not the prompt card.
- Wide screens: the well is 148px tall and the image is drawn 132px tall, `object-fit: contain`, max width 92%.
- Narrow screens: the well is 132px tall and the image is drawn 116px tall, same fit.
- Five columns from 1100px wide, three columns from 700px, two columns on phones.
- Library images use `loading="lazy"`.

## Recommended drop-in render

- One full door unit per card, straight on, exterior.
- Include the preset’s glass, finish or stain, sidelites, and hardware. No extra transom, and no round top.
- Height 640px (twice the current 320px sources) so the 132px card stays sharp. Width follows the unit. Each preset’s exact width is `libraryExpects.recommendedReplacement.widthPx` in `spec.json` (about 284–310px for a single door, about 506–522px with two sidelites, 570px for Savannah, 584px for the French double).
- WebP, or AVIF plus WebP. Keep the subject on a plain light background.
- Name them with the same stem as the table (`01-modern-farmhouse.webp`, and so on). The library currently requests the PNG filename, format, and on-screen height listed in each preset’s `libraryExpects` object.

The preset each render must match is in `spec.json`.
