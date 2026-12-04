# Find My Door master matrix (catalog validated)

Version 1. Configuration lives in `src/features/find-my-door/findMyDoorDesignMatrix.v1.ts` (`DESIGN_MATRIX_VERSION = 1`). The owner workbook is stored unchanged in `docs/find-my-door-master-design-matrix-source.md`. The canonical design reference is `docs/HGI_Find_My_Door_Master_Design_Matrix_validated.xlsx`. The live catalog and the detected entrance still win over any row in the workbook.

The engine builds a pool of complete entrances (door, line, grain, finish, glass, grid, sidelite, hardware, jamb) and then draws three with a seeded random choice. A better match is more likely. The same seed and the same inputs always return the same three doors.

Diversity weights, applied only when another suitable configuration exists: door shape 30, color 25, glass 15, sidelite 15, hardware 10, material 5.

## Eligible door pools

A “shape” is the silhouette, not the product code. Six-panel, eight-panel, and nine-panel (`S1`, `E1`, `N1`) are one shape. `F48` and `F482` are one shape. `F` is full glass, `F848` and `S836` are twin lites, `3STEP` and `F4` are step lites.

| Aesthetic | Lots of light | Some light | Full privacy |
| --- | --- | --- | --- |
| Timeless & Classic | 4 codes, 3 shapes: F, F48, F482, F848 | 5 codes, 3 shapes: S, S2, F48, S4, CR14 | 5 codes, 3 shapes: S1, E1, N1, S, F48 |
| Warm & Welcoming | 4 codes, 3 shapes: F48, F482, F, F848 | 5 codes, 3 shapes: CR14, CR14PL, S, S2, F48 | 4 codes, 3 shapes: 2PPLSS, S1, 3PNG, SHAK2 |
| Bold Statement | 3 codes, 3 shapes: F, F848, F48 | 4 codes, 3 shapes: 3STEP, F4, S836, S | 3 codes, 3 shapes: F1, SHAK2, 2PPLSS |
| Clean & Modern | 3 codes, 3 shapes: F, F848, F482 | 4 codes, 3 shapes: S836, 3STEP, F4, S | 3 codes, 3 shapes: F1, SHAK2, 2PNGSS |
| Rustic Farmhouse | 4 codes, 3 shapes: F48, F482, F, F848 | 4 codes, 3 shapes: CR14, CR14PL, S, F48 | 3 codes, 3 shapes: 2PPLSS, SHAK2, S1 |
| Coastal & Light | 4 codes, 3 shapes: F, F48, F482, F848 | 4 codes, 3 shapes: S, CR14, S2, F48 | 3 codes, 3 shapes: SHAK2, S1, 2PNGSS |

Each code is then expanded across a paintable line and, when the palette includes stain, a Signature grain. Up to two finishes are kept in each palette direction, with three hardware models and two glass treatments. Only combinations the Door Builder accepts stay in the pool.

## Example sets

Seed `master-matrix-example`. Diversity is 1 when every compared pair differs on every dimension, and lower when a dimension had to stay the same (for example a single door has no sidelite to vary). Jamb and glass frame match the door.

### Timeless & Classic, lots of light

White colonial, sidelites on both sides. Diversity 0.93.

| Door | Line / grain | Finish | Glass / grid | Sidelite | Hardware | Jamb |
| --- | --- | --- | --- | --- | --- | --- |
| F482 three-quarter | Signature cherry | Tobacco Road (`stain-tobacco-road`) | Clear with grids, 6 Lite (`f48-clear-grids`) | f48sl, clear with grids, 6 Lite | Schlage Camelot Handleset, Matte Black | Tobacco Road |
| F full glass | Smooth steel | Navy (`paint-navy`) | Clear, no grids (`f-clear-no-grids`) | fsl, clear, no grids | Schlage Plymouth Handleset, Matte Black | Navy |
| F848 twin lite | Smooth steel | Eggshell (`paint-eggshell`) | Cadence (`cadence`) | f48sl, clear, no grids | Schlage Georgian Knob with Deadbolt, Satin Nickel | Eggshell |

### Warm & Welcoming, some light

Craftsman, natural wood and stone, sidelites on both sides. Diversity 0.95.

| Door | Line / grain | Finish | Glass / grid | Sidelite | Hardware | Jamb |
| --- | --- | --- | --- | --- | --- | --- |
| F48 three-quarter | Signature mahogany | Cinnamon (`stain-cinnamon`) | Clear with grids, 4 Lite (`f48-clear-grids`) | f48sl, clear with grids, 4 Lite | Schlage Georgian Knob with Deadbolt, Matte Black | Cinnamon |
| CR14 craftsman | Signature fir | Coastal Plain (`paint-coastal-plain`) | Clear (`clear`) | cr14sl, clear | Schlage Camelot Handleset, Satin Nickel | Coastal Plain |
| S half lite | Paintable steel, oak | Eggshell (`paint-eggshell`) | Clear (`s-clear-no-grids`) | ssl, clear, no grids | Schlage Plymouth Handleset, Satin Nickel | Eggshell |

### Bold Statement, some light

Dark modern, single door, no sidelites. Diversity 0.83. Sidelites are not added just to make the three doors differ.

| Door | Line / grain | Finish | Glass / grid | Hardware | Jamb |
| --- | --- | --- | --- | --- | --- |
| S half lite | Signature cherry | Black Cherry (`stain-black-cherry`) | Clear (`s-clear-no-grids`) | Schlage Century Handleset, Matte Black | Black Cherry |
| 3STEP step lite | Smooth steel | Pewter (`paint-pewter`) | Cubed (`cubed`) | Baldwin Santa Cruz, Matte Black | Pewter |
| S836 twin lite | Smooth steel | Black (`paint-black`) | Cumulus (`cumulus`) | Schlage Camelot Handleset, Matte Black | Black |

### Clean & Modern, lots of light

Dark modern, sidelites on both sides. Diversity 0.93.

| Door | Line / grain | Finish | Glass / grid | Sidelite | Hardware | Jamb |
| --- | --- | --- | --- | --- | --- | --- |
| F482 three-quarter | Signature cherry | French Roast (`stain-french-roast`) | Clear with grids, 4 Lite (`f48-clear-grids`) | f48sl, clear with grids, 4 Lite | Schlage Latitude Lever with Deadbolt, Matte Black | French Roast |
| F full glass | Smooth steel | Eggshell (`paint-eggshell`) | Clear, no grids (`f-clear-no-grids`) | fsl, clear, no grids | Baldwin Santa Cruz, Satin Nickel | Eggshell |
| F848 twin lite | Smooth steel | Black (`paint-black`) | Cadence (`cadence`) | f48sl, clear, no grids | Schlage Century Handleset, Matte Black | Black |

### Rustic Farmhouse, lots of light

White farmhouse with black trim, sidelites on both sides. Diversity 0.93.

| Door | Line / grain | Finish | Glass / grid | Sidelite | Hardware | Jamb |
| --- | --- | --- | --- | --- | --- | --- |
| F848 twin lite | Paintable steel, oak | Natural Gold (`stain-natural-gold`) | Cadence (`cadence`) | f48sl, clear, no grids | Schlage Camelot Handleset, Matte Black | Natural Gold |
| F full glass | Paintable steel, oak | Forest (`paint-forest`) | Clear, no grids (`f-clear-no-grids`) | fsl, clear, no grids | Schlage Georgian Knob with Deadbolt, Matte Black | Forest |
| F48 three-quarter | Signature mahogany | White (`paint-white`) | Clear with grids, 4 Lite (`f48-clear-grids`) | f48sl, clear with grids, 4 Lite | Schlage Plymouth Handleset, Satin Nickel | White |

### Coastal & Light, lots of light

Light blue siding, white trim, sidelites on both sides. Diversity 0.93.

| Door | Line / grain | Finish | Glass / grid | Sidelite | Hardware | Jamb |
| --- | --- | --- | --- | --- | --- | --- |
| F482 three-quarter | Signature cherry | Toasted Caramel (`stain-toasted-caramel`) | Clear (`f48-clear-no-grids`) | f48sl, clear, no grids | Schlage Century Handleset, Matte Black | Toasted Caramel |
| F full glass | Smooth steel | Coastal Plain (`paint-coastal-plain`) | Clear with grids, 4 Lite (`f-clear-grids`) | fsl, clear with grids, 4 Lite | Schlage Plymouth Handleset, Satin Nickel | Coastal Plain |
| F848 twin lite | Smooth steel | White (`paint-white`) | Cadence (`cadence`) | f48sl, clear, no grids | Schlage Latitude Lever with Deadbolt, Satin Nickel | White |

## Corrections to the workbook

| Workbook item | What the catalog required |
| --- | --- |
| F48 and F482 listed as two “lots of light” choices | They are the same three-quarter silhouette. `F848` (twin lite) was added, at a lower weight, to Timeless, Warm, Rustic, and Coastal lots of light so the third door can be a different shape. Bold and Modern already included it. |
| Timeless “some light” is mostly half lites (S, S2, S4) | `CR14` was added so a craftsman door can be the third shape. |
| Warm, Rustic, and Coastal “some light” had only two shapes | `F48` was added as the third shape. |
| Bold and Modern “some light” paired the step lite with itself (3STEP and F4) | `S` (half lite) was added as the third shape. |
| Timeless full privacy was only S1, E1, and N1 | Those three are one raised-panel shape. `S` and `F48` were added and are offered only with privacy glass, so the entrance stays opaque. |
| Warm full privacy paired 2PPLSS with 3PNG | Both are plank doors. `SHAK2` was added as the third shape. |
| Schlage “Dark Bronze” | Schlage Georgian, Plymouth, Camelot, Century, and Latitude do not offer Dark Bronze. They offer Satin Nickel and Matte Black. Dark Bronze is used on Baldwin Adirondack and Longview. Venetian Bronze is used on Baldwin Napa, La Jolla, and Santa Cruz. |
| Model names | Catalog names are Georgian Knob with Deadbolt, Plymouth Handleset, Camelot Handleset, Century Handleset, Latitude Lever with Deadbolt, and the Baldwin series names Adirondack, Napa, La Jolla, Santa Cruz, and Longview. Schlage handing is Left. Baldwin handing is Right. |
| S2SL on every panel door | The narrow sidelite `s2sl` only offers clear glass. Full privacy never uses it. The next slab that offers privacy glass (usually `ssl` or `fsl`) is used instead. |
| 2PPLSS prefers S2SL | 2PPLSS is Signature cherry only. That family does not include `s2sl`. A cherry-compatible slab is used. |
| F764 | Listed only as a sidelite companion of the full lite, not as its own main-door row. It was not added as a recommended main door. |
| Glass “Craftsman divided lites” | There is no separate grid SKU with that name. Craftsman doors (CR14, CR14PL) carry the divided lite in the slab. Other grids resolve to real ids: `f-clear-grids`, `f48-clear-grids`, `s-clear-grids`, with 6 Lite for Timeless, 8 Lite for Bold, and 4 Lite for the other themes. |
| Decorative and textured glass | Resolved to live ids such as `cadence`, `cubed`, and `cumulus` when that door offers them. Lots of light and some light do not use privacy glass. Full privacy uses privacy ids such as `chinchilla` on the door and the sidelite. |
| Red brick | The workbook asks for black, navy, forest, or warm wood. The previous ranker treated brick like a dark wall and preferred a light door. Brick now raises dark and wood finishes. |
| Round-top doors | Still excluded. Unknown or low-confidence entrances still ask for confirmation and return no doors. |
| Jamb and glass frame | They match the selected door. A contrasting jamb was not approved. |
| Transom | Still detected and kept in the reading. It does not change the product, and it does not change the saved seed. |

Every finish id in the workbook exists. A finish is used only on a line that offers it. Smooth steel and brushed fiberglass are paint only. Signature and the paintable steel line can take stain.

## How a set stays put

The saved set, including the order of the three doors, is stored in `sessionStorage` under `hgi-find-my-door-recommendation-seeds`. The photo reading is saved beside it under `hgi-find-my-door-analysis`, keyed by the photo hash, so a refresh does not ask the model to read the picture again. The key is the photo hash, the aesthetic, the glass preference, the door type (single or double), the sidelite side, and the opening shape. The same key reloads the same three doors in the same order, so switching cards, going back, changing tabs, or refreshing does not draw again.

Each door code keeps its stronger paint, stain, and hardware combinations. A configuration has to score at least half of the best configuration of that same door and color direction (`SUITABILITY_FLOOR`). The draw is weighted by the house, the aesthetic, and the glass preference. It is not an even random pick.

When two doors would share a silhouette, and no other suitable shape exists, the set still returns and records `family` in its relaxations. The same report is used for color, glass, sidelite, hardware, and material, and for `repeated-current` when a new set has to reuse a door that is already on screen.

A new set is created only when that key changes (a different photo, aesthetic, glass preference, or confirmed entrance) or when the homeowner asks for more doors. There is no button for that yet.

A future **Show me more doors** button would call `requestMoreRecommendations` and replace the cards. It passes the photo key, aesthetic, glass preference, confirmed entrance, and the house reading already on the page:

```ts
const next = requestMoreRecommendations({ photoKey, mood, light, structure, house })
setRecommendations(next.doors)
setSelected(0)
```

`next.relaxations` lists any diversity target that could not be met. The call uses a new seed, skips the doors now on screen when other suitable doors exist, and does not fetch `/api/recommend-door` or `/api/submit-door-builder`. Pictures already made with **On my house** stay in the house-image cache. If one of those doors comes back, its picture is reused.

The photo is still analyzed once per photo hash. The house color, trim, and architecture already come back in that one reading, so the vision request was not given new fields and no second call was added. The server still only reads the photo. The browser’s seeded draw is what picks the doors.

## Limitations

- A single door cannot vary the sidelite. The score reports that instead of inventing sidelites.
- Two three-quarter doors, or two half lites, are not treated as different designs.
- `s2sl` cannot be a privacy sidelite. Some panel doors therefore use `ssl` or `fsl`.
- Signature-only doors such as 2PPLSS cannot take every paint in the palette. The draw uses a finish that line actually offers.
- When a shape has no unused color left, the next door may repeat a palette. It still will not repeat a finish if another finish exists.
- French doors do not offer every slab. A privacy double opening uses the panel doors that resolve as a pair.
