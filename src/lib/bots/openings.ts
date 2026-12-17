/**
 * Signature openings: every named bot has a repertoire that follows its personality, and plays those first moves
 * from the standard start position (stronger bots stay in their book longer). After the book the engine takes over.
 * Lines are SAN move lists from the initial position and are validated by a unit test.
 */
import type { Bot, BotMood } from './roster'

export interface Repertoire {
  id: string
  label: string
  asWhite: string[][]
  /** replies to White's first move; the first move is part of every line */
  asBlack: string[][]
}

const R: Repertoire[] = [
  {
    id: 'open', label: 'Italian Game and Scotch',
    asWhite: [
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O'.split(' '),
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4 Ba6'.split(' '),
    ],
    asBlack: [
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5'.split(' '),
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7'.split(' '),
      'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6'.split(' '),
      'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O Nbd2 c5'.split(' '),
    ],
  },
  {
    id: 'classical', label: 'Ruy Lopez and Queen\'s Gambit',
    asWhite: [
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O'.split(' '),
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7'.split(' '),
    ],
    asBlack: [
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6'.split(' '),
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6'.split(' '),
      'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6'.split(' '),
      'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O Nbd2 c5'.split(' '),
    ],
  },
  {
    id: 'gambiteer', label: 'King\'s Gambit and Evans Gambit',
    asWhite: [
      'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6'.split(' '),
      'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d6 cxd4 Bb6'.split(' '),
    ],
    asBlack: [
      'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5'.split(' '),
      'd4 f5 g3 Nf6 Bg2 e6 Nf3 Be7 O-O O-O c4 d6'.split(' '),
      'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6'.split(' '),
      'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O Nbd2 c5'.split(' '),
    ],
  },
  {
    id: 'systems', label: 'London System and Slav',
    asWhite: [
      'd4 d5 Bf4 Nf6 e3 e6 Nf3 Bd6 Bg3 O-O Nbd2 c5 c3 Nc6'.split(' '),
      'd4 Nf6 Bf4 d5 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6'.split(' '),
    ],
    asBlack: [
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7'.split(' '),
      'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4'.split(' '),
      'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6'.split(' '),
      'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O Nbd2 c5'.split(' '),
    ],
  },
  {
    id: 'fighter', label: 'Scotch, Sicilian and King\'s Indian',
    asWhite: [
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4 Ba6'.split(' '),
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6'.split(' '),
    ],
    asBlack: [
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6'.split(' '),
      'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6'.split(' '),
      'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6'.split(' '),
      'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O Nbd2 c5'.split(' '),
    ],
  },
  {
    id: 'solid', label: 'Queen\'s Gambit and French Defence',
    asWhite: [
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7'.split(' '),
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O'.split(' '),
    ],
    asBlack: [
      'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7 Qd2 O-O'.split(' '),
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6'.split(' '),
      'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6'.split(' '),
      'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O Nbd2 c5'.split(' '),
    ],
  },
  {
    id: 'positional', label: 'English Opening and Nimzo-Indian',
    asWhite: [
      'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Be7'.split(' '),
      'c4 Nf6 Nc3 e6 Nf3 d5 d4 Be7 Bg5 O-O e3 h6'.split(' '),
    ],
    asBlack: [
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7'.split(' '),
      'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6'.split(' '),
      'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6'.split(' '),
      'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O Nbd2 c5'.split(' '),
    ],
  },
]

const NAJDORF = 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6'.split(' ')
const KID = 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6'.split(' ')
const REPLY_C4 = 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6'.split(' ')
const REPLY_NF3 = 'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O Nbd2 c5'.split(' ')

R.push(
  {
    id: 'caro', label: 'Exchange Ruy Lopez and Caro-Kann',
    asWhite: [
      'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O Qd6'.split(' '),
      'd4 d5 c4 e6 Nc3 c6 e3 Nf6 Nf3 Nbd7'.split(' '),
    ],
    asBlack: [
      'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5'.split(' '),
      'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7'.split(' '),
      'c4 c6 Nf3 d5 e3 Nf6 Nc3 e6 d4 Nbd7'.split(' '),
      REPLY_NF3,
    ],
  },
  {
    id: 'vienna', label: 'Vienna Gambit, Bird\'s Opening and the Grünfeld',
    asWhite: [
      'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d4 O-O'.split(' '),
      'f4 d5 Nf3 Nf6 e3 g6 Be2 Bg7 O-O O-O d3 c5'.split(' '),
    ],
    asBlack: [
      NAJDORF,
      'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5'.split(' '),
      REPLY_C4,
      REPLY_NF3,
    ],
  },
  {
    id: 'hyper', label: 'Trompowsky, Pirc and King\'s Indian',
    asWhite: [
      'd4 Nf6 Bg5 Ne4 Bf4 c5 f3 Qa5+ c3 Nf6 d5 Qb6 Nd2 e6'.split(' '),
      'c4 Nf6 g3 e6 Bg2 d5 Nf3 Be7 O-O O-O d4 dxc4'.split(' '),
    ],
    asBlack: [
      'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O Bd3 Na6'.split(' '),
      KID,
      REPLY_C4,
      REPLY_NF3,
    ],
  },
)

const BY_MOOD: Record<BotMood, string> = {
  cheerful: 'open', serious: 'classical', sly: 'gambiteer', sleepy: 'systems', proud: 'fighter', nervous: 'solid', calm: 'positional',
}

export const REPERTOIRES = R

export function repertoireFor(bot: Pick<Bot, 'id' | 'mood'> & { book?: string }): Repertoire | null {
  if (bot.id === 'stockfish' || bot.id === 'adaptive' || bot.id === 'boppy') return null
  return R.find((r) => r.id === (bot.book ?? BY_MOOD[bot.mood])) ?? null
}

/** How many plies of book a bot of this strength remembers (0 = none: beginners just play). */
export function bookDepth(elo: number): number {
  return elo < 600 ? 0 : elo < 1000 ? 4 : elo < 1600 ? 8 : elo < 2200 ? 12 : 16
}

/**
 * The book move for a position reached by `history` (SAN from the standard start), or null when the bot is out of book.
 * `rng` returns [0, 1); with probability 0.15 the bot leaves book early so that it is not completely predictable.
 */
export function bookMove(bot: Pick<Bot, 'id' | 'mood' | 'elo'> & { book?: string }, botColor: 'w' | 'b', history: string[], rng: () => number): string | null {
  const rep = repertoireFor(bot)
  if (!rep || history.length >= bookDepth(bot.elo)) return null
  const lines = botColor === 'w' ? rep.asWhite : rep.asBlack
  const next = new Set<string>()
  for (const line of lines) {
    if (line.length > history.length && history.every((m, i) => line[i] === m)) next.add(line[history.length])
  }
  if (next.size === 0 || rng() < 0.15) return null
  const options = [...next]
  return options[Math.floor(rng() * options.length) % options.length]
}
