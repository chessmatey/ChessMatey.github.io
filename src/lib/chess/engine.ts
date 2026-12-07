/**
 * Thin wrapper over chess.js. All rule enforcement (legal moves, castling, en passant,
 * promotion, check, mate, stalemate, repetition, fifty-move) is done by chess.js;
 * nothing here re-implements chess rules except the "timeout vs insufficient material"
 * adjudication, which chess.js does not cover.
 */
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'

export type EndReason =
  | 'checkmate'
  | 'stalemate'
  | 'threefold'
  | 'fifty_move'
  | 'insufficient_material'
  | 'resignation'
  | 'timeout'
  | 'agreement'
  | 'abandonment'

export interface Outcome {
  result: 'white' | 'black' | 'draw'
  reason: EndReason
}

export type PromotionPiece = 'q' | 'r' | 'b' | 'n'

export interface Target {
  to: Square
  capture: boolean
  promotion: boolean
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

/** The result of the position on the board, or null if the game goes on. */
export function getOutcome(chess: Chess): Outcome | null {
  if (chess.isCheckmate()) {
    // The side to move has been mated, so the other side wins.
    return { result: chess.turn() === 'w' ? 'black' : 'white', reason: 'checkmate' }
  }
  if (chess.isStalemate()) return { result: 'draw', reason: 'stalemate' }
  if (chess.isInsufficientMaterial()) return { result: 'draw', reason: 'insufficient_material' }
  if (chess.isThreefoldRepetition()) return { result: 'draw', reason: 'threefold' }
  if (chess.isDrawByFiftyMoves()) return { result: 'draw', reason: 'fifty_move' }
  return null
}

/** Legal destinations for the piece on `from`, as reported by chess.js. */
export function legalTargets(chess: Chess, from: Square): Target[] {
  const moves = chess.moves({ square: from, verbose: true })
  const seen = new Map<Square, Target>()
  for (const m of moves) {
    const existing = seen.get(m.to)
    if (existing) continue // promotions produce four moves for one target square
    seen.set(m.to, {
      to: m.to,
      capture: m.isCapture() || m.isEnPassant(),
      promotion: m.isPromotion(),
    })
  }
  return [...seen.values()]
}

/** Plays a move if (and only if) it is legal. Never throws; returns null for illegal moves. */
export function tryMove(chess: Chess, from: Square, to: Square, promotion?: PromotionPiece): Move | null {
  try {
    return chess.move({ from, to, promotion })
  } catch {
    return null
  }
}

/** Square of the king that is currently in check, if any. */
export function checkedKingSquare(chess: Chess): Square | null {
  if (!chess.inCheck()) return null
  const turn = chess.turn()
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.type === 'k' && cell.color === turn) return cell.square
    }
  }
  return null
}

/**
 * If a player runs out of time but the opponent cannot possibly checkmate
 * (bare king, or king + a single minor piece), the game is a draw, not a loss.
 */
export function timeoutOutcome(chess: Chess, flagged: 'w' | 'b'): Outcome {
  const winner = flagged === 'w' ? 'b' : 'w'
  const pieces: PieceSymbol[] = []
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.color === winner && cell.type !== 'k') pieces.push(cell.type)
    }
  }
  const cannotMate = pieces.length === 0 || (pieces.length === 1 && (pieces[0] === 'n' || pieces[0] === 'b'))
  if (cannotMate) return { result: 'draw', reason: 'insufficient_material' }
  return { result: winner === 'w' ? 'white' : 'black', reason: 'timeout' }
}

export function describeOutcome(o: Outcome): { headline: string; detail: string } {
  const who = o.result === 'white' ? 'White' : 'Black'
  const loser = o.result === 'white' ? 'Black' : 'White'
  switch (o.reason) {
    case 'checkmate':
      return { headline: `${who} wins`, detail: 'by checkmate' }
    case 'resignation':
      return { headline: `${who} wins`, detail: `${loser} resigned` }
    case 'timeout':
      return { headline: `${who} wins`, detail: `${loser} ran out of time` }
    case 'stalemate':
      return { headline: 'Draw', detail: 'by stalemate' }
    case 'threefold':
      return { headline: 'Draw', detail: 'by threefold repetition' }
    case 'fifty_move':
      return { headline: 'Draw', detail: 'by the fifty-move rule' }
    case 'insufficient_material':
      return { headline: 'Draw', detail: 'insufficient material to checkmate' }
    case 'agreement':
      return { headline: 'Draw', detail: 'by agreement' }
    case 'abandonment':
      return { headline: `${who} wins`, detail: `${loser} left the game` }
  }
}

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const
export const squareName = (fileIndex: number, rank: number): Square => `${FILES[fileIndex]}${rank}` as Square
