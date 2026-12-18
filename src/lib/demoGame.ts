import { Chess, type Square } from 'chess.js'

/**
 * The Opera Game: Paul Morphy against the Duke of Brunswick and Count Isouard, Paris, 1858.
 * A public-domain game from the 19th century, replayed on the home page.
 */
export const OPERA_GAME = {
  title: 'The Opera Game',
  players: 'Paul Morphy vs. Duke of Brunswick and Count Isouard',
  where: 'Paris, 1858',
  sans: [
    'e4', 'e5', 'Nf3', 'd6', 'd4', 'Bg4', 'dxe5', 'Bxf3', 'Qxf3', 'dxe5', 'Bc4', 'Nf6', 'Qb3', 'Qe7', 'Nc3', 'c6', 'Bg5',
    'b5', 'Nxb5', 'cxb5', 'Bxb5+', 'Nbd7', 'O-O-O', 'Rd8', 'Rxd7', 'Rxd7', 'Rd1', 'Qe6', 'Bxd7+', 'Nxd7', 'Qb8+', 'Nxb8', 'Rd8#',
  ],
  /** a short comment on some half-moves, keyed by the number of half-moves played (1 = after 1.e4) */
  notes: {
    5: 'White claims the centre.',
    13: 'The queen eyes b7 and f7 at the same time.',
    17: 'The bishop pins the knight to the queen.',
    19: 'A knight sacrificed to tear the queenside open.',
    23: 'Every White piece joins the attack.',
    25: 'The rook removes a defender.',
    31: 'The queen sacrifice that forces mate.',
    33: 'Checkmate, in 17 moves.',
  } as Record<number, string>,
} as const

export interface DemoFrame {
  fen: string
  /** how the move is written, with its move number ("9. Bg5" or "9... b5"), or null for the starting position */
  label: string | null
  last: { from: Square; to: Square } | null
  note: string | null
}

export function demoFrames(game = OPERA_GAME): DemoFrame[] {
  const chess = new Chess()
  const frames: DemoFrame[] = [{ fen: chess.fen(), label: null, last: null, note: null }]
  game.sans.forEach((san, i) => {
    const m = chess.move(san)
    const n = Math.floor(i / 2) + 1
    frames.push({ fen: chess.fen(), label: i % 2 === 0 ? `${n}. ${m.san}` : `${n}... ${m.san}`, last: { from: m.from, to: m.to }, note: game.notes[i + 1] ?? null })
  })
  return frames
}
