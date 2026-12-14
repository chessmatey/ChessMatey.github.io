import { Chess, type Square } from 'chess.js'
import type { StockfishClient } from './stockfish'
import { judgeMove, scoreToCp, uciToParts, winPercent, type MoveJudgement, type Score } from './uci'

/** sessionStorage key used to hand a finished local game to the analysis page. */
export const ANALYSIS_KEY = 'chessmatey.analysis.pgn'

export interface PositionEval {
  score: Score
  /** engine's preferred move in this position (UCI); null when the game is over here */
  bestUci: string | null
  /** principal variation in UCI */
  pv: string[]
  /** search depth actually reached (0 for positions that did not need a search) */
  depth: number
}

export interface ParsedGame {
  fens: string[]
  sans: string[]
  ucis: string[]
  headers: Record<string, string>
}

export function parsePgn(pgn: string): ParsedGame {
  const chess = new Chess()
  chess.loadPgn(pgn)
  const history = chess.history({ verbose: true })
  return {
    fens: [new Chess().fen(), ...history.map((m) => m.after)],
    sans: history.map((m) => m.san),
    ucis: history.map((m) => m.from + m.to + (m.promotion ?? '')),
    headers: chess.getHeaders() as Record<string, string>,
  }
}

export function parseUciMoves(ucis: string[]): ParsedGame {
  const chess = new Chess()
  const sans: string[] = []
  const fens = [chess.fen()]
  for (const u of ucis) {
    const p = uciToParts(u)
    const m = chess.move({ from: p.from, to: p.to, promotion: p.promotion })
    sans.push(m.san)
    fens.push(chess.fen())
  }
  return { fens, sans, ucis, headers: {} }
}

/** Converts a UCI line to SAN from `fen`, stopping at the first illegal move. */
export function pvToSan(fen: string, pv: string[], max = 6): string[] {
  const chess = new Chess(fen)
  const out: string[] = []
  for (const u of pv.slice(0, max)) {
    try {
      const p = uciToParts(u)
      out.push(chess.move({ from: p.from, to: p.to as Square, promotion: p.promotion }).san)
    } catch {
      break
    }
  }
  return out
}

/** A finished game has a fixed value; no engine search is needed (or possible) there. */
export function terminalEval(fen: string): PositionEval | null {
  const chess = new Chess(fen)
  if (chess.isCheckmate()) {
    return { score: { cp: chess.turn() === 'w' ? -100000 : 100000 }, bestUci: null, pv: [], depth: 0 }
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isInsufficientMaterial()) {
    return { score: { cp: 0 }, bestUci: null, pv: [], depth: 0 }
  }
  return null
}

/** Runs the real engine over every position. Throws if the engine fails; never invents scores. */
export async function analysePositions(
  engine: StockfishClient,
  fens: string[],
  depth: number,
  onProgress: (done: number, total: number) => void,
  shouldCancel: () => boolean,
): Promise<PositionEval[]> {
  const out: PositionEval[] = []
  for (let i = 0; i < fens.length; i++) {
    if (shouldCancel()) throw new Error('cancelled')
    const done = terminalEval(fens[i])
    if (done) {
      out.push(done)
    } else {
      const r = await engine.analyse(fens[i], depth)
      if (!r.score) throw new Error('The engine returned no evaluation for a position.')
      out.push({ score: r.score, bestUci: r.bestMove, pv: r.pv, depth: r.depth })
    }
    onProgress(i + 1, fens.length)
  }
  return out
}

export interface MoveReport extends MoveJudgement {
  /** a sound piece sacrifice: see isBrilliant */
  brilliant: boolean
  index: number
  mover: 'w' | 'b'
  san: string
  /** the engine's preferred move in the position before this move, when it differs from the move played */
  betterSan: string | null
}

const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

/**
 * True when `uci` leaves the piece it moves where it can be captured at a loss: either a lower-valued
 * enemy piece can take it, or it is attacked and nothing of ours defends it. Pawns and kings never count,
 * and neither does a capture that wins back at least as much as the piece that moved.
 */
export function isPieceSacrifice(fenBefore: string, uci: string): boolean {
  const chess = new Chess(fenBefore)
  const p = uciToParts(uci)
  const mover = chess.turn()
  const moving = chess.get(p.from as Square)
  if (!moving || moving.type === 'p' || moving.type === 'k') return false
  const taken = chess.get(p.to as Square)
  const gain = taken ? PIECE_VALUE[taken.type] : 0
  const value = PIECE_VALUE[moving.type]
  let played
  try {
    played = chess.move({ from: p.from, to: p.to as Square, promotion: p.promotion })
  } catch {
    return false
  }
  if (!played || gain >= value) return false
  const captures = chess.moves({ verbose: true }).filter((m) => m.to === p.to && m.captured)
  if (captures.length === 0) return false
  const cheapest = Math.min(...captures.map((m) => PIECE_VALUE[m.piece]))
  if (cheapest < value) return true
  // attacked only by equal-or-higher pieces: a sacrifice only if nothing of ours can take back
  const taking = captures.find((m) => PIECE_VALUE[m.piece] === cheapest)!
  chess.move(taking)
  const recapture = chess.moves({ verbose: true }).some((m) => m.to === p.to && m.captured && chess.turn() === mover)
  return !recapture
}

/**
 * A "brilliant" move is a sound piece sacrifice: it gives up material, it is still one of the engine's best
 * moves (under 2% winning chances lost), the mover was not already winning outright, and is not losing afterwards.
 * These thresholds are this project's own choice, not Chess.com's, and they depend on the analysis depth.
 */
export function isBrilliant(fenBefore: string, uci: string, before: Score, after: Score, mover: 'w' | 'b'): boolean {
  const sign = mover === 'w' ? 1 : -1
  const wpBefore = winPercent(sign * scoreToCp(before))
  const wpAfter = winPercent(sign * scoreToCp(after))
  if (wpBefore - wpAfter >= 2) return false
  if (wpBefore >= 90) return false
  if (wpAfter < 45) return false
  return isPieceSacrifice(fenBefore, uci)
}

export function reportMoves(game: ParsedGame, evals: PositionEval[]): MoveReport[] {
  return game.sans.map((san, i) => {
    const mover = game.fens[i].split(' ')[1] === 'b' ? 'b' : 'w'
    const j = judgeMove(evals[i].score, evals[i + 1].score, mover)
    const best = evals[i].bestUci
    const betterSan = best && best !== game.ucis[i] && j.judgement !== 'best' ? pvToSan(game.fens[i], [best], 1)[0] ?? null : null
    const brilliant = isBrilliant(game.fens[i], game.ucis[i], evals[i].score, evals[i + 1].score, mover)
    return { ...j, brilliant, index: i, mover, san, betterSan }
  })
}

export function summarise(reports: MoveReport[]) {
  const blank = () => ({ brilliant: 0, inaccuracy: 0, mistake: 0, blunder: 0, missedWin: 0 })
  const s = { w: blank(), b: blank() }
  for (const r of reports) {
    if (r.judgement === 'inaccuracy' || r.judgement === 'mistake' || r.judgement === 'blunder') s[r.mover][r.judgement]++
    if (r.missedWin) s[r.mover].missedWin++
    if (r.brilliant) s[r.mover].brilliant++
  }
  return s
}

export { scoreToCp }

/** A position worth practising again: one of the player's own mistakes with the engine's better move. */
export interface SavableMistake {
  ply: number
  fen: string
  played_uci: string
  best_uci: string
  best_san: string
  loss_cp: number
  kind: 'mistake' | 'blunder' | 'missed_win'
}

/**
 * The given player's mistakes, blunders and missed wins from a completed analysis. Only moves where the
 * engine produced a different best move are included, and `fen` is the position BEFORE the player's move.
 */
export function savableMistakes(game: ParsedGame, evals: PositionEval[], reports: MoveReport[], myColor: 'w' | 'b'): SavableMistake[] {
  const out: SavableMistake[] = []
  for (const r of reports) {
    if (r.mover !== myColor) continue
    const kind = r.missedWin ? 'missed_win' : r.judgement === 'mistake' || r.judgement === 'blunder' ? r.judgement : null
    const best = evals[r.index].bestUci
    if (!kind || !best || best === game.ucis[r.index] || !r.betterSan) continue
    const before = scoreToCp(evals[r.index].score)
    const after = scoreToCp(evals[r.index + 1].score)
    const lossWhitePov = myColor === 'w' ? before - after : after - before
    out.push({
      ply: r.index + 1,
      fen: game.fens[r.index],
      played_uci: game.ucis[r.index],
      best_uci: best,
      best_san: r.betterSan,
      loss_cp: Math.max(0, Math.min(10000, Math.round(lossWhitePov))),
      kind,
    })
  }
  return out
}
