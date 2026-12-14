import { Chess, type Square } from 'chess.js'

export type BadgeKind = 'checkmate' | 'winner' | 'draw' | 'brilliant' | 'best' | 'inaccuracy' | 'mistake' | 'blunder'

export interface BoardBadge {
  square: Square
  kind: BadgeKind
}

function kingSquare(chess: Chess, color: 'w' | 'b'): Square | null {
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.type === 'k' && cell.color === color) return cell.square
    }
  }
  return null
}

/** Badges for a finished position: the mated king and the winner's king, or both kings for a draw. */
export function endBadges(fen: string): BoardBadge[] {
  const chess = new Chess(fen)
  const white = kingSquare(chess, 'w')
  const black = kingSquare(chess, 'b')
  if (!white || !black) return []
  if (chess.isCheckmate()) {
    const loser = chess.turn()
    return loser === 'w'
      ? [{ square: white, kind: 'checkmate' }, { square: black, kind: 'winner' }]
      : [{ square: black, kind: 'checkmate' }, { square: white, kind: 'winner' }]
  }
  if (chess.isStalemate() || chess.isInsufficientMaterial() || chess.isThreefoldRepetition() || chess.isDrawByFiftyMoves()) {
    return [{ square: white, kind: 'draw' }, { square: black, kind: 'draw' }]
  }
  return []
}

/** Badge for the move that was just played in an analysed game. */
export function moveBadge(report: { judgement: string; brilliant: boolean } | undefined, to: Square | undefined): BoardBadge[] {
  if (!report || !to) return []
  if (report.brilliant) return [{ square: to, kind: 'brilliant' }]
  if (report.judgement === 'inaccuracy' || report.judgement === 'mistake' || report.judgement === 'blunder') {
    return [{ square: to, kind: report.judgement }]
  }
  return []
}
