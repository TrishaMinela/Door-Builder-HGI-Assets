import { POPULAR_STYLES } from '../src/data/popularStyles'
import { resolvePopularStyleCard } from '../src/data/popularStyleCard'
import { renderPdfProduct } from '../src/utils/pdfProductRenderer'

Object.assign(window, {
  popularStyleCount: POPULAR_STYLES.length,
  async renderPopularStyleCard(index: number) {
    const preset = POPULAR_STYLES[index]
    if (!preset) throw new Error(`Unknown popular style ${index}`)
    const card = resolvePopularStyleCard(preset)
    // The overlay is already the pattern file. Do not ask the renderer to tint SDL bars;
    // light-paint grid visibility is a separate task.
    const rendered = await renderPdfProduct(card.configuration, {
      glass: card.glass,
      jambFinish: card.finish,
      glassFrameFinish: card.finish,
    })
    return { id: card.id, file: preset.thumbnail, overlay: card.glassOverlay, dataUrl: rendered.dataUrl, width: rendered.width, height: rendered.height }
  },
})
