// Screenshots of key chessmatey pages (sidebar, toggle, finished game) for visual checks.
import { chromium } from 'playwright'
const base = process.argv[2] ?? 'http://localhost:4180'
const dir = process.env.SHOT_DIR ?? 'shots'
const browser = await chromium.launch()
for (const [tag, viewport] of [['desktop', { width: 1280, height: 720 }], ['phone', { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 })
  for (const [name, path] of [['home', '/'], ['more', '/more'], ['computer', '/computer']]) {
    await page.goto(base + path, { waitUntil: 'load' })
    await page.waitForTimeout(800)
    await page.screenshot({ path: `${dir}/site-${tag}-${name}.png` })
  }
  // Close-up of the theme toggle area
  if (tag === 'desktop') {
    await page.goto(base + '/', { waitUntil: 'load' })
    await page.waitForTimeout(500)
    await page.locator('aside').screenshot({ path: `${dir}/site-sidebar.png` })
  }
  await page.close()
}
await browser.close()
