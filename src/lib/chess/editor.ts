/** Pure helpers for the board editor: build a FEN from the editor's state and say honestly whether the position is playable. */
import { Chess } from 'chess.js'

/** 64 cells, index 0 = a8 ... index 63 = h1. Each is null or a FEN letter ('K' = white king, 'p' = black pawn). */
export type Cells = (string | null)[]

export interface Castling { K: boolean; Q: boolean; k: boolean; q: boolean }

export const EMPTY_CELLS: Cells = Array(64).fill(null)

export function cellsFromFen(fen: string): Cells {
  const cells: Cells = []
  for (const ch of fen.split(' ')[0]) {
    if (ch === '/') continue
    if (/[1-8]/.test(ch)) for (let i = 0; i < Number(ch); i++) cells.push(null)
    else cells.push(ch)
  }
  return cells.length === 64 ? cells : [...EMPTY_CELLS]
}

/** Which castling rights are even possible given where the kings and rooks stand. */
export function possibleCastling(cells: Cells): Castling {
  return {
    K: cells[60] === 'K' && cells[63] === 'R',
    Q: cells[60] === 'K' && cells[56] === 'R',
    k: cells[4] === 'k' && cells[7] === 'r',
    q: cells[4] === 'k' && cells[0] === 'r',
  }
}

export function buildFen(cells: Cells, turn: 'w' | 'b', castling: Castling): string {
  const rows: string[] = []
  for (let r = 0; r < 8; r++) {
    let row = ''
    let empty = 0
    for (let f = 0; f < 8; f++) {
      const c = cells[r * 8 + f]
      if (!c) empty++
      else { if (empty) { row += empty; empty = 0 } row += c }
    }
    if (empty) row += empty
    rows.push(row)
  }
  const can = possibleCastling(cells)
  const rights = (castling.K && can.K ? 'K' : '') + (castling.Q && can.Q ? 'Q' : '') + (castling.k && can.k ? 'k' : '') + (castling.q && can.q ? 'q' : '')
  return `${rows.join('/')} ${turn} ${rights || '-'} - 0 1`
}

export interface Validation { ok: boolean; error?: string; note?: string }

/** A position is playable if chess.js accepts it, the side NOT to move is not in check, and nothing is already over. */
export function validatePosition(fen: string): Validation {
  const cells = cellsFromFen(fen)
  const count = (l: string) => cells.filter((c) => c === l).length
  if (count('K') !== 1 || count('k') !== 1) return { ok: false, error: 'Each side needs exactly one king.' }
  if (cells.some((c, i) => (c === 'P' || c === 'p') && (i < 8 || i >= 56))) return { ok: false, error: 'Pawns cannot stand on the first or last rank.' }
  if (count('P') > 8 || count('p') > 8) return { ok: false, error: 'A side cannot have more than eight pawns.' }
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch (e) {
    return { ok: false, error: `That position is not valid: ${(e as Error).message}` }
  }
  // The player who just "moved" must not have left their king in check.
  const parts = fen.split(' ')
  parts[1] = parts[1] === 'w' ? 'b' : 'w'
  parts[2] = '-'
  try {
    if (new Chess(parts.join(' ')).inCheck()) return { ok: false, error: 'The side that is not to move is in check, which is impossible.' }
  } catch {
    return { ok: false, error: 'The two kings cannot be positioned like that.' }
  }
  if (chess.isCheckmate()) return { ok: true, note: 'This position is already checkmate.' }
  if (chess.isStalemate()) return { ok: true, note: 'This position is already stalemate.' }
  if (chess.isInsufficientMaterial()) return { ok: true, note: 'There is not enough material to checkmate.' }
  return { ok: true }
}

/** The editor can send a position to the computer only if the game would not already be over. */
export function isPlayable(fen: string): boolean {
  const v = validatePosition(fen)
  return v.ok && !v.note
}
