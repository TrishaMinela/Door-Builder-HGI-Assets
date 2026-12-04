# HGI Find My Door Master Design Matrix

Source text of `HGI_Find_My_Door_Master_Design_Matrix.xlsx` (owner workbook, version 1.0). This file is the proposed design reference. The catalog-validated translation is `docs/find-my-door-master-matrix.md` and `src/features/find-my-door/findMyDoorDesignMatrix.v1.ts`.

## Sheet: Read me

HGI | Find My Door design reference

Version 1.0 • Proposed design rules • Catalog validation required before implementation

| Topic | Instruction / reference |
| --- | --- |
| Purpose | Create three visually distinct, cohesive entrance designs tailored to the uploaded house, selected aesthetic and light/privacy preference. |
| Authority | This workbook defines proposed design preferences, not guaranteed product compatibility. The live HGI catalog and structural rules take precedence. |
| Main Doors | 18 theme/light pools; preferred and complementary candidates. |
| Finishes | Three palette directions per theme; house-aware weighted sampling. |
| Hardware | Named model pools and finish preferences; validate model/finish/handing combinations. |
| Sidelites | Main-door family preferences; preserve detected side and count. |
| Glass and Grids | Theme-level treatment pools, not exact SKU lists. Resolve actual IDs from inventory. |
| House Context | Exterior colors/materials adjust probabilities, not fixed outcomes. |
| Selection Rules | Hard filters, weighted sampling, diversity, stable session and fallback policy. |
| QA | Acceptance tests and required validation evidence. |
| Source — current weights | https://github.com/TrishaMinela/Door-Builder-HGI-Assets/blob/visualizer/src/features/find-my-door/aestheticWeights.ts |
| Source — product names | https://github.com/TrishaMinela/Door-Builder-HGI-Assets/blob/visualizer/src/data/productDisplayNames.ts |
| Source — original recipes | https://github.com/TrishaMinela/Door-Builder-HGI-Assets/blob/visualizer/src/features/find-my-door/recipes.ts |
| Status | Proposed expanded classifications based on previous discussion and repository files. Full inventory, exact glass/grid IDs, and cross-product compatibility have not been independently validated. |
| Implementation | Use workbook as a design reference; translate into versioned configuration data. Document all adjustments and obtain approval before merge. |

## Sheet: Main Doors

One row per theme, light preference and style code. Weights are proposed starting values, not compatibility guarantees.

| Aesthetic | Light preference | Style code | Preference | Weight | Validation |
| --- | --- | --- | --- | --- | --- |
| Timeless & Classic | Lots of light | F | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Timeless & Classic | Lots of light | F48 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Timeless & Classic | Lots of light | F482 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Timeless & Classic | Some light | S | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Timeless & Classic | Some light | S2 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Timeless & Classic | Some light | F48 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Timeless & Classic | Some light | S4 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Timeless & Classic | Full privacy | S1 | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Timeless & Classic | Full privacy | E1 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Timeless & Classic | Full privacy | N1 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Warm & Welcoming | Lots of light | F48 | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Warm & Welcoming | Lots of light | F482 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Warm & Welcoming | Lots of light | F | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Warm & Welcoming | Some light | CR14 | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Warm & Welcoming | Some light | CR14PL | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Warm & Welcoming | Some light | S | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Warm & Welcoming | Some light | S2 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Warm & Welcoming | Full privacy | 2PPLSS | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Warm & Welcoming | Full privacy | S1 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Warm & Welcoming | Full privacy | 3PNG | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Bold Statement | Lots of light | F | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Bold Statement | Lots of light | F848 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Bold Statement | Lots of light | F48 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Bold Statement | Some light | 3STEP | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Bold Statement | Some light | F4 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Bold Statement | Some light | S836 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Bold Statement | Full privacy | F1 | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Bold Statement | Full privacy | SHAK2 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Bold Statement | Full privacy | 2PPLSS | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Clean & Modern | Lots of light | F | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Clean & Modern | Lots of light | F848 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Clean & Modern | Lots of light | F482 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Clean & Modern | Some light | S836 | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Clean & Modern | Some light | 3STEP | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Clean & Modern | Some light | F4 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Clean & Modern | Full privacy | F1 | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Clean & Modern | Full privacy | SHAK2 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Clean & Modern | Full privacy | 2PNGSS | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Rustic Farmhouse | Lots of light | F48 | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Rustic Farmhouse | Lots of light | F482 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Rustic Farmhouse | Lots of light | F | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Rustic Farmhouse | Some light | CR14 | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Rustic Farmhouse | Some light | CR14PL | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Rustic Farmhouse | Some light | S | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Rustic Farmhouse | Full privacy | 2PPLSS | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Rustic Farmhouse | Full privacy | SHAK2 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Rustic Farmhouse | Full privacy | S1 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Coastal & Light | Lots of light | F | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Coastal & Light | Lots of light | F48 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Coastal & Light | Lots of light | F482 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Coastal & Light | Some light | S | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Coastal & Light | Some light | CR14 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Coastal & Light | Some light | S2 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Coastal & Light | Full privacy | SHAK2 | Preferred | 10 | Validate actual line, glass, opening and sidelites |
| Coastal & Light | Full privacy | S1 | Complementary | 8 | Validate actual line, glass, opening and sidelites |
| Coastal & Light | Full privacy | 2PNGSS | Complementary | 8 | Validate actual line, glass, opening and sidelites |

## Sheet: Finishes

Sample across eligible palettes; do not select the same color for all three designs. IDs are candidate mappings to verify.

| Aesthetic | Palette | Type | Finish | Candidate ID | Status |
| --- | --- | --- | --- | --- | --- |
| Timeless & Classic | Light neutral | Paint | White | paint-white | Candidate — validate ID and material |
| Timeless & Classic | Light neutral | Paint | Eggshell | paint-eggshell | Candidate — validate ID and material |
| Timeless & Classic | Dark / accent | Paint | Black | paint-black | Candidate — validate ID and material |
| Timeless & Classic | Dark / accent | Paint | Navy | paint-navy | Candidate — validate ID and material |
| Timeless & Classic | Dark / accent | Paint | Iron Ore | paint-iron-ore | Candidate — validate ID and material |
| Timeless & Classic | Natural wood | Stain | Black Cherry | stain-black-cherry | Candidate — validate ID and material |
| Timeless & Classic | Natural wood | Stain | Tobacco Road | stain-tobacco-road | Candidate — validate ID and material |
| Warm & Welcoming | Light neutral | Paint | Cozy Cottage | paint-cozy-cottage | Candidate — validate ID and material |
| Warm & Welcoming | Light neutral | Paint | Eggshell | paint-eggshell | Candidate — validate ID and material |
| Warm & Welcoming | Light neutral | Paint | White | paint-white | Candidate — validate ID and material |
| Warm & Welcoming | Dark / accent | Paint | Forest | paint-forest | Candidate — validate ID and material |
| Warm & Welcoming | Dark / accent | Paint | Coastal Plain | paint-coastal-plain | Candidate — validate ID and material |
| Warm & Welcoming | Natural wood | Stain | Nutmeg | stain-nutmeg | Candidate — validate ID and material |
| Warm & Welcoming | Natural wood | Stain | Cinnamon | stain-cinnamon | Candidate — validate ID and material |
| Warm & Welcoming | Natural wood | Stain | Toasted Caramel | stain-toasted-caramel | Candidate — validate ID and material |
| Bold Statement | Light neutral | Paint | White | paint-white | Candidate — validate ID and material |
| Bold Statement | Light neutral | Paint | Pewter | paint-pewter | Candidate — validate ID and material |
| Bold Statement | Dark / accent | Paint | Navy | paint-navy | Candidate — validate ID and material |
| Bold Statement | Dark / accent | Paint | Black | paint-black | Candidate — validate ID and material |
| Bold Statement | Dark / accent | Paint | Forest | paint-forest | Candidate — validate ID and material |
| Bold Statement | Dark / accent | Paint | Iron Ore | paint-iron-ore | Candidate — validate ID and material |
| Bold Statement | Natural wood | Stain | Black Cherry | stain-black-cherry | Candidate — validate ID and material |
| Bold Statement | Natural wood | Stain | French Roast | stain-french-roast | Candidate — validate ID and material |
| Clean & Modern | Light neutral | Paint | White | paint-white | Candidate — validate ID and material |
| Clean & Modern | Light neutral | Paint | Pewter | paint-pewter | Candidate — validate ID and material |
| Clean & Modern | Light neutral | Paint | Eggshell | paint-eggshell | Candidate — validate ID and material |
| Clean & Modern | Dark / accent | Paint | Black | paint-black | Candidate — validate ID and material |
| Clean & Modern | Dark / accent | Paint | Iron Ore | paint-iron-ore | Candidate — validate ID and material |
| Clean & Modern | Dark / accent | Paint | Navy | paint-navy | Candidate — validate ID and material |
| Clean & Modern | Natural wood | Stain | French Roast | stain-french-roast | Candidate — validate ID and material |
| Clean & Modern | Natural wood | Stain | Tobacco Road | stain-tobacco-road | Candidate — validate ID and material |
| Rustic Farmhouse | Light neutral | Paint | White | paint-white | Candidate — validate ID and material |
| Rustic Farmhouse | Light neutral | Paint | Cozy Cottage | paint-cozy-cottage | Candidate — validate ID and material |
| Rustic Farmhouse | Dark / accent | Paint | Forest | paint-forest | Candidate — validate ID and material |
| Rustic Farmhouse | Dark / accent | Paint | Black | paint-black | Candidate — validate ID and material |
| Rustic Farmhouse | Dark / accent | Paint | Iron Ore | paint-iron-ore | Candidate — validate ID and material |
| Rustic Farmhouse | Natural wood | Stain | Nutmeg | stain-nutmeg | Candidate — validate ID and material |
| Rustic Farmhouse | Natural wood | Stain | Cinnamon | stain-cinnamon | Candidate — validate ID and material |
| Rustic Farmhouse | Natural wood | Stain | Natural Gold | stain-natural-gold | Candidate — validate ID and material |
| Coastal & Light | Light neutral | Paint | White | paint-white | Candidate — validate ID and material |
| Coastal & Light | Light neutral | Paint | Eggshell | paint-eggshell | Candidate — validate ID and material |
| Coastal & Light | Light neutral | Paint | Pewter | paint-pewter | Candidate — validate ID and material |
| Coastal & Light | Dark / accent | Paint | Coastal Plain | paint-coastal-plain | Candidate — validate ID and material |
| Coastal & Light | Dark / accent | Paint | Navy | paint-navy | Candidate — validate ID and material |
| Coastal & Light | Natural wood | Stain | Natural Gold | stain-natural-gold | Candidate — validate ID and material |
| Coastal & Light | Natural wood | Stain | Toasted Caramel | stain-toasted-caramel | Candidate — validate ID and material |

## Sheet: Hardware

Model names are referenced in existing weights. Proposed cross-theme assignments and finish combinations require validation.

| Aesthetic | Schlage model pool | Baldwin model pool | Preferred finishes | Pairing rule |
| --- | --- | --- | --- | --- |
| Timeless & Classic | Georgian, Plymouth, Camelot | Adirondack, Napa | Satin Nickel, Dark Bronze, Matte Black | Match or contrast door; validate model, finish, handing and lock prep. |
| Warm & Welcoming | Camelot, Georgian, Plymouth | Napa, La Jolla, Adirondack | Venetian Bronze, Dark Bronze, Satin Nickel | Match or contrast door; validate model, finish, handing and lock prep. |
| Bold Statement | Camelot, Century | Santa Cruz, Longview | Matte Black, Dark Bronze, Satin Nickel | Match or contrast door; validate model, finish, handing and lock prep. |
| Clean & Modern | Century, Latitude | Santa Cruz, La Jolla | Matte Black, Satin Nickel | Match or contrast door; validate model, finish, handing and lock prep. |
| Rustic Farmhouse | Plymouth, Camelot, Georgian | Longview, Adirondack, Napa | Dark Bronze, Venetian Bronze, Matte Black | Match or contrast door; validate model, finish, handing and lock prep. |
| Coastal & Light | Latitude, Century, Plymouth | La Jolla, Santa Cruz | Satin Nickel, Matte Black | Match or contrast door; validate model, finish, handing and lock prep. |

## Sheet: Sidelites

Preserve the original opening: none, left, right, both; preserve transom in image. Never add sidelites for variety.

| Main door codes | Preferred sidelite | Alternative candidates | Rule |
| --- | --- | --- | --- |
| F, F764 | FSL | F48SL | Validate with actual material, line, slab, glass, grids and side placement. |
| F48, F482, F848 | F48SL | FSL, SSL | Validate with actual material, line, slab, glass, grids and side placement. |
| S, S2, S836 | SSL | S2SL, F48SL | Validate with actual material, line, slab, glass, grids and side placement. |
| CR14, CR14PL | CR14SL | SSL, S2SL | Validate with actual material, line, slab, glass, grids and side placement. |
| S1, E1, N1 | S2SL | SSL | Validate with actual material, line, slab, glass, grids and side placement. |
| F1, SHAK2, 2PPLSS | S2SL | FSL, SSL | Validate with actual material, line, slab, glass, grids and side placement. |
| 3STEP, F4 | F48SL | FSL, SSL | Validate with actual material, line, slab, glass, grids and side placement. |
| Other eligible codes | Catalog-compatible family | Select by proportions and theme | Validate with actual material, line, slab, glass, grids and side placement. |

## Sheet: Glass and Grids

Design categories only; use exact live catalog IDs and validate privacy of the entire entrance, including sidelites.

| Aesthetic | Glass design pool | Grid pattern pool | Selection restriction |
| --- | --- | --- | --- |
| Timeless & Classic | Clear, decorative, traditional privacy | 4 Lite, 6 Lite, 8 Lite, no grids | Lots: larger light-transmitting glass; some: moderate; full privacy: no transparent sightline. |
| Warm & Welcoming | Decorative, textured, clear | Craftsman divided lites, 4 Lite, 6 Lite, no grids | Lots: larger light-transmitting glass; some: moderate; full privacy: no transparent sightline. |
| Bold Statement | Clear, striking decorative, textured | 8 Lite, distinctive geometric patterns, no grids | Lots: larger light-transmitting glass; some: moderate; full privacy: no transparent sightline. |
| Clean & Modern | Clear, frosted, minimalist privacy | Simple linear patterns, no grids | Lots: larger light-transmitting glass; some: moderate; full privacy: no transparent sightline. |
| Rustic Farmhouse | Clear, Craftsman, textured | Craftsman divided lites, 4 Lite, 6 Lite | Lots: larger light-transmitting glass; some: moderate; full privacy: no transparent sightline. |
| Coastal & Light | Clear, lightly textured, decorative | 4 Lite, 6 Lite, no grids | Lots: larger light-transmitting glass; some: moderate; full privacy: no transparent sightline. |

## Sheet: House Context

These cues modify weights within the selected aesthetic; they do not override homeowner preferences.

| Detected exterior | Suitable directions | Additional rule |
| --- | --- | --- |
| White or cream siding | Dark contrast; accent; natural wood | Consider trim, architectural style, contrast and material; avoid clashing colors. |
| Dark gray or black siding | Light neutral; warm wood; complementary accent | Consider trim, architectural style, contrast and material; avoid clashing colors. |
| Light gray siding | Navy; black; white; green; warm wood | Consider trim, architectural style, contrast and material; avoid clashing colors. |
| Red brick | Black; navy; forest; warm wood | Consider trim, architectural style, contrast and material; avoid clashing colors. |
| Light brick | Dark contrast; earthy tones; natural wood | Consider trim, architectural style, contrast and material; avoid clashing colors. |
| Natural stone | Earthy colors; warm wood; muted neutrals | Consider trim, architectural style, contrast and material; avoid clashing colors. |
| Beige or tan siding | Black; forest; navy; complementary wood | Consider trim, architectural style, contrast and material; avoid clashing colors. |
| Blue siding | White; natural wood; complementary dark tones | Consider trim, architectural style, contrast and material; avoid clashing colors. |
| Green siding | Cream; natural wood; black | Consider trim, architectural style, contrast and material; avoid clashing colors. |
| Natural wood exterior | Complementary wood; black; cream; muted accent | Consider trim, architectural style, contrast and material; avoid clashing colors. |

## Sheet: Selection Rules

Proposed implementation policy. Diversity weights apply to eligible complete configurations only.

| Dimension / rule | Weight % | Implementation guidance |
| --- | --- | --- |
| Main door design | 30 | Compare visible layout/family, not just code. |
| Color / stain | 25 | Different visual color directions where feasible. |
| Glass and grids | 15 | Compare treatment and layout, respecting privacy. |
| Sidelite design | 15 | Vary compatible slab and glass; preserve position. |
| Hardware | 10 | Vary model or finish; coordinate with palette. |
| Material and grain | 5 | Vary only where valid and visible. |
| Total | 100 | Must total 100%. |
| Hard filters |  | Structure, catalog validity, light/privacy, no round-top doors. No unfiltered fallback. |
| Candidate pool |  | Enumerate multiple valid options per component, not just top-scoring component. Validate complete configurations with builder resolver. |
| Suitability |  | Use theme weights, house cues, material/grain and cohesive glass/sidelite/hardware pairing. Preferred candidates higher probability than complementary ones. |
| Weighted sampling |  | Sample without replacement among strong candidates. For second/third selection, penalize similarity to all previous picks. Use a minimum suitability floor; tune using QA. |
| Diversity targets |  | Aim for three different main designs and finish colors, plus different sidelites/hardware/glass where suitable. Do not force differences that break fit or privacy. |
| Session stability |  | Persist seed and resolved recommendations keyed by photo and preferences; do not reshuffle on refresh, back or tab switch. |
| New set |  | Only on changed photo/preferences or explicit new recommendations; reuse valid photo analysis. |
| Fallback |  | Relax diversity targets only when necessary; never relax hard filters. Return fewer if necessary and report limiting constraints. |
| Material and finish |  | Use live line/grain and finish compatibility. Jamb/frame match selected door unless a valid intentional contrasting finish is approved. |

## Sheet: QA

Required before approval. Use safe test mode and mock photo analysis; no production test leads.

| Test | Expected result | Status |
| --- | --- | --- |
| Catalog audit | Resolve every candidate code, finish, glass, grid, line, hardware and sidelite; document removed or added options. | Not run |
| All themes / light levels | Exercise all six themes and three light preferences across supported openings. | Not run |
| Single, double, sidelites | Preserve detected opening and sidelite side/count; transom preserved; no round-top products. | Not run |
| Full privacy | No transparent sightline through door or sidelites. | Not run |
| Visual diversity | Compare side-by-side renderings; distinct door designs, colors, hardware and sidelites where feasible. | Not run |
| House context | Different exterior colors/materials influence selection probabilities; theme remains recognizable. | Not run |
| Repeated sessions | Different seeds can yield different suitable sets; same seed and inputs remain stable. | Not run |
| Navigation and refresh | No reshuffle, duplicate lead, or repeat photo analysis. | Not run |
| Low confidence / fallback | Request confirmation; no incompatible recommendations. | Not run |
| Builder handoff | Each resolved configuration loads exactly as selected. | Not run |
| Regression | Existing Door Builder, AI Visualizer, Dealer Mode and lead routing unaffected. | Not run |
| Review evidence | Provide screenshots, actual resolved IDs, diversity metrics, pool sizes, exceptions and preview before merge. | Not run |
