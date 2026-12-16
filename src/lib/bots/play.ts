/**
 * How a bot picks its move, written against an abstract "search" so the exact same code runs in the browser
 * (Stockfish in a Web Worker) and in the calibration job (Stockfish in Node).
 */
import { scoreToCp, type InfoLine, type Score } from '../engine/uci'
import { pickWeakMove, strengthFor, type Candidate } from './strength'

export interface SearchResult {
  bestMove: string | null
  score: Score | null
  pv: string[]
  depth: number
}

export interface SearchOptions { skill?: number; movetime?: number; depth?: number; limitElo?: number; multipv?: number }
export type SearchFn = (fen: string, options: SearchOptions, onLine?: (info: InfoLine) => void) => Promise<SearchResult>

export async function chooseBotMove(
  search: SearchFn, fen: string, elo: number, legal: string[], rng: () => number = Math.random,
): Promise<SearchResult> {
  const s = strengthFor(elo)
  if (s.mode !== 'weak') {
    return search(fen, { skill: 20, movetime: s.movetime, limitElo: s.mode === 'uci' ? s.uciElo : undefined })
  }
  // Weak bot: look at the best few moves, then choose among them like a human who misses things.
  const lines = new Map<number, { uci: string; cp: number; depth: number }>()
  const mover = fen.split(' ')[1] === 'b' ? -1 : 1
  const res = await search(fen, { skill: s.skill, movetime: s.movetime, depth: s.depth, multipv: s.multipv }, (info) => {
    const first = info.pv?.[0]
    if (!info.score || !first) return
    const rank = info.multipv ?? 1
    const prev = lines.get(rank)
    if (!prev || (info.depth ?? 0) >= prev.depth) lines.set(rank, { uci: first, cp: scoreToCp(info.score) * mover, depth: info.depth ?? 0 })
  })
  const candidates: Candidate[] = [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => ({ uci: v.uci, cp: v.cp }))
  const move = pickWeakMove(candidates, legal, s, rng) ?? res.bestMove
  return { ...res, bestMove: move }
}
