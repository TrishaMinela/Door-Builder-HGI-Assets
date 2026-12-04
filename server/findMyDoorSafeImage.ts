import sharp from 'sharp'

const sampleHouse = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="640" viewBox="0 0 960 640">
  <rect width="960" height="640" fill="#c5d7e6"/>
  <rect y="430" width="960" height="210" fill="#7d9168"/>
  <rect x="150" y="250" width="660" height="230" fill="#f3e6d4"/>
  <polygon points="120,270 480,90 840,270" fill="#6d4c3d"/>
  <rect x="410" y="300" width="140" height="180" fill="#1d3557"/>
  <rect x="468" y="370" width="24" height="40" fill="#d7e3ea"/>
  <circle cx="528" cy="392" r="4" fill="#e6c15a"/>
  <rect x="210" y="310" width="90" height="70" fill="#f7f3ea" stroke="#6d4c3d" stroke-width="6"/>
  <rect x="660" y="310" width="90" height="70" fill="#f7f3ea" stroke="#6d4c3d" stroke-width="6"/>
  <rect x="150" y="470" width="660" height="14" fill="#8d735c"/>
</svg>`

let cachedHouseImage: Promise<string> | undefined

/** A stand-in "after" photo for the before/after slider. No model is called. */
export function safeHouseVisualization() {
  cachedHouseImage ??= sharp(Buffer.from(sampleHouse)).jpeg({ quality: 72 }).toBuffer().then((jpeg) => `data:image/jpeg;base64,${jpeg.toString('base64')}`)
  return cachedHouseImage
}
