import { createElement, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CleanupComparisonSlider } from '../src/features/home-visualizer/CleanupComparisonSlider'
import '../src/styles.css'
import '../src/features/find-my-door/FindMyDoor.css'

function paint(width: number, height: number, label: string, accent: string) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const pen = canvas.getContext('2d')!
  pen.fillStyle = '#e7eef0'
  pen.fillRect(0, 0, width, height)
  pen.strokeStyle = '#0d666c'
  pen.lineWidth = 4
  for (let step = 1; step < 8; step += 1) {
    pen.beginPath(); pen.moveTo((width / 8) * step, 0); pen.lineTo((width / 8) * step, height); pen.stroke()
    pen.beginPath(); pen.moveTo(0, (height / 8) * step); pen.lineTo(width, (height / 8) * step); pen.stroke()
  }
  pen.fillStyle = '#f8d30e'
  pen.beginPath()
  pen.arc(width / 2, height / 2, Math.min(width, height) * 0.18, 0, Math.PI * 2)
  pen.fill()
  pen.fillStyle = accent
  pen.fillRect(width * 0.72, height * 0.08, width * 0.22, height * 0.12)
  pen.fillStyle = '#05040b'
  pen.font = '48px sans-serif'
  pen.fillText(label, 24, 64)
  return canvas.toDataURL('image/png')
}

const images = {
  landscape: paint(1600, 900, 'ORIGINAL 1600x900', '#1f6f4a'),
  portrait: paint(1024, 1536, 'AFTER 1024x1536', '#6a3d91'),
  match: paint(1600, 900, 'AFTER 1600x900', '#1d4e89'),
  square: paint(1024, 1024, 'AFTER 1024x1024', '#a15c07'),
}

type Model = { host: 'find' | 'visualizer'; after: 'portrait' | 'match' | 'square' }

function App() {
  const [model, setModel] = useState<Model>({ host: 'find', after: 'portrait' })
  Object.assign(window, { auditSet: (next: Partial<Model>) => setModel((current) => ({ ...current, ...next })) })
  const slider = createElement(CleanupComparisonSlider, {
    originalSrc: images.landscape,
    cleanupSrc: images[model.after],
    imageAlt: 'Audit comparison',
    originalLabel: 'Before',
    resultLabel: 'After',
    visible: true,
  })
  if (model.host === 'find') {
    return createElement('div', { className: 'find-my-door-app', 'data-audit': 'find' },
      createElement('div', { className: 'find-door-results' },
        createElement('aside', { className: 'find-door-stage' },
          createElement('div', { className: 'aside-preview-area' },
            createElement('div', { className: 'find-door-comparison', style: { '--find-door-photo-ratio': '1600 / 900' } }, slider)))))
  }
  return createElement('div', { className: 'app visualizer-app', 'data-audit': 'visualizer' },
    createElement('div', { className: 'visualizer-page' },
      createElement('div', { className: 'visualizer-shell' },
        createElement('div', { className: 'visualizer-card' },
          createElement('div', { className: 'ai-photo-result-area' }, slider)))))
}

createRoot(document.getElementById('root')!).render(createElement(App))
