/**
 * How a bot picks its move, written against an abstract "search" so the exact same code runs in the browser
 * (Stockfish in a Web Worker) and in the calibration job (Stockfish in Node).
 */
import { scoreToCp, type InfoLine, type Score } from '../engine/uci'
import { pickWeakMove, strengthFor, type Candidate } from './strength'
import { STYLES, bonusesFor, pickStyled, type StyleId } from './style'

export interface SearchResult {
  bestMove: string | null
  score: Score | null
  pv: string[]
  depth: number
}

export interface SearchOptions { skill?: number; movetime?: number; depth?: number; limitElo?: number; multipv?: number }
export type SearchFn = (fen: string, options: SearchOptions, onLine?: (info: InfoLine) => void) => Promise<SearchResult>

export async function chooseBotMove(
  search: SearchFn, fen: string, elo: number, legal: string[], rng: () => number = Math.random, styleId: StyleId = 'balanced', thinkMs?: number,
): Promise<SearchResult> {
  const s = strengthFor(elo)
  const style = STYLES[styleId]
  const mover = fen.split(' ')[1] === 'b' ? -1 : 1
  const lines = new Map<number, { uci: string; cp: number; depth: number }>()
  const collect = (info: InfoLine) => {
    const first = info.pv?.[0]
    if (!info.score || !first) return
    const rank = info.multipv ?? 1
    const prev = lines.get(rank)
    if (!prev || (info.depth ?? 0) >= prev.depth) lines.set(rank, { uci: first, cp: scoreToCp(info.score) * mover, depth: info.depth ?? 0 })
  }
  const sorted = (): Candidate[] => [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => ({ uci: v.uci, cp: v.cp }))

  if (s.mode !== 'weak') {
    // Strong bot: the engine picks at the bot's strength; the style chooses between its close alternatives (the engine reports several lines
    // when its strength is limited, and four are enough). The full-strength engine and balanced bots just play the engine's move.
    const styled = style.window > 0 && s.mode === 'uci'
    const res = await search(fen, { skill: 20, movetime: s.mode === 'full' ? thinkMs ?? s.movetime : s.movetime, limitElo: s.mode === 'uci' ? s.uciElo : undefined, multipv: styled ? 4 : undefined }, styled ? collect : undefined)
    if (!styled || !res.bestMove) return res
    const move = pickStyled(sorted(), res.bestMove, bonusesFor(fen, style), style, rng)
    return { ...res, bestMove: move }
  }
  // Weak bot: look at the best few moves, then choose among them like a human who misses things; the style nudges the evaluation of each.
  const res = await search(fen, { skill: s.skill, movetime: s.movetime, depth: s.depth, multipv: s.multipv }, collect)
  const bonuses = bonusesFor(fen, style)
  const candidates = sorted().map((c) => ({ uci: c.uci, cp: c.cp + (bonuses.get(c.uci) ?? 0) })).sort((a, b) => b.cp - a.cp)
  const move = pickWeakMove(candidates, legal, s, rng) ?? res.bestMove
  return { ...res, bestMove: move }
}
