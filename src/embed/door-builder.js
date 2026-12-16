// Classic external script. Use its own HGI origin so previews stay isolated.
;(() => {
  const script = document.currentScript
  if (!script?.src) return
  const origin = new URL(script.src).origin
  if (!origin.startsWith('https://')) return
  for (const frame of document.querySelectorAll('iframe[data-hgi-door]')) {
    const url = new URL(frame.src, document.baseURI)
    if (url.origin !== origin || !/^\/embed\/[a-z0-9-]+\/?$/.test(url.pathname) || frame.dataset.hgiReady) continue
    frame.dataset.hgiReady = '1'
    function measure() {
      frame.contentWindow?.postMessage({ type: 'hgi:measure', version: 1 }, origin)
    }
    window.addEventListener('message', ({ source, origin: sender, data }) => {
      if (sender !== origin || !source || source !== frame.contentWindow) return
      if (data?.type !== 'hgi:height' || data.version !== 1 || Object.keys(data).length !== 3) return
      if (!Number.isSafeInteger(data.height) || data.height < 1 || data.height > 30000) return
      frame.style.height = data.height + 'px'
    })
    frame.addEventListener('load', measure)
    window.addEventListener('pageshow', measure)
    measure()
  }
})()
