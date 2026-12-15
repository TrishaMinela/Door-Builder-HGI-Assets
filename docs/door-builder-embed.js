// Load once with defer on the dealer website.
(() => {
  const origin = 'https://www.hgidoorbuilder.com'
  for (const frame of document.querySelectorAll('iframe[data-hgi-door]')) {
    if (new URL(frame.src).origin !== origin) continue
    function measure() {
      frame.contentWindow?.postMessage({ type: 'hgi:measure', version: 1 }, origin)
    }
    window.addEventListener('message', ({ source, origin: sender, data }) => {
      if (sender !== origin || source !== frame.contentWindow) return
      if (data?.type !== 'hgi:height' || data.version !== 1) return
      if (!Number.isSafeInteger(data.height) || data.height < 1 || data.height > 30000) return
      frame.style.height = data.height + 'px'
    })
    frame.addEventListener('load', measure)
    window.addEventListener('pageshow', measure)
    measure()
  }
})()
