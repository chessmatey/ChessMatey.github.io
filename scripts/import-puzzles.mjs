// Imports puzzles from the Lichess open puzzle database (CC0) into Supabase.
//
//   1. Download https://database.lichess.org/lichess_db_puzzle.csv.zst and decompress it to a .csv
//   2. SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=... \
//        node scripts/import-puzzles.mjs lichess_db_puzzle.csv --limit 50000 [--min-rating 600 --max-rating 2800 --min-popularity 80]
//
// EVERY puzzle is verified with chess.js before it is imported: all moves must be legal in sequence, and the
// puzzle must have at least a setup move and one solver move. Invalid rows are skipped and counted.
// The service-role key is used only here, on your machine. Never put it in a VITE_ variable or commit it.
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { createClient } from '@supabase/supabase-js'
import { Chess } from 'chess.js'

const args = process.argv.slice(2)
const file = args.find((a) => !a.startsWith('--') && !/^\d+$/.test(a))
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? Number(args[i + 1]) : fallback
}
const limit = opt('limit', 50000)
const minRating = opt('min-rating', 0)
const maxRating = opt('max-rating', 4000)
const minPopularity = opt('min-popularity', 0)

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!file || !url || !key) {
  console.error('Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import-puzzles.mjs <puzzles.csv> [--limit N]')
  process.exit(1)
}

/** Returns true if every move is legal when replayed from `fen`. */
export function verifyPuzzle(fen, moves) {
  if (moves.length < 2) return false
  let chess
  try {
    chess = new Chess(fen)
    for (const uci of moves) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return false
      chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    }
    return true
  } catch {
    return false
  }
}

const db = createClient(url, key, { auth: { persistSession: false } })
const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity })

let header = null
let batch = []
const stats = { read: 0, imported: 0, invalid: 0, filtered: 0 }

async function flush() {
  if (batch.length === 0) return
  const { error } = await db.from('puzzles').upsert(batch, { onConflict: 'id' })
  if (error) throw new Error(`Database error: ${error.message}`)
  stats.imported += batch.length
  batch = []
  process.stdout.write(`\rimported ${stats.imported}`)
}

for await (const line of rl) {
  if (!header) {
    header = line.split(',')
    continue
  }
  if (stats.imported + batch.length >= limit) break
  stats.read++
  const c = line.split(',')
  const row = Object.fromEntries(header.map((h, i) => [h, c[i]]))
  const rating = Number(row.Rating)
  const popularity = Number(row.Popularity)
  if (rating < minRating || rating > maxRating || popularity < minPopularity) {
    stats.filtered++
    continue
  }
  const moves = (row.Moves ?? '').split(' ').filter(Boolean)
  if (!verifyPuzzle(row.FEN, moves)) {
    stats.invalid++
    continue
  }
  batch.push({
    id: row.PuzzleId,
    fen: row.FEN,
    moves,
    rating,
    rating_deviation: Number(row.RatingDeviation) || null,
    popularity: Number.isFinite(popularity) ? popularity : null,
    themes: (row.Themes ?? '').split(' ').filter(Boolean),
    opening_tags: (row.OpeningTags ?? '').split(' ').filter(Boolean),
    source: 'lichess-open-database',
  })
  if (batch.length >= 500) await flush()
}
await flush()
console.log(`\nDone. read=${stats.read} imported=${stats.imported} filtered=${stats.filtered} invalid(skipped)=${stats.invalid}`)
