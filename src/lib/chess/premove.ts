/**
 * Premoves: a move queued while it is the opponent's turn, played automatically if it is still
 * legal once the opponent has moved. The server never sees a premove; it only ever receives the
 * real move after this check passes, and still validates it itself.
 */
import { Chess, type Square } from 'chess.js'
import { legalTargets, tryMove, type PromotionPiece, type Target } from './engine'

export interface Premove {
  from: Square
  to: Square
  promotion?: PromotionPiece
}

/** The same position with the other side to move, en passant dropped (it cannot apply to a premove). */
export function withTurnSwapped(fen: string): string | null {
  const parts = fen.split(' ')
  if (parts.length < 4) return null
  parts[1] = parts[1] === 'w' ? 'b' : 'w'
  parts[3] = '-'
  return parts.join(' ')
}

/**
 * Squares a piece could move to if it were its owner's turn. This ignores whether the opponent's
 * next move will change things, which is the point of a premove. Returns [] if the position cannot
 * be evaluated.
 */
export function premoveTargets(fen: string, from: Square): Target[] {
  const swapped = withTurnSwapped(fen)
  if (!swapped) return []
  try {
    return legalTargets(new Chess(swapped), from)
  } catch {
    return []
  }
}

/** The premove as a real move if it is legal in `fen`, otherwise null (the premove is then dropped). */
export function resolvePremove(fen: string, pm: Premove): Premove | null {
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return null
  }
  const move = tryMove(chess, pm.from, pm.to, pm.promotion)
  return move ? { from: pm.from, to: pm.to, promotion: pm.promotion } : null
}
