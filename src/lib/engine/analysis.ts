import { Chess, type Square } from 'chess.js'
import type { StockfishClient } from './stockfish'
import { judgeMove, scoreToCp, uciToParts, type MoveJudgement, type Score } from './uci'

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
  index: number
  mover: 'w' | 'b'
  san: string
  /** the engine's preferred move in the position before this move, when it differs from the move played */
  betterSan: string | null
}

export function reportMoves(game: ParsedGame, evals: PositionEval[]): MoveReport[] {
  return game.sans.map((san, i) => {
    const mover = game.fens[i].split(' ')[1] === 'b' ? 'b' : 'w'
    const j = judgeMove(evals[i].score, evals[i + 1].score, mover)
    const best = evals[i].bestUci
    const betterSan = best && best !== game.ucis[i] && j.judgement !== 'best' ? pvToSan(game.fens[i], [best], 1)[0] ?? null : null
    return { ...j, index: i, mover, san, betterSan }
  })
}

export function summarise(reports: MoveReport[]) {
  const blank = () => ({ inaccuracy: 0, mistake: 0, blunder: 0, missedWin: 0 })
  const s = { w: blank(), b: blank() }
  for (const r of reports) {
    if (r.judgement === 'inaccuracy' || r.judgement === 'mistake' || r.judgement === 'blunder') s[r.mover][r.judgement]++
    if (r.missedWin) s[r.mover].missedWin++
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
