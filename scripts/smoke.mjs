// Runtime smoke test for the PRODUCTION build (run after `npm run build`, with `vite preview` serving it).
// It loads every page in headless Chromium and fails on any uncaught error or blank page, then plays
// scholar's mate by clicking squares. This is what catches "white page" bugs that typecheck and unit
// tests cannot. Usage: node scripts/smoke.mjs [baseUrl]
import { chromium } from 'playwright'

const base = process.argv[2] ?? 'http://localhost:4173'
const routes = [
  '/', '/play', '/computer', '/puzzles', '/learn', '/leaderboard', '/friends', '/openings', '/editor',
  '/settings', '/more', '/login', '/analysis', '/missions', '/archive', '/stats', '/practice', '/trainer',
  '/tournaments', '/battle', '/moderation', '/online', '/clock', '/privacy', '/terms', '/definitely-not-a-page',
]
// Third-party network noise is not an app bug (fonts, sandboxes without internet).
const live = base.startsWith('https://')
// On GitHub Pages a deep link is answered by 404.html (status 404, same app); Chromium logs that status as a console error.
const isPagesFallbackLog = (t) => live && /Failed to load resource: the server responded with a status of 404/.test(t)
const ignorable = (t) => /fonts\.(googleapis|gstatic)|ERR_(INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|BLOCKED)|net::/i.test(t)

const browser = await chromium.launch()
let failures = 0

// Plays 1.e4 on the board. Squares are clicked through Playwright locators, which scroll them into view first (choosing a bot far down the
// side panel can scroll the page so that raw mouse coordinates miss the board). A click can still land while the page re-renders, so a
// missed move is noticed within seconds and tried again; once the game has started (the move shows, or the engine is loading) it waits
// as long as a slow engine download needs.
async function playE4(page) {
  const square = (s) => page.locator(`[data-square="${s}"]`).click({ timeout: 15000 })
  const started = () => /\be4\b|Loading engine|Downloading/i.test(document.body.innerText)
  for (let attempt = 1; attempt <= 5; attempt++) {
    await square('e5') // clears a half-made selection; does nothing otherwise
    await square('e2'); await page.waitForTimeout(200); await square('e4')
    const ok = await page.waitForFunction(started, null, { timeout: 6000 }).then(() => true, () => false)
    if (ok) {
      // moving a piece on the setup board also loads the engine, which can take a while
      await page.waitForFunction(() => /\be4\b/.test(document.body.innerText), null, { timeout: 120000 })
      return
    }
  }
  const body = await page.evaluate(() => document.body.innerText).catch(() => '')
  throw new Error(`the board never registered 1.e4 after 5 tries (noMovesYet=${/No moves yet/i.test(body)}, engineError=${/did not respond|could not start|missing/i.test(body)}) end of page: ${body.replace(/\s+/g, ' ').slice(-300)}`)
}
const fail = (msg) => { failures++; console.log('  FAIL ' + msg) }

for (const dark of [false, true]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: dark ? 'dark' : 'light' })
  for (const route of routes) {
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push('uncaught: ' + (e.stack || e.message).split('\n').slice(0, 4).join(' / ')))
    page.on('console', (m) => { if (m.type() === 'error' && !ignorable(m.text()) && !(isPagesFallbackLog(m.text()) && route !== '/')) errors.push('console: ' + m.text().slice(0, 300)) })
    page.on('requestfailed', (r) => { if (!ignorable(r.url() + r.failure()?.errorText)) errors.push('request failed: ' + r.url()) })
    // GitHub Pages answers deep links with its 404.html fallback (status 404, same app), so the page document itself is exempt.
    page.on('response', (r) => { if (r.status() >= 400 && r.request().resourceType() !== 'document' && !ignorable(r.url())) errors.push(`HTTP ${r.status()}: ${r.url()}`) })
    let text = ''
    try {
      await page.goto(base + route, { waitUntil: 'load', timeout: 30000 })
      await page.waitForFunction(() => (document.getElementById('root')?.innerText ?? '').trim().length > 20, null, { timeout: 15000 }).catch(() => {})
      text = (await page.evaluate(() => document.getElementById('root')?.innerText ?? '')).trim()
    } catch (e) { errors.push('navigation: ' + e.message) }
    const crashed = /Something went wrong|could not start/i.test(text)
    const blank = text.length < 20
    console.log(`${dark ? 'dark ' : 'light'} ${route.padEnd(24)} ${blank ? 'BLANK' : crashed ? 'CRASH' : 'ok   '} ${text.length} chars  "${text.replace(/\s+/g, ' ').slice(0, 70)}"`)
    if (blank) fail(`${route}: blank page`)
    if (crashed) fail(`${route}: crash screen: ${text.replace(/\s+/g, ' ').slice(0, 300)}`)
    for (const e of errors) fail(`${route}: ${e}`)
    await page.close()
  }
  await ctx.close()
}

// Play scholar's mate with real clicks on the real chess.js engine.
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(base + '/play', { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Start game' }).click()
  const click = async (sq) => {
    const b = await page.locator(`[data-square="${sq}"]`).boundingBox()
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
    await page.waitForTimeout(100)
  }
  try {
    for (const [a, b] of [['e2', 'e4'], ['e7', 'e5'], ['f1', 'c4'], ['b8', 'c6'], ['d1', 'h5'], ['g8', 'f6'], ['h5', 'f7']]) {
      await click(a); await click(b)
    }
    await page.waitForTimeout(400)
    const body = await page.evaluate(() => document.body.innerText)
    if (/checkmate/i.test(body)) console.log('game: scholar\'s mate reached checkmate ok')
    else fail('game: checkmate was not reached; page says: ' + body.replace(/\s+/g, ' ').slice(0, 300))
  } catch (e) { fail('game: ' + e.message) }
  for (const e of errors) fail('game: uncaught ' + e)
  await page.close()
}

// Accounts must be switched on in the production build (an empty VITE_SUPABASE_* once silently disabled them).
if (process.env.EXPECT_BACKEND) {
  const page = await browser.newPage()
  await page.goto(base + '/', { waitUntil: 'load' })
  await page.waitForSelector('header', { timeout: 15000 }).catch(() => undefined)
  const text = await page.evaluate(() => document.body.innerText)
  if (/Accounts, rankings and online play are off/i.test(text) || /VITE_SUPABASE/.test(text)) fail('backend: the site says accounts are off (Supabase is not configured in this build)')
  else console.log('backend: accounts are switched on ok')
  await page.close()
}

// The "Play" page must never be a dead end for a signed-out visitor.
{
  const page = await browser.newPage()
  await page.goto(base + '/online', { waitUntil: 'load' })
  await page.waitForSelector('text=Play the computer', { timeout: 15000 }).catch(() => fail('online: signed-out visitors do not see the game modes'))
  const hasCreate = await page.getByRole('link', { name: 'Create account' }).count()
  const offline = await page.getByText('Supabase connection').count()
  if (!hasCreate && !offline) fail('online: neither a "Create account" link nor the offline note is shown')
  else console.log('online: game modes shown to signed-out visitors ok')
  await page.close()
}

// The over-the-board chess clock: start, count down, hand over the turn with an increment, pause.
{
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } })
  const errors = []
  const before = failures
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.goto(base + '/clock', { waitUntil: 'load' })
    await page.getByRole('button', { name: '3 | 2' }).click()
    await page.getByRole('button', { name: /^Start clock/ }).click()
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    const read = async (side) => (await page.locator(`[data-clock="${side}"]`).getAttribute('aria-label')) ?? ''
    await page.waitForTimeout(1300)
    const w1 = await read('w')
    if (!/White: 2:5\d/.test(w1)) fail('clock: White did not start counting down (' + w1 + ')')
    // White taps their side: 2 s increment is added and Black's clock starts
    await page.locator('[data-clock="w"]').dispatchEvent('pointerdown')
    await page.waitForTimeout(1200)
    const active = await page.locator('[data-clock="b"]').getAttribute('data-active')
    const b1 = await read('b')
    const w2 = await read('w')
    if (active !== 'true') fail('clock: Black is not on the move after White tapped')
    if (!/Black: 2:5\d/.test(b1)) fail('clock: Black did not count down (' + b1 + ')')
    if (!/White: 3:0\d/.test(w2)) fail('clock: White did not get the 2 s increment (' + w2 + ')')
    await page.getByRole('button', { name: 'Pause' }).click()
    const frozen = await read('b')
    await page.waitForTimeout(900)
    if ((await read('b')) !== frozen) fail('clock: time kept running while paused')
    if (!errors.length && failures === before) console.log('clock: start, countdown, increment and pause ok')
  } catch (e) {
    fail('clock: ' + e.message)
  }
  for (const e of errors) fail('clock: ' + e)
  await page.close()
}

// Play against the REAL Stockfish (WebAssembly in a worker): start a game, play e4, and wait for the engine's reply.
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !ignorable(m.text()) && !isPagesFallbackLog(m.text())) errors.push('console: ' + m.text().slice(0, 200)) })
  try {
    await page.goto(base + '/computer', { waitUntil: 'load' })
    // No "Start game" click: moving a piece on the setup board must start the game by itself.
    await page.waitForSelector('[data-square="e2"]', { timeout: 30000 })
    const click = async (sq) => {
      const b = await page.locator(`[data-square="${sq}"]`).boundingBox()
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
      await page.waitForTimeout(150)
    }
    await playE4(page)
    // "Take back" is disabled while the engine is thinking and enabled again once it has answered.
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === 'Take back')
      return b && !b.disabled
    }, null, { timeout: 40000 })
    const body = await page.evaluate(() => document.body.innerText)
    if (/engine files are missing|could not start|did not respond|illegal move/i.test(body)) fail('computer: engine error: ' + body.replace(/\s+/g, ' ').slice(0, 300))
    else console.log('computer: Stockfish replied to 1.e4 ok')
  } catch (e) {
    const body = await page.evaluate(() => document.body.innerText).catch(() => '')
    fail('computer: ' + e.message + ' | page: ' + body.replace(/\s+/g, ' ').slice(0, 400))
  }
  for (const e of errors) fail('computer: ' + e)
  await page.close()
}

// The other engine paths: a bot at 2200 (Stockfish's own UCI_Elo option), the weakest bot (shallow multi-line search plus careless moves)
// and full-strength Stockfish. Each must pick a bot, start the game by moving, and get a legal reply.
for (const [tabName, botName, expectElo] of [['Master', 'Evander', '2200'], ['Beginner', 'Pebble', '250'], ['Engine', null, 'Maximum']]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.goto(base + '/computer', { waitUntil: 'load' })
    await page.waitForSelector('[data-square="e2"]', { timeout: 30000 })
    await page.getByRole('tab', { name: tabName }).click()
    if (botName) await page.getByRole('option', { name: new RegExp('^' + botName) }).click()
    else {
      // a range input is moved by setting its value and firing the events React listens to
      await page.locator('#engine-elo').evaluate((el) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '3200')
        el.dispatchEvent(new Event('input', { bubbles: true }))
        el.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }
    await page.waitForFunction((t) => document.body.innerText.toLowerCase().includes(t.toLowerCase()), expectElo, { timeout: 5000 })
      .catch(() => fail(`computer (${tabName}): expected "${expectElo}" on the page`))
    const click = async (sq) => {
      const b = await page.locator(`[data-square="${sq}"]`).boundingBox()
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
      await page.waitForTimeout(150)
    }
    await playE4(page)
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === 'Take back')
      return b && !b.disabled
    }, null, { timeout: 60000 })
    const body = await page.evaluate(() => document.body.innerText)
    if (/engine files are missing|could not start|did not respond|illegal move/i.test(body)) fail(`computer (${tabName}): engine error: ` + body.replace(/\s+/g, ' ').slice(0, 300))
    else console.log(`computer (${tabName}${botName ? ' ' + botName : ''}): replied to 1.e4 ok`)
  } catch (e) {
    const body = await page.evaluate(() => document.body.innerText).catch(() => '')
    fail(`computer (${tabName}): ` + e.message + ' | page: ' + body.replace(/\s+/g, ' ').slice(0, 400))
  }
  for (const e of errors) fail(`computer (${tabName}): ` + e)
  await page.close()
}

// Assistance + coach: with the evaluation bar and move feedback on, a bar appears and the player's move gets a label,
// and the bot (Evander, who has a book) still answers. Then the adaptive Coach tab must start a game too.
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.goto(base + '/computer', { waitUntil: 'load' })
    await page.waitForSelector('[data-square="e2"]', { timeout: 30000 })
    await page.getByRole('tab', { name: 'Master' }).click()
    await page.getByRole('option', { name: /^Evander/ }).click()
    await page.getByLabel('Evaluation bar').check()
    await page.getByLabel('Move feedback').check()
    // locator.click waits until the board has stopped moving (the layout changes when the game starts)
    const click = async (sq) => { await page.locator(`[data-square="${sq}"]`).click({ timeout: 30000 }); await page.waitForTimeout(150) }
    await page.getByRole('button', { name: 'Start game' }).click()
    await page.waitForSelector('[data-eval-bar]', { timeout: 30000 })
    await playE4(page)
    await page.waitForSelector('[data-feedback]', { timeout: 60000 })
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === 'Take back')
      return b && !b.disabled
    }, null, { timeout: 60000 })
    const body = await page.evaluate(() => document.body.innerText)
    if (!/Crowns if you win now/i.test(body) || !/help used: 2/i.test(body)) fail('computer (assists): expected the evaluation bar and feedback to count as help (2): ' + body.replace(/\s+/g, ' ').slice(0, 300))
    else console.log('computer (eval bar + move feedback): ok')
  } catch (e) {
    const body = await page.evaluate(() => document.body.innerText).catch(() => '')
    fail('computer (assists): ' + e.message + ' | page: ' + body.replace(/\s+/g, ' ').slice(0, 400))
  }
  for (const e of errors) fail('computer (assists): ' + e)
  await page.close()
}
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.goto(base + '/computer', { waitUntil: 'load' })
    await page.waitForSelector('[data-square="e2"]', { timeout: 30000 })
    await page.getByRole('tab', { name: 'Coach' }).click()
    await page.waitForFunction(() => /plays at about 800/i.test(document.body.innerText), null, { timeout: 5000 })
      .catch(() => fail('computer (Coach): expected the starting level 800'))
    const click = async (sq) => {
      const b = await page.locator(`[data-square="${sq}"]`).boundingBox()
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
      await page.waitForTimeout(150)
    }
    await playE4(page)
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === 'Take back')
      return b && !b.disabled
    }, null, { timeout: 60000 })
    console.log('computer (Coach): replied to 1.e4 ok')
  } catch (e) {
    const body = await page.evaluate(() => document.body.innerText).catch(() => '')
    fail('computer (Coach): ' + e.message + ' | page: ' + body.replace(/\s+/g, ' ').slice(0, 400))
  }
  for (const e of errors) fail('computer (Coach): ' + e)
  await page.close()
}

// Boppy Fisher: Stockfish 19 with its full network (about 99 MB). Slow to load, so it gets a lot of patience; it must still answer 1.e4.
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.goto(base + '/computer', { waitUntil: 'load' })
    await page.waitForSelector('[data-square="e2"]', { timeout: 30000 })
    await page.getByRole('tab', { name: 'Master' }).click()
    await page.getByRole('option', { name: /^Boppy Fisher/ }).click()
    await page.waitForFunction(() => document.body.innerText.includes('Boppy Fisher') && document.body.innerText.includes('3200'), null, { timeout: 5000 })
    await page.getByRole('button', { name: 'Start game' }).click()
    await page.waitForFunction(() => !/Downloading Boppy/i.test(document.body.innerText) && !!document.querySelector('[data-square="e2"]'), null, { timeout: 240000 })
    const click = async (sq) => {
      const b = await page.locator(`[data-square="${sq}"]`).boundingBox()
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
      await page.waitForTimeout(150)
    }
    await playE4(page)
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === 'Take back')
      return b && !b.disabled
    }, null, { timeout: 120000 })
    const body = await page.evaluate(() => document.body.innerText)
    if (/engine files are missing|not part of this build|could not start|did not respond|illegal move/i.test(body)) fail('boppy: engine error: ' + body.replace(/\s+/g, ' ').slice(0, 300))
    else console.log('boppy: Stockfish 19 (maximum) replied to 1.e4 ok')
  } catch (e) {
    const body = await page.evaluate(() => document.body.innerText).catch(() => '')
    fail('boppy: ' + e.message + ' | page: ' + body.replace(/\s+/g, ' ').slice(0, 400))
  }
  for (const e of errors) fail('boppy: ' + e)
  await page.close()
}

// Opening trainer: play the first book move, then a wrong one.
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.goto(base + '/trainer', { waitUntil: 'load' })
    await page.locator('[data-trainer-start="italian:w"]').click({ timeout: 30000 })
    await page.waitForSelector('[data-trainer-drill]', { timeout: 10000 })
    await page.locator('[data-square="e2"]').click({ timeout: 10000 })
    await page.locator('[data-square="e4"]').click({ timeout: 10000 })
    await page.waitForFunction(() => /e4 is the book move/.test(document.querySelector('[data-trainer-note]')?.textContent ?? ''), null, { timeout: 10000 })
    await page.waitForFunction(() => !!document.querySelector('[data-square="e5"] svg, [data-square="e5"] span'), null, { timeout: 10000 }) // the reply e5 is played for you
    await page.waitForTimeout(300)
    await page.locator('[data-square="a2"]').click({ timeout: 10000 })
    await page.locator('[data-square="a3"]').click({ timeout: 10000 })
    await page.waitForFunction(() => /not the line.*Nf3/.test(document.querySelector('[data-trainer-note]')?.textContent ?? ''), null, { timeout: 10000 })
    console.log('trainer: book move accepted, wrong move explained ok')
  } catch (e) {
    const body = await page.evaluate(() => document.body.innerText).catch(() => '')
    fail('trainer: ' + e.message + ' | page: ' + body.replace(/\s+/g, ' ').slice(0, 300))
  }
  for (const e of errors) fail('trainer: ' + e)
  await page.close()
}

// Practise mistakes from computer games: a saved position (kept in the browser) can be solved without an account.
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.addInitScript(() => {
      localStorage.setItem('chessmatey.mistakes.v1', JSON.stringify([{
        id: 'x|e2e4', ply: 1, fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', played_uci: 'a2a3', best_uci: 'e2e4', best_san: 'e4',
        loss_cp: 120, kind: 'mistake', attempts: 0, solved_at: null, created_at: new Date().toISOString(), source: 'vs Test (500)',
      }]))
    })
    await page.goto(base + '/practice', { waitUntil: 'load' })
    await page.getByRole('button', { name: 'Start' }).click({ timeout: 30000 })
    await page.locator('[data-square="e2"]').click({ timeout: 10000 })
    await page.locator('[data-square="e4"]').click({ timeout: 10000 })
    await page.waitForFunction(() => /Correct: e4/.test(document.body.innerText), null, { timeout: 10000 })
    const solved = await page.evaluate(() => JSON.parse(localStorage.getItem('chessmatey.mistakes.v1') ?? '[]')[0]?.solved_at)
    if (!solved) fail('practice (local): the solved position was not remembered')
    else console.log('practice (local mistakes): solved and remembered ok')
  } catch (e) {
    const body = await page.evaluate(() => document.body.innerText).catch(() => '')
    fail('practice (local): ' + e.message + ' | page: ' + body.replace(/\s+/g, ' ').slice(0, 300))
  }
  for (const e of errors) fail('practice (local): ' + e)
  await page.close()
}

// Home page: the Opera Game replay on the hero board must be playing by itself.
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.goto(base + '/', { waitUntil: 'load' })
    await page.waitForSelector('[data-opera]', { timeout: 30000 })
    const ply = async () => Number(await page.locator('[data-opera]').getAttribute('data-ply'))
    const first = await ply()
    await page.mouse.move(5, 5) // keep the pointer off the board (hovering pauses the replay)
    await page.waitForFunction((p) => Number(document.querySelector('[data-opera]')?.getAttribute('data-ply')) !== p, first, { timeout: 10000 })
    const label = await page.locator('[data-demo-move]').innerText()
    if (!label.trim()) fail('home: the replay shows no move')
    else console.log('home: Opera Game replay is playing (' + label.trim() + ')')
  } catch (e) {
    fail('home replay: ' + e.message)
  }
  for (const e of errors) fail('home replay: ' + e)
  await page.close()
}

// Boppy's edit and his call-out: from a custom position (White: queen against a bishop and a pawn) the player hangs the queen on purpose.
// The engine must judge it a howler and Boppy must say so, with the better move.
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.goto(base + '/computer?fen=' + encodeURIComponent('4k3/p7/8/2b5/8/8/8/3QK3 w - - 0 1'), { waitUntil: 'load' })
    await page.waitForSelector('[data-square="d1"]', { timeout: 30000 })
    await page.getByRole('tab', { name: 'Master' }).click()
    await page.getByRole('option', { name: /^Boppy Fisher/ }).click()
    if (!(await page.locator('[data-strong-language]').count())) fail('boppy call-out: the card should warn about strong language')
    await page.getByRole('button', { name: 'Start game' }).click()
    await page.waitForFunction(() => !/Downloading Boppy/i.test(document.body.innerText) && !!document.querySelector('[data-edit-stage]'), null, { timeout: 240000 })
    await page.locator('[data-square="d1"]').click({ timeout: 30000 })
    await page.locator('[data-square="d4"]').click({ timeout: 30000 }) // Qd4?? Bxd4
    await page.waitForSelector('[data-callout="true"]', { timeout: 150000 })
    const line = (await page.locator('[data-callout="true"]').first().innerText()).replace(/\s+/g, ' ')
    if (!/(was right there|should have played|It was |any other move|Anything else|every other move)/.test(line)) fail('boppy call-out: expected the better move (or "anything else") in his line, got: ' + line)
    else console.log('boppy call-out: ok (' + line + ')')
  } catch (e) {
    const body = await page.evaluate(() => document.body.innerText).catch(() => '')
    fail('boppy call-out: ' + e.message + ' | page: ' + body.replace(/\s+/g, ' ').slice(0, 400))
  }
  for (const e of errors) fail('boppy call-out: ' + e)
  await page.close()
}

// Bot of the day, the new piece set, and the shareable result picture. A custom position lets the player win in one move
// against whichever bot is today's bot, so the daily win, the streak and the PNG download are all exercised for real.
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.addInitScript(() => {
      if (!localStorage.getItem('chessmatey.settings')) localStorage.setItem('chessmatey.settings', JSON.stringify({ theme: 'dark', boardTheme: 'midnight', pieceStyle: 'gilt', sound: false }))
    })
    await page.goto(base + '/computer?fen=' + encodeURIComponent('7k/8/6K1/8/8/8/8/Q7 w - - 0 1'), { waitUntil: 'load' })
    await page.waitForSelector('[data-square="a1"]', { timeout: 30000 })
    const fill = await page.evaluate(() => document.querySelector('[data-square="a1"] g')?.getAttribute('fill'))
    if (fill !== '#f2cf6a') fail('piece set: the Gold and night queen should be filled #f2cf6a, got ' + fill)
    else console.log('piece set: Gold and night applied from settings ok')
    const card = await page.locator('[data-daily-card]').innerText()
    if (!/Bot of the day: \w+/.test(card) || !/Day streak: 0/.test(card)) fail('daily: card missing or wrong: ' + card.replace(/\s+/g, ' '))
    await page.locator('[data-daily-card] button').click()
    await page.getByRole('button', { name: 'Start game' }).click()
    const started = Date.now()
    while (Date.now() - started < 90000 && !(await page.locator('[role="dialog"][aria-label="Game result"]').count())) {
      const b1 = await page.locator('[data-square="a1"]').boundingBox()
      const b8 = await page.locator('[data-square="a8"]').boundingBox()
      if (b1 && b8) {
        await page.mouse.click(b1.x + b1.width / 2, b1.y + b1.height / 2)
        await page.waitForTimeout(150)
        await page.mouse.click(b8.x + b8.width / 2, b8.y + b8.height / 2)
      }
      await page.waitForTimeout(1500)
    }
    await page.waitForSelector('[data-daily-beaten]', { timeout: 10000 })
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('chessmatey.daily.v1') ?? '{}'))
    if (Object.keys(stored.wins ?? {}).length !== 1) fail('daily: the win was not saved in the browser: ' + JSON.stringify(stored))
    else console.log('daily: beating the bot of the day was recorded ok')
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.locator('[data-share-result]').click()])
    const path = await download.path()
    const fs = await import('node:fs')
    const buf = fs.readFileSync(path)
    const magic = buf.subarray(0, 8).toString('hex')
    if (magic !== '89504e470d0a1a0a' || buf.length < 20000) fail(`share: expected a real PNG, got magic ${magic}, ${buf.length} bytes`)
    else console.log(`share: downloaded a ${buf.length} byte PNG (${download.suggestedFilename()}) ok`)
  } catch (e) {
    const body = await page.evaluate(() => document.body.innerText).catch(() => '')
    fail('daily/share: ' + e.message + ' | page: ' + body.replace(/\s+/g, ' ').slice(0, 400))
  }
  for (const e of errors) fail('daily/share: ' + e)
  await page.close()
}

// Installable app: manifest, icons and the service worker (offline reload of the app shell).
{
  const before = failures
  try {
    const res = await fetch(base + '/manifest.webmanifest')
    const m = await res.json()
    if (!res.ok || m.name !== 'chessmatey' || m.display !== 'standalone') fail('pwa: manifest missing or wrong')
    for (const icon of m.icons ?? []) {
      const r = await fetch(new URL(icon.src, base + '/'))
      if (!r.ok || !(r.headers.get('content-type') ?? '').includes('image/png')) fail('pwa: icon not reachable ' + icon.src)
    }
    if (!(m.icons ?? []).some((i) => i.sizes === '512x512') || !(m.icons ?? []).some((i) => i.sizes === '192x192')) fail('pwa: 192 and 512 icons required')
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    const page = await ctx.newPage()
    await page.goto(base + '/', { waitUntil: 'load', timeout: 30000 })
    await page.waitForFunction(() => navigator.serviceWorker?.ready.then(() => true), null, { timeout: 15000 })
    await page.reload({ waitUntil: 'load' }) // now controlled by the worker
    await page.waitForTimeout(500)
    await ctx.setOffline(true)
    await page.reload({ waitUntil: 'load', timeout: 20000 })
    await page.waitForFunction(() => (document.getElementById('root')?.innerText ?? '').trim().length > 20, null, { timeout: 15000 })
    await ctx.setOffline(false)
    await ctx.close()
    if (failures === before) console.log('pwa: manifest, icons, service worker and offline reload ok')
  } catch (e) { fail('pwa: ' + e.message) }
}

await browser.close()
console.log(failures ? `\nSMOKE TEST FAILED (${failures} problems)` : '\nSMOKE TEST PASSED')
process.exit(failures ? 1 : 0)
