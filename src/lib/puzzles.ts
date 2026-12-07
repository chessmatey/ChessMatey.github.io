/**
 * Puzzle format (Lichess open database): `moves` is a list of UCI moves.
 * moves[0] is the OPPONENT's move that creates the puzzle; the solver then plays moves[1],
 * the opponent replies moves[2], and so on. The database function submit_puzzle uses the same convention.
 */
export interface Puzzle {
  id: string
  fen: string
  moves: string[]
  rating: number
  themes: string[]
  explanation: string | null
}

/** The moves the solver has to find, in order. */
export function solverMoves(moves: string[]): string[] {
  return moves.filter((_, i) => i % 2 === 1)
}

export function isSolverTurn(index: number): boolean {
  return index % 2 === 1
}

export const THEME_INFO: Record<string, { label: string; text: string }> = {
  mate: { label: 'Checkmate', text: 'Find the sequence that ends in checkmate.' },
  mateIn1: { label: 'Mate in 1', text: 'There is a checkmate available right now.' },
  mateIn2: { label: 'Mate in 2', text: 'Checkmate in two moves, however the opponent replies.' },
  mateIn3: { label: 'Mate in 3', text: 'Checkmate in three moves.' },
  backRankMate: { label: 'Back-rank mate', text: "The king is trapped behind its own pawns, so a check on the back rank cannot be escaped." },
  fork: { label: 'Fork', text: 'One piece attacks two or more targets at once, so the opponent can only save one.' },
  pin: { label: 'Pin', text: 'A piece cannot move without exposing a more valuable piece behind it.' },
  skewer: { label: 'Skewer', text: 'A valuable piece is forced to move, exposing a piece behind it.' },
  discoveredAttack: { label: 'Discovered attack', text: 'Moving one piece uncovers an attack by another.' },
  hangingPiece: { label: 'Hanging piece', text: 'An enemy piece is undefended and can simply be taken.' },
  defensiveMove: { label: 'Defensive move', text: 'You are under threat; find the only move that holds the position.' },
  sacrifice: { label: 'Sacrifice', text: 'Give up material now to win more, or to checkmate, later.' },
  endgame: { label: 'Endgame', text: 'A position with few pieces left, where precision matters.' },
  opening: { label: 'Opening', text: 'A tactic arising in the first moves of the game.' },
  middlegame: { label: 'Middlegame', text: 'A tactic arising after the opening, with most pieces still on.' },
  short: { label: 'Short', text: 'A quick puzzle: two or three moves.' },
  long: { label: 'Long', text: 'Needs a longer sequence of accurate moves.' },
  advantage: { label: 'Advantage', text: 'Find the move that keeps or builds a decisive advantage.' },
  crushing: { label: 'Crushing', text: 'Take a winning advantage into a decisive one.' },
}

export const THEME_FILTERS = ['mate', 'fork', 'pin', 'skewer', 'discoveredAttack', 'defensiveMove', 'hangingPiece', 'backRankMate', 'endgame', 'opening'] as const

export const themeLabel = (t: string) => THEME_INFO[t]?.label ?? t.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())
