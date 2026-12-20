// Screenshots of key chessmatey pages (sidebar, toggle, finished game) for visual checks.
import { chromium } from 'playwright'
const base = process.argv[2] ?? 'http://localhost:4180'
const dir = process.env.SHOT_DIR ?? 'shots'
const browser = await chromium.launch()
for (const [tag, viewport] of [['desktop', { width: 1280, height: 720 }], ['phone', { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 })
  for (const [name, path] of [['home', '/'], ['more', '/more'], ['computer', '/computer'], ['puzzles', '/puzzles'], ['learn', '/learn'], ['ranks', '/leaderboard'], ['login', '/login'], ['play', '/play'], ['settings', '/settings'], ['clubs', '/clubs'], ['clock', '/clock'], ['trainer', '/trainer'], ['openings', '/openings'], ['analysis', '/analysis']]) {
    await page.goto(base + path, { waitUntil: 'load' })
    await page.waitForTimeout(800)
    await page.screenshot({ path: `${dir}/site-${tag}-${name}.png`, fullPage: name === 'home' })
    if (name === 'home' && tag === 'desktop') {
      await page.waitForTimeout(19000) // the replay is around move 9 by now
      await page.screenshot({ path: `${dir}/site-${tag}-home-replay.png` })
    }
  }
  // Close-up of the theme toggle area
  if (tag === 'desktop') {
    await page.goto(base + '/', { waitUntil: 'load' })
    await page.waitForTimeout(500)
    await page.locator('aside').screenshot({ path: `${dir}/site-sidebar.png` })
  }
  await page.close()
}
// In a game with the evaluation bar and move feedback on, and the Coach tab
for (const [tag, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 })
  try {
    await page.goto(base + '/computer', { waitUntil: 'load' })
    await page.waitForSelector('[data-square="e2"]')
    await page.getByRole('tab', { name: 'Coach' }).click()
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${dir}/site-${tag}-coach.png` })
    await page.getByRole('tab', { name: 'Master' }).click()
    await page.getByRole('option', { name: /^Boppy Fisher/ }).click()
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${dir}/site-${tag}-boppy.png`, fullPage: true })
    await page.getByRole('option', { name: /^Evander/ }).click()
    await page.getByLabel('Evaluation bar').check()
    await page.getByLabel('Move feedback').check()
    await page.getByRole('button', { name: 'Start game' }).click()
    await page.waitForSelector('[data-eval-bar]', { timeout: 30000 })
    await page.locator('[data-square="e2"]').click({ timeout: 30000 })
    await page.locator('[data-square="e4"]').click({ timeout: 30000 })
    await page.waitForSelector('[data-feedback]', { timeout: 60000 })
    await page.waitForTimeout(6000) // the bot answers
    await page.screenshot({ path: `${dir}/site-${tag}-game-eval.png` })
  } catch (e) { console.log('game shot failed', tag, e.message) }
  await page.close()
}
// Boppy's edit while he is playing, and right after he has pointed out a blunder
for (const [tag, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 })
  try {
    await page.goto(base + '/computer?fen=' + encodeURIComponent('4k3/p7/8/2b5/8/8/8/3QK3 w - - 0 1'), { waitUntil: 'load' })
    await page.waitForSelector('[data-square="d1"]')
    await page.getByRole('tab', { name: 'Master' }).click()
    await page.getByRole('option', { name: /^Boppy Fisher/ }).click()
    await page.getByRole('button', { name: 'Start game' }).click()
    await page.waitForFunction(() => !/Downloading Boppy/i.test(document.body.innerText) && !!document.querySelector('[data-edit-stage]'), null, { timeout: 240000 })
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${dir}/site-${tag}-boppy-edit.png` })
    await page.locator('[data-square="d1"]').click({ timeout: 30000 })
    await page.locator('[data-square="d4"]').click({ timeout: 30000 })
    await page.waitForSelector('[data-callout="true"]', { timeout: 150000 })
    await page.waitForTimeout(900)
    await page.screenshot({ path: `${dir}/site-${tag}-boppy-callout.png` })
  } catch (e) { console.log('boppy edit shot failed', tag, e.message) }
  await page.close()
}
// The result dialog with the share button (mate in one against today's bot)
for (const [tag, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 })
  try {
    await page.goto(base + '/computer?fen=' + encodeURIComponent('7k/8/6K1/8/8/8/8/Q7 w - - 0 1'), { waitUntil: 'load' })
    await page.waitForSelector('[data-square="a1"]')
    await page.locator('[data-daily-card] button').click()
    await page.screenshot({ path: `${dir}/site-${tag}-daily.png` })
    await page.getByRole('button', { name: 'Start game' }).click()
    const t0 = Date.now()
    while (Date.now() - t0 < 60000 && !(await page.locator('[role="dialog"][aria-label="Game result"]').count())) {
      try { await page.locator('[data-square="a1"]').click({ timeout: 3000 }); await page.locator('[data-square="a8"]').click({ timeout: 3000 }) } catch { /* retry */ }
      await page.waitForTimeout(1500)
    }
    await page.waitForTimeout(1500)
    await page.screenshot({ path: `${dir}/site-${tag}-result.png` })
  } catch (e) { console.log('result shot failed', tag, e.message) }
  await page.close()
}
await browser.close()
