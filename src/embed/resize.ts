// Any HTTPS parent may embed. Bind height updates to that immediate parent's
// exact origin and WindowProxy. Messages contain dimensions only.
export function installResize(root: HTMLElement) {
  if (window.parent === window || !window.ResizeObserver) return
  let target = ''
  let last = 0
  let pending = 0
  const schedule = () => {
    if (!target || pending) return
    pending = requestAnimationFrame(() => {
      pending = 0
      const height = Math.ceil(root.getBoundingClientRect().height)
      if (height < 1 || height > 30000 || height === last) return
      last = height
      window.parent.postMessage({ type: 'hgi:height', version: 1, height }, target)
    })
  }
  const observer = new ResizeObserver(schedule)
  observer.observe(root)
  window.addEventListener('message', ({ source, origin, data }) => {
    if (source !== window.parent || !origin.startsWith('https://') || (target && origin !== target)) return
    const directParent = location.ancestorOrigins?.[0]
    if (directParent && directParent !== origin) return
    if (data?.type !== 'hgi:measure' || data.version !== 1 || Object.keys(data).length !== 2) return
    target = origin
    last = 0
    schedule()
  })
  window.addEventListener('pageshow', schedule)
}
