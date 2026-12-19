/**
 * Main lines for the opening trainer, as SAN. Each one is a well-known set-up played for 6 to 8 moves each; the trainer only checks that you
 * repeat the line, it makes no claim about which opening is best.
 */
export interface TrainerLine {
  id: string
  name: string
  moves: string[]
  idea: string
}

const t = (id: string, name: string, line: string, idea: string): TrainerLine => ({ id, name, moves: line.trim().split(/\s+/), idea })

export const TRAINER_LINES: TrainerLine[] = [
  t('italian', 'Italian Game', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O', 'Quiet development, then a slow build-up in the centre.'),
  t('ruy', 'Ruy Lopez, Closed', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O', 'White keeps the tension on e5 and prepares d4.'),
  t('scotch', 'Scotch Game', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4 Ba6', 'White opens the centre early and gains space.'),
  t('petrov', "Petrov's Defence", 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7', 'Black copies White and aims for a solid, equal game.'),
  t('najdorf', 'Sicilian, Najdorf', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6', 'Black fights for the centre from the side with ...a6 and ...e5.'),
  t('french', 'French Defence, Classical', 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7', 'A solid pawn chain for Black, with play against White\'s centre.'),
  t('caro', 'Caro-Kann, Classical', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6', 'Black takes the pawn and develops the bishop before closing the diagonal.'),
  t('scandi', 'Scandinavian Defence', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5', 'Black challenges e4 at once and keeps the queen active.'),
  t('pirc', 'Pirc Defence', 'e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O c6', 'Black lets White build a centre, then attacks it.'),
  t('qgd', "Queen's Gambit Declined", 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6', 'Black holds d5 with a solid pawn on e6.'),
  t('slav', 'Slav Defence', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4', 'Black supports d5 and gets the light-squared bishop out first.'),
  t('london', 'London System', 'd4 d5 Bf4 Nf6 e3 e6 Nf3 Bd6 Bg3 O-O Nbd2 c5 c3 Nc6', 'A set-up White can play against almost anything.'),
  t('kid', "King's Indian Defence", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5', 'Black allows a big centre and attacks it later.'),
  t('english', 'English Opening', 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6', 'A Sicilian with colours reversed: White plays on the flank.'),
]
