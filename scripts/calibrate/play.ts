// Plays calibration games and writes the results of one shard to results-<k>.json.
// Usage: npx vite-node scripts/calibrate/play.ts -- <shard> <shards> <gamesPerPair> <parallel>
import { writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { BOTS } from '../../src/lib/bots/roster'
import { chooseBotMove } from '../../src/lib/bots/play'
import { planPairs, type GameResult } from '../../src/lib/bots/calibration'
import { strengthFor } from '../../src/lib/bots/strength'
import type { StyleId } from '../../src/lib/bots/style'
import { NodeEngine } from './engine'

import { ANCHORS } from './anchors'

const arg = process.argv.slice(2).filter((a) => /^\d+$/.test(a))
const shard = Number(arg[0] ?? 0), shards = Number(arg[1] ?? 1), perPair = Number(arg[2] ?? 2), parallel = Number(arg[3] ?? 2)

// Four-ply openings so that engines that would otherwise repeat one game play different ones. Colours alternate between the two games of a pair.
const OPENINGS = [
  'e4 e5 Nf3 Nc6', 'e4 c5 Nf3 d6', 'e4 e6 d4 d5', 'd4 d5 c4 e6', 'd4 Nf6 c4 g6', 'c4 e5 Nc3 Nf6', 'Nf3 d5 g3 Nf6', 'e4 c6 d4 d5',
  'd4 d5 Nf3 Nf6', 'e4 e5 Nf3 Nf6', 'e4 d5 exd5 Qxd5', 'd4 f5 g3 Nf6', 'c4 c5 Nf3 Nf6', 'e4 e5 Bc4 Nf6', 'd4 Nf6 Nf3 e6', 'b3 e5 Bb2 Nc6',
].map((s) => s.split(' '))

type Player = { id: string; elo: number; anchor: boolean; style?: StyleId }
const players = new Map<string, Player>([
  ...BOTS.map((b) => [b.id, { id: b.id, elo: b.elo, anchor: false, style: b.style }] as const),
  ...ANCHORS.map((a) => [a.id, { id: a.id, elo: a.elo, anchor: true }] as const),
])

const PIECE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 } as const
function materialDiff(c: Chess): number {
  let d = 0
  for (const row of c.board()) for (const sq of row) if (sq) d += (sq.color === 'w' ? 1 : -1) * PIECE[sq.type]
  return d
}

async function playGame(engine: NodeEngine, white: Player, black: Player, opening: string[]): Promise<{ score: 0 | 0.5 | 1; plies: number }> {
  const chess = new Chess()
  for (const san of opening) chess.move(san)
  while (!chess.isGameOver() && !chess.isDrawByFiftyMoves() && chess.history().length < 200) {
    const p = chess.turn() === 'w' ? white : black
    const legal = chess.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? ''))
    let uci: string | null
    if (p.anchor) {
      const s = strengthFor(p.elo)
      uci = (await engine.search(chess.fen(), { skill: 20, movetime: s.movetime, limitElo: s.uciElo })).bestMove
    } else {
      uci = (await chooseBotMove(engine.search, chess.fen(), p.elo, legal, Math.random, p.style)).bestMove
    }
    if (!uci) break
    const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    if (!m) throw new Error(`illegal move ${uci} from ${p.id}`)
    // adjudication: a long game with a clear material lead is scored for the side ahead
    if (chess.history().length === 120) {
      const d = materialDiff(chess)
      if (Math.abs(d) >= 5) return { score: d > 0 ? 1 : 0, plies: 120 }
    }
  }
  const plies = chess.history().length
  if (chess.isCheckmate()) return { score: chess.turn() === 'w' ? 0 : 1, plies }
  return { score: 0.5, plies }
}

const pairs = planPairs(BOTS, ANCHORS)
const jobs: { w: string; b: string; opening: string[] }[] = []
pairs.forEach(([a, b], pi) => {
  for (let g = 0; g < perPair; g++) jobs.push({ w: g % 2 ? b : a, b: g % 2 ? a : b, opening: OPENINGS[(pi * 7 + Math.floor(g / 2) + g) % OPENINGS.length] })
})
const mine = jobs.filter((_, i) => i % shards === shard)
console.log(`shard ${shard + 1}/${shards}: ${mine.length} of ${jobs.length} games, ${parallel} at a time`)

const results: (GameResult & { plies: number })[] = []
let next = 0
async function worker(n: number) {
  const engine = await NodeEngine.create()
  while (next < mine.length) {
    const job = mine[next++]
    const started = Date.now()
    try {
      const r = await playGame(engine, players.get(job.w)!, players.get(job.b)!, job.opening)
      results.push({ white: job.w, black: job.b, score: r.score, plies: r.plies })
      console.log(`[w${n}] ${job.w} v ${job.b}: ${r.score} in ${r.plies} plies (${Math.round((Date.now() - started) / 1000)}s) ${results.length}/${mine.length}`)
    } catch (e) {
      console.log(`[w${n}] ${job.w} v ${job.b} failed: ${(e as Error).message}`)
    }
    writeFileSync(`results-${shard}.json`, JSON.stringify(results))
  }
  engine.quit()
}
await Promise.all(Array.from({ length: parallel }, (_, i) => worker(i)))
writeFileSync(`results-${shard}.json`, JSON.stringify(results))
console.log('done')
process.exit(0)
