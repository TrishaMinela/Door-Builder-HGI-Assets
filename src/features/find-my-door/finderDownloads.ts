import type { ResolvedRecommendation } from './resolveRecommendation'

const emptyContact = { fullName: '', email: '', phone: '', zip: '', notes: '' }

export function finderDownloadName(title: string, extension: 'png' | 'pdf') {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'door'
  return `hgi-${slug}.${extension}`
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function downloadDataUrl(dataUrl: string, fileName: string) {
  const blob = await fetch(dataUrl).then((response) => response.blob())
  downloadBlob(blob, fileName)
}

/** The recommendation already carries the SDL pattern overlay. The shared renderer is called unchanged. */
export async function finderDoorImage(item: ResolvedRecommendation) {
  const { renderPdfProduct } = await import('../../utils/pdfProductRenderer')
  const rendered = await renderPdfProduct(item.configuration, item.preview)
  return rendered.dataUrl
}

export async function finderConfigurationPdf(item: ResolvedRecommendation, houseImage?: string | null, dealerCompanyName?: string) {
  const doorImage = await finderDoorImage(item)
  const { generateSummaryPdf } = await import('../../utils/pdf')
  const config = item.configuration
  const pdf = await generateSummaryPdf(
    emptyContact,
    config.product,
    config.style,
    config.grain,
    config.finish,
    config.glass,
    config.grid,
    config.hardware,
    config.doorSwing,
    config.sidelites,
    config.sideliteStyle ?? null,
    config.sideliteGlass ?? null,
    {
      jambType: config.jambType === 'clad' ? 'clad' : 'timber',
      jambFinishType: config.jambFinishType === 'stain' ? 'stain' : config.jambFinishType === 'clad' ? 'clad' : 'paint',
      jambFinishColor: config.jambFinishColor ?? config.finish.name,
      jambFinishOverridden: Boolean(config.jambFinishOverridden),
      glassFrameFinishColor: config.glassFrameFinishColor,
    },
    config.doorConfigurationType ?? 'single',
    doorImage,
    config.doubleDoorLockPrep ?? null,
    dealerCompanyName,
  )
  if (houseImage && /^data:image\/(?:png|jpeg|jpg)/i.test(houseImage)) {
    const format = /^data:image\/png/i.test(houseImage) ? 'PNG' : 'JPEG'
    pdf.addPage([595.5, 842.25], 'portrait')
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(16)
    pdf.text('On your house', 40, 48)
    pdf.addImage(houseImage, format, 48, 72, 500, 680)
  }
  return pdf.output('blob')
}
