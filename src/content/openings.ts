/** Well-known opening lines as SAN move lists. Used by the opening explorer. Names only: no statistics are shown. */
export interface Opening {
  name: string
  moves: string[]
  idea: string
}

const o = (name: string, line: string, idea: string): Opening => ({
  name,
  moves: line.trim().split(/\s+/),
  idea,
})

export const OPENINGS: Opening[] = [
  o("King's Pawn Game", 'e4', 'Claims the centre and opens lines for the queen and bishop.'),
  o("Queen's Pawn Game", 'd4', 'A solid central advance, protected by the queen.'),
  o('English Opening', 'c4', 'Controls d5 from the flank; flexible and strategic.'),
  o('Réti Opening', 'Nf3', 'Develops first and keeps options open for the centre.'),
  o('Open Game', 'e4 e5', 'Both sides stake a claim in the centre.'),
  o('Italian Game', 'e4 e5 Nf3 Nc6 Bc4', 'The bishop eyes f7; White prepares c3 and d4.'),
  o('Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5', 'Pressure on the knight that defends e5.'),
  o('Scotch Game', 'e4 e5 Nf3 Nc6 d4', 'White opens the centre at once.'),
  o("Petrov's Defence", 'e4 e5 Nf3 Nf6', 'Black counterattacks e4 instead of defending e5.'),
  o("King's Gambit", 'e4 e5 f4', 'White offers a pawn for fast development and attack.'),
  o('Sicilian Defence', 'e4 c5', "Black fights for the centre from the side and unbalances the game."),
  o('Sicilian: Najdorf Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'A sharp, flexible set-up: ...a6 prepares ...e5 or ...b5.'),
  o('French Defence', 'e4 e6', "Black builds a solid pawn chain and challenges the centre with ...d5."),
  o('Caro-Kann Defence', 'e4 c6', 'A solid defence that prepares ...d5 without blocking the bishop.'),
  o('Scandinavian Defence', 'e4 d5', "Black immediately challenges White's e-pawn."),
  o('Pirc Defence', 'e4 d6 d4 Nf6 Nc3 g6', 'Black lets White build a centre, then attacks it.'),
  o("Queen's Gambit", 'd4 d5 c4', "White offers a pawn to deflect Black's central pawn."),
  o("Queen's Gambit Declined", 'd4 d5 c4 e6', 'Black holds the centre with a solid pawn on e6.'),
  o("Queen's Gambit Accepted", 'd4 d5 c4 dxc4', 'Black takes the pawn; White usually regains it.'),
  o('Slav Defence', 'd4 d5 c4 c6', 'Supports d5 while keeping the light-squared bishop free.'),
  o('London System', 'd4 d5 Bf4', 'A flexible set-up White can play against almost anything.'),
  o("King's Indian Defence", 'd4 Nf6 c4 g6 Nc3 Bg7', 'Black allows a big centre and attacks it later.'),
  o('Nimzo-Indian Defence', 'd4 Nf6 c4 e6 Nc3 Bb4', "Pins the knight to control e4; one of Black's most respected replies."),
  o('Dutch Defence', 'd4 f5', 'Black fights for e4 right away.'),
]

/** Openings whose line starts with `played`, most specific first. */
export function matchOpenings(played: string[]): { exact: Opening | null; continuations: Opening[]; seen: Opening[] } {
  const startsWith = (line: string[], prefix: string[]) => prefix.every((m, i) => line[i] === m)
  const seen = OPENINGS.filter((op) => startsWith(played, op.moves)).sort((a, b) => b.moves.length - a.moves.length)
  const exact = seen[0] ?? null
  const continuations = OPENINGS.filter((op) => op.moves.length > played.length && startsWith(op.moves, played))
  return { exact, continuations, seen }
}
