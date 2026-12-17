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
    // Growing the frame must not drag a dealer page that is still at the top.
    frame.style.overflowAnchor = 'none'
    function measure() {
      frame.contentWindow?.postMessage({ type: 'hgi:measure', version: 1 }, origin)
    }
    window.addEventListener('message', ({ source, origin: sender, data }) => {
      if (sender !== origin || !source || source !== frame.contentWindow) return
      if (data?.type !== 'hgi:height' || data.version !== 1 || Object.keys(data).length !== 3) return
      if (!Number.isSafeInteger(data.height) || data.height < 1 || data.height > 30000) return
      const wasAtTop = window.scrollY === 0
      frame.style.height = data.height + 'px'
      if (!wasAtTop) return
      const keepTop = () => { if (window.scrollY !== 0) window.scrollTo(0, 0) }
      keepTop()
      requestAnimationFrame(keepTop)
    })
    frame.addEventListener('load', measure)
    window.addEventListener('pageshow', measure)
    measure()
  }
})()
