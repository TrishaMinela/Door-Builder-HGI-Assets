import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium, type Page } from 'playwright-core'
import { resultNeedsLetterbox } from '../src/features/home-visualizer/comparisonFit.ts'

assert.equal(resultNeedsLetterbox(1600, 900, 1600, 900), false)
assert.equal(resultNeedsLetterbox(1600, 900, 1599, 900), false)
assert.equal(resultNeedsLetterbox(1600, 900, 1024, 1536), true)
assert.equal(resultNeedsLetterbox(1600, 900, 1024, 1024), true)
assert.equal(resultNeedsLetterbox(0, 900, 1024, 1536), false)

const sliderSource = readFileSync(new URL('../src/features/home-visualizer/CleanupComparisonSlider.tsx', import.meta.url), 'utf8')
const houseSource = readFileSync(new URL('../src/features/find-my-door/HouseRender.tsx', import.meta.url), 'utf8')
const zoomSource = readFileSync(new URL('../src/features/home-visualizer/usePhotoZoom.ts', import.meta.url), 'utf8')
const entranceSource = readFileSync(new URL('../src/features/home-visualizer/EntranceSelector.tsx', import.meta.url), 'utf8')
const composedSource = readFileSync(new URL('../src/features/home-visualizer/ComposedPhotoPreview.tsx', import.meta.url), 'utf8')
assert.equal(sliderSource.includes('[originalSrc, cleanupSrc, resetZoom]'), false)
assert.equal(sliderSource.includes('beginPan'), true)
assert.match(houseSource, /key=\{`\$\{doorKey\}:\$\{cached\}`\}/)
assert.match(zoomSource, /export function usePhotoZoom/)
assert.match(entranceSource, /usePhotoZoom/)
assert.equal(composedSource.includes('beforeAfter={true}'), false)
assert.match(readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8'), /\.entrance-image-stage\{[^}]*overflow:hidden/)

const shots = '/opt/cursor/artifacts/slider-fix'
await mkdir(shots, { recursive: true })
const server = await createServer({ server: { host: '127.0.0.1', port: 5435, strictPort: true } })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', headless: true })

function measure(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector('[data-audit]')!
    const editor = root.querySelector('.cleanup-comparison-editor') as HTMLElement
    const stage = root.querySelector('.cleanup-comparison-stage') as HTMLElement
    const images = [...stage.querySelectorAll('img')] as HTMLImageElement[]
    const handle = root.querySelector('.cleanup-comparison-handle') as HTMLElement
    const divider = root.querySelector('.cleanup-comparison-divider') as HTMLElement
    const zoom = editor.querySelector(':scope > .visualizer-zoom-controls') as HTMLElement
    const external = root.querySelector('.mobile-external-zoom-controls') as HTMLElement
    const box = (node: Element) => {
      const rect = node.getBoundingClientRect()
      return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height }
    }
    const painted = (img: HTMLImageElement) => {
      const rect = img.getBoundingClientRect()
      const fit = getComputedStyle(img).objectFit
      const scale = fit === 'contain' ? Math.min(rect.width / img.naturalWidth, rect.height / img.naturalHeight) : 0
      return {
        fit,
        natural: `${img.naturalWidth}x${img.naturalHeight}`,
        element: box(img),
        paintedAspect: fit === 'contain' ? (img.naturalWidth * scale) / (img.naturalHeight * scale) : rect.width / rect.height,
        naturalAspect: img.naturalWidth / img.naturalHeight,
      }
    }
    const editorBox = box(editor)
    const handleBox = box(handle)
    const stageBox = box(stage)
    const dividerBox = divider.getBoundingClientRect()
    return {
      overflow: getComputedStyle(editor).overflow,
      zoom: zoom?.querySelector('span')?.textContent ?? '',
      value: handle.getAttribute('aria-valuenow'),
      transform: stage.style.transform,
      images: images.map(painted),
      handleInside: handleBox.left >= editorBox.left - 1 && handleBox.right <= editorBox.right + 1 && handleBox.top >= editorBox.top - 1 && handleBox.bottom <= editorBox.bottom + 1,
      editorBox, handleBox, stageBox,
      handleWidth: handleBox.width,
      stageOutside: stageBox.left < editorBox.left - 1 || stageBox.right > editorBox.right + 1 || stageBox.top < editorBox.top - 1 || stageBox.bottom > editorBox.bottom + 1,
      dividerAt: stageBox.width ? ((dividerBox.left + dividerBox.width / 2 - stageBox.left) / stageBox.width) * 100 : null,
      inEditorZoom: getComputedStyle(zoom).display,
      externalZoom: external ? getComputedStyle(external).display : 'missing',
      externalBelow: external ? external.getBoundingClientRect().top >= editorBox.bottom - 2 : false,
    }
  })
}

async function ready(page: Page) {
  await page.waitForFunction(() => [...document.querySelectorAll('[data-audit] .cleanup-comparison-stage img')].length === 2 && [...document.querySelectorAll('[data-audit] .cleanup-comparison-stage img')].every((img) => (img as HTMLImageElement).naturalWidth > 0))
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.addInitScript('window.__name = (fn) => fn')
  const blocked: string[] = []
  page.on('request', (request) => { if (/openai|recommend-door|detect-entrance|generate-door|submit-door/i.test(request.url())) blocked.push(request.url()) })
  await page.goto('http://127.0.0.1:5435/scripts/comparisonSliderHarness.html')
  await page.waitForFunction(() => 'auditSet' in window)
  const set = async (next: { host?: string; after?: string }) => {
    await page.evaluate((value) => (window as unknown as { auditSet: (next: typeof value) => void }).auditSet(value), next)
    await ready(page)
  }

  for (const host of ['find', 'visualizer'] as const) {
    for (const viewport of [{ name: '1440', width: 1440, height: 900 }, { name: '768', width: 768, height: 900 }, { name: '375', width: 375, height: 812 }]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await set({ host, after: 'match' })
      await set({ host, after: 'portrait' })
      await page.waitForFunction(() => {
        const editor = document.querySelector('.cleanup-comparison-editor')?.getBoundingClientRect()
        const handle = document.querySelector('.cleanup-comparison-handle')?.getBoundingClientRect()
        const value = document.querySelector('.cleanup-comparison-handle')?.getAttribute('aria-valuenow')
        if (!editor || !handle || !editor.width) return false
        return value === '50' && handle.left >= editor.left - 1 && handle.right <= editor.right + 1 && handle.top >= editor.top - 1 && handle.bottom <= editor.bottom + 1
      })
      const portrait = await measure(page)
      assert.equal(portrait.images[0].element.width, portrait.images[1].element.width)
      assert.equal(portrait.images[0].element.height, portrait.images[1].element.height)
      assert.equal(portrait.images[1].fit, 'contain')
      assert.ok(Math.abs(portrait.images[1].paintedAspect - portrait.images[1].naturalAspect) < 0.02, `${host} ${viewport.name} painted aspect`)
      assert.equal(portrait.overflow, 'hidden')
      assert.ok(portrait.handleInside, `${host} ${viewport.name} handle at 50 ${JSON.stringify({ editor: portrait.editorBox, handle: portrait.handleBox, stage: portrait.stageBox })}`)
      if (viewport.width <= 375) {
        assert.equal(portrait.inEditorZoom, 'none')
        assert.equal(portrait.externalZoom, 'flex')
        assert.equal(portrait.externalBelow, true)
      } else {
        assert.equal(portrait.inEditorZoom, 'flex')
        assert.equal(portrait.externalZoom, 'none')
      }
      await page.screenshot({ path: `${shots}/${host}-${viewport.name}-mismatch-50.png` })
      const handle = page.locator('.cleanup-comparison-handle')
      await handle.focus()
      await page.keyboard.press('Home')
      const atStart = await measure(page)
      assert.equal(atStart.value, '0')
      assert.ok(atStart.handleInside, `${host} ${viewport.name} handle at 0`)
      assert.ok(Math.abs((atStart.dividerAt ?? 99) - 0) < 1.5)
      await page.screenshot({ path: `${shots}/${host}-${viewport.name}-mismatch-0.png` })
      await page.keyboard.press('End')
      const atEnd = await measure(page)
      assert.equal(atEnd.value, '100')
      assert.ok(atEnd.handleInside, `${host} ${viewport.name} handle at 100`)
      await page.screenshot({ path: `${shots}/${host}-${viewport.name}-mismatch-100.png` })
    }
  }

  await page.setViewportSize({ width: 1440, height: 900 })
  await set({ host: 'visualizer', after: 'match' })
  const matched = await measure(page)
  assert.equal(matched.images[1].fit, 'fill')
  assert.equal(matched.images[0].element.width, matched.images[1].element.width)
  await page.screenshot({ path: `${shots}/visualizer-1440-matched.png` })

  await set({ host: 'find', after: 'portrait' })
  const handle = page.locator('.cleanup-comparison-handle')
  await handle.focus()
  for (let step = 0; step < 15; step += 1) await page.keyboard.press('ArrowRight')
  for (let step = 0; step < 10; step += 1) await page.getByRole('button', { name: 'Zoom in' }).first().click()
  const zoomed = await measure(page)
  assert.equal(zoomed.zoom, '200%')
  assert.equal(zoomed.value, '80')
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined)))))
  const resized = await measure(page)
  assert.equal(resized.zoom, '200%', 'resize must keep the zoom')
  assert.equal(resized.value, '80', 'resize must keep the slider')
  assert.equal(resized.handleInside, true)
  await page.screenshot({ path: `${shots}/find-1440-zoomed.png` })

  const stage = await page.locator('.cleanup-comparison-stage').boundingBox()
  assert.ok(stage)
  await page.mouse.move(stage.x + stage.width * 0.3, stage.y + stage.height * 0.45)
  await page.mouse.down()
  await page.mouse.move(stage.x + stage.width * 0.3 + 70, stage.y + stage.height * 0.45 + 30, { steps: 6 })
  await page.mouse.up()
  const panned = await measure(page)
  assert.match(panned.transform, /translate\(-?\d/)
  assert.notEqual(panned.transform, 'translate(0px, 0px) scale(2)')
  assert.equal(panned.value, '80')
  assert.equal(panned.images[0].element.left, panned.images[1].element.left)
  assert.equal(panned.images[0].element.top, panned.images[1].element.top)
  assert.equal(panned.overflow, 'hidden')
  await page.screenshot({ path: `${shots}/find-1440-panned.png` })

  await set({ host: 'find', after: 'square' })
  const switched = await measure(page)
  assert.equal(switched.zoom, '100%')
  assert.equal(switched.value, '50')
  assert.equal(switched.images[1].natural, '1024x1024')
  assert.equal(switched.images[1].fit, 'contain')
  await page.screenshot({ path: `${shots}/find-1440-switched.png` })
  assert.deepEqual(blocked, [])
  console.log('PASS comparison slider: letterbox, resize, pan, handle, and phone zoom controls.')
} finally {
  await browser.close()
  await server.close()
}
