// import-puzzles: loads a starter set of real puzzles from the Lichess open puzzle database (CC0).
//
// It downloads only the first few MB of https://database.lichess.org/lichess_db_puzzle.csv.zst
// (HTTP Range), decompresses that prefix, and verifies EVERY puzzle with chess.js (all moves must be legal in
// sequence) before upserting it. Nothing is invented. For the full database use scripts/import-puzzles.mjs.
//
// Safety: it is idempotent (upsert by puzzle id) and refuses to run once the table already holds
// MIN_EXISTING puzzles, so calling it repeatedly or from a stranger changes nothing after the first run.
// The service-role key is the one Supabase injects into the function; it never leaves the server.
import { createClient } from '@supabase/supabase-js'
import { Chess } from 'chess.js'
import { Decompress } from 'fzstd'

const SOURCE = 'https://database.lichess.org/lichess_db_puzzle.csv.zst'
const RANGE_BYTES = 6_000_000
const WANT = 8000
const MIN_EXISTING = 1000

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function verify(fen: string, moves: string[]): boolean {
  if (moves.length < 2) return false
  try {
    const c = new Chess(fen)
    for (const uci of moves) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return false
      c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    }
    return true
  } catch {
    return false
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) return json({ error: 'server_misconfigured' }, 500)
  const db = createClient(url, key, { auth: { persistSession: false } })

  const { count } = await db.from('puzzles').select('id', { count: 'exact', head: true })
  if ((count ?? 0) >= MIN_EXISTING) return json({ skipped: true, existing: count })

  const res = await fetch(SOURCE, { headers: { Range: `bytes=0-${RANGE_BYTES - 1}` } })
  if (!res.ok || !res.body) return json({ error: 'download_failed', status: res.status }, 502)

  let text = ''
  const decoder = new TextDecoder()
  const dec = new Decompress((chunk) => { text += decoder.decode(chunk, { stream: true }) })
  const reader = res.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    try { dec.push(value) } catch { break } // a truncated final block is expected
  }

  const lines = text.split('\n')
  lines.pop() // the last line is probably cut off
  const header = (lines.shift() ?? '').split(',')
  const rows: Record<string, unknown>[] = []
  const stats = { read: 0, invalid: 0, filtered: 0 }
  for (const line of lines) {
    if (rows.length >= WANT) break
    stats.read++
    const c = line.split(',')
    const r: Record<string, string> = {}
    header.forEach((h, i) => { r[h] = c[i] })
    const rating = Number(r.Rating)
    const popularity = Number(r.Popularity)
    if (!(rating >= 500 && rating <= 2900) || !(popularity >= 80)) { stats.filtered++; continue }
    const moves = (r.Moves ?? '').split(' ').filter(Boolean)
    if (!r.PuzzleId || !r.FEN || !verify(r.FEN, moves)) { stats.invalid++; continue }
    rows.push({
      id: r.PuzzleId,
      fen: r.FEN,
      moves,
      rating,
      rating_deviation: Number(r.RatingDeviation) || null,
      popularity,
      themes: (r.Themes ?? '').split(' ').filter(Boolean),
      opening_tags: (r.OpeningTags ?? '').split(' ').filter(Boolean),
      source: 'lichess-open-database',
    })
  }

  let imported = 0
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from('puzzles').upsert(rows.slice(i, i + 500), { onConflict: 'id' })
    if (error) return json({ error: 'db_error', message: error.message, imported }, 500)
    imported += Math.min(500, rows.length - i)
  }
  return json({ imported, ...stats })
})
