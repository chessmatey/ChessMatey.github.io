// Runtime smoke test for the Game Review sub-app at /review/ (run against the merged site build).
// Loads the page, checks assets and the Stockfish worker are served from /review/, then analyses a real game
// from a ?pgn= link in headless Chromium and checks the summary appears. Usage: node scripts/smoke-review.mjs [baseUrl]
import { chromium } from 'playwright'
import fs from 'node:fs'

const base = process.argv[2] ?? 'http://localhost:4180'
const shotDir = process.env.SHOT_DIR
if (shotDir) fs.mkdirSync(shotDir, { recursive: true })
const ignorable = (t) => /fonts\.(googleapis|gstatic)|ERR_(INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|BLOCKED)|net::|api\.chess\.com/i.test(t)
const PGN = '[Event "Smoke"]\n[White "Alice"]\n[Black "Bob"]\n[Result "1-0"]\n\n' +
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke6 8. Nc3 Ncb4 9. O-O c6 10. d4 1-0'

const browser = await chromium.launch()
let failures = 0
const fail = (m) => { failures++; console.log('  FAIL ' + m) }
const errors = []

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  const tag = viewport.width > 600 ? 'desktop' : 'phone'
  const page = await browser.newPage({ viewport })
  const problems = []
  page.on('pageerror', (e) => problems.push('uncaught: ' + (e.stack || e.message).split('\n').slice(0, 4).join(' / ')))
  page.on('console', (m) => { if (m.type() === 'error' && !ignorable(m.text())) problems.push('console: ' + m.text().slice(0, 300)) })
  page.on('requestfailed', (r) => { if (!ignorable(r.url() + r.failure()?.errorText)) problems.push('request failed: ' + r.url()) })
  page.on('response', (r) => { if (r.status() >= 400 && !ignorable(r.url())) problems.push(`HTTP ${r.status()}: ${r.url()}`) })

  await page.goto(base + '/review/', { waitUntil: 'load', timeout: 30000 })
  await page.waitForFunction(() => (document.getElementById('root')?.innerText ?? '').trim().length > 20, null, { timeout: 15000 }).catch(() => {})
  const landing = (await page.evaluate(() => document.getElementById('root')?.innerText ?? '')).trim()
  console.log(`${tag} landing: ${landing.length} chars "${landing.replace(/\s+/g, ' ').slice(0, 80)}"`)
  if (landing.length < 20) fail(`${tag}: /review/ is blank`)
  if (shotDir) await page.screenshot({ path: `${shotDir}/review-${tag}-landing.png` })

  // The analysis engine and a theme image must be reachable under /review/.
  const eng = await page.evaluate(async () => (await fetch('/review/engine/stockfish-18-lite-single.js')).status)
  const wasm = await page.evaluate(async () => (await fetch('/review/engine/stockfish-18-lite-single.wasm')).status)
  const mark = await page.evaluate(async () => (await fetch('/review/marks/best_128x.png')).status)
  console.log(`${tag} assets: engine js ${eng}, wasm ${wasm}, mark ${mark}`)
  if (eng !== 200 || wasm !== 200 || mark !== 200) fail(`${tag}: review assets not served (js ${eng}, wasm ${wasm}, mark ${mark})`)

  await page.goto(base + '/review/?pgn=' + encodeURIComponent(PGN), { waitUntil: 'load', timeout: 30000 })
  const done = await page.getByRole('button', { name: /Start Review/i }).first()
    .waitFor({ state: 'visible', timeout: 240000 }).then(() => true).catch(() => false)
  const text = (await page.evaluate(() => document.getElementById('root')?.innerText ?? '')).replace(/\s+/g, ' ')
  console.log(`${tag} after analysis: ${done ? 'summary shown' : 'NO SUMMARY'} "${text.slice(0, 160)}"`)
  if (!done) fail(`${tag}: analysis never reached the summary (Start Review button missing)`)
  else if (!/Accuracy/i.test(text)) fail(`${tag}: summary has no Accuracy`)
  if (shotDir) await page.screenshot({ path: `${shotDir}/review-${tag}-summary.png` })

  if (done) {
    await page.getByRole('button', { name: /Start Review/i }).first().click()
    await page.waitForTimeout(1500)
    if (shotDir) await page.screenshot({ path: `${shotDir}/review-${tag}-review.png` })
    const after = (await page.evaluate(() => document.getElementById('root')?.innerText ?? '')).replace(/\s+/g, ' ')
    if (after.length < 40) fail(`${tag}: guided review is blank`)
  }
  for (const p of problems) fail(`${tag}: ${p}`)
  await page.close()
}
await browser.close()
if (failures) { console.log(`\n${failures} review smoke failure(s)`); process.exit(1) }
console.log('\nReview smoke test passed')
