import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { installResize } from '../src/embed/resize'

// Run the real host helper and the iframe observer together without a network or DOM.
const origin = 'https://builder.example'
const host = 'https://dealer.example'
const events = new Map<string, (event: unknown) => void>()
const frames: Array<() => void> = []
const raf = (callback: () => void) => frames.push(callback)
const heights: number[] = []
let height = 730
let notify: () => void
class Observer {
  constructor(callback: () => void) { notify = callback }
  observe() {}
}
const parent = {
  scrollY: 315,
  addEventListener(type: string, fn: (event: unknown) => void) { events.set('parent-' + type, fn) },
  postMessage(data: { height: number }, target: string) {
    assert.equal(target, host)
    heights.push(data.height)
    events.get('parent-message')!({ data, source: child, origin })
  },
  scrollTo() { assert.fail('must not move an already-scrolled dealer page') },
}
const child = {
  parent, ResizeObserver: Observer,
  addEventListener(type: string, fn: (event: unknown) => void) { events.set(type, fn) },
  postMessage(data: unknown, target: string) {
    assert.equal(target, origin)
    events.get('message')!({ source: parent, origin: host, data })
  },
}
Object.assign(globalThis, { window: child, location: { ancestorOrigins: [host] }, requestAnimationFrame: raf, ResizeObserver: Observer })
installResize({ getBoundingClientRect: () => ({ height }) } as HTMLElement)
const frame = { style: { height: '', overflowAnchor: '' }, src: origin + '/embed/tag-exteriors', contentWindow: child, dataset: {}, addEventListener() {} }
runInNewContext(readFileSync('src/embed/door-builder.js', 'utf8'), {
  URL, window: parent, requestAnimationFrame: raf,
  document: { currentScript: { src: origin + '/door-builder-v1.js' }, querySelectorAll: () => [frame] },
})
for (height of [730, 1114, 591, 905, 1232]) {
  for (let n = 0; n < 50; n++) {
    notify!()
    while (frames.length) frames.shift()!()
  }
  assert.equal(frame.style.height, height + 'px')
}
assert.deepEqual(heights, [730, 1114, 591, 905, 1232])
assert.equal(frame.style.overflowAnchor, 'none')
console.log('Stable sizes reported once each. Parent scroll unchanged.')
