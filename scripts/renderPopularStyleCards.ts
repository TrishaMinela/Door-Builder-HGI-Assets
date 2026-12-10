import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { chromium } from 'playwright-core'

const ids = process.argv.slice(2)
const port = 5421
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', `--port`, String(port), '--strictPort'], { stdio: 'pipe' })
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
try {
  await new Promise<void>((resolve, reject) => {
    const ready = (chunk: Buffer) => { if (String(chunk).includes(`127.0.0.1:${port}`)) resolve() }
    server.stdout.on('data', ready)
    server.stderr.on('data', (chunk) => { process.stderr.write(chunk); ready(chunk) })
    server.once('exit', (code) => reject(new Error(`Vite exited ${code}`)))
    setTimeout(() => reject(new Error('Vite did not start')), 20000).unref()
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage()
  const failed: string[] = []
  page.on('pageerror', (error) => failed.push(error.message))
  await page.goto(`http://127.0.0.1:${port}/scripts/popularStyleCardHarness.html`)
  await page.waitForFunction(() => 'popularStyleCount' in window)
  const count = await page.evaluate(() => (window as unknown as { popularStyleCount: number }).popularStyleCount)
  const written: string[] = []
  for (let index = 0; index < count; index += 1) {
    const result = await page.evaluate(async (i) => (window as unknown as { renderPopularStyleCard: (i: number) => Promise<{ id: string; file: string; overlay: string | null; dataUrl: string; width: number; height: number }> }).renderPopularStyleCard(i), index)
    if (ids.length && !ids.includes(result.id)) continue
    const file = join('public', result.file.replace(/^\//, ''))
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, Buffer.from(result.dataUrl.split(',')[1], 'base64'))
    written.push(`${result.id} ${result.overlay ?? 'no-glass'} ${result.width}x${result.height}`)
  }
  if (failed.length) throw new Error(failed.join('\n'))
  console.log(written.join('\n'))
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
