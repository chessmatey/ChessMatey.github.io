/**
 * Lesson content. Positions are given either as a FEN or as SAN moves from the start position.
 * Every position and exercise answer is re-validated against chess.js by src/content/lessons.test.ts.
 */
export interface Exercise {
  prompt: string
  /** accepted answers in SAN; check marks (+, #) are ignored when comparing */
  answers: string[]
  hint?: string
  explanation: string
}

export interface Step {
  title: string
  text: string
  fen?: string
  /** SAN moves played from `fen` (or from the start position) to reach the position shown */
  moves?: string[]
  exercise?: Exercise
}

export interface Lesson {
  id: string
  category: 'basics' | 'openings' | 'tactics' | 'checkmates' | 'endgames' | 'mistakes'
  title: string
  summary: string
  steps: Step[]
}

export const CATEGORY_LABEL: Record<Lesson['category'], string> = {
  basics: 'Chess basics',
  openings: 'Openings',
  tactics: 'Tactics',
  checkmates: 'Checkmate patterns',
  endgames: 'Endgames',
  mistakes: 'Common mistakes',
}

export const LESSONS: Lesson[] = [
  {
    id: 'basics-goal',
    category: 'basics',
    title: 'The goal and the pieces',
    summary: 'Checkmate, piece values and how to capture.',
    steps: [
      { title: 'The goal of the game', text: 'You win by checkmate: attacking the enemy king so that it has no way to escape. If a player has no legal move but is not in check, the game is a draw by stalemate. Each side starts with 16 pieces.' },
      { title: 'What the pieces are worth', text: 'Pawn = 1, knight = 3, bishop = 3, rook = 5, queen = 9. The king cannot be traded; it is worth the game. Winning a more valuable piece for a cheaper one is a good trade.' },
      {
        title: 'Capturing', text: 'A piece captures by moving onto an enemy piece. Knights jump in an L shape and are the only pieces that can jump over others.',
        fen: '8/8/8/5r2/3N4/8/8/4K2k w - - 0 1',
        exercise: { prompt: 'Capture the black rook with your knight.', answers: ['Nxf5'], hint: 'The knight on d4 attacks f5.', explanation: 'A knight on d4 reaches f5: two files right, one rank up. The rook was undefended, so this wins five points for free.' },
      },
    ],
  },
  {
    id: 'basics-special',
    category: 'basics',
    title: 'Castling, en passant, promotion',
    summary: 'The three special moves.',
    steps: [
      {
        title: 'Castling', text: 'Once per game, the king moves two squares toward a rook and the rook jumps to the other side of the king. It is only allowed if neither piece has moved, the squares between them are empty, and the king is not in check and does not pass through or land on an attacked square.',
        fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1',
        exercise: { prompt: 'Castle kingside (short).', answers: ['O-O'], hint: 'Move the king two squares toward the h-file rook.', explanation: 'Castling short puts the king on g1 and the rook on f1.' },
      },
      {
        title: 'En passant', text: 'If an enemy pawn advances two squares and lands beside your pawn, you may capture it as though it had moved one square. You must do it immediately or lose the right.',
        fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1',
        exercise: { prompt: 'Black just played d7-d5. Capture it en passant.', answers: ['exd6'], explanation: 'Your pawn captures diagonally to d6, the square the black pawn passed over, and the pawn on d5 is removed.' },
      },
      {
        title: 'Promotion', text: 'A pawn that reaches the far rank becomes a queen, rook, bishop or knight. Almost always you want a queen.',
        fen: '8/P6k/8/8/8/8/8/K7 w - - 0 1',
        exercise: { prompt: 'Promote the pawn to a queen.', answers: ['a8=Q'], explanation: 'The pawn steps to a8 and becomes a queen, giving White nine points of extra firepower.' },
      },
    ],
  },
  {
    id: 'opening-principles',
    category: 'openings',
    title: 'Opening principles',
    summary: 'Centre, development and king safety.',
    steps: [
      { title: 'Fight for the centre', text: 'Pawns and pieces on or aimed at d4, e4, d5 and e5 control more of the board. 1.e4 claims the centre and opens lines for the queen and bishop.', moves: ['e4', 'e5'] },
      {
        title: 'Develop your pieces', text: 'Bring knights and bishops out early, usually knights before bishops. Every move spent developing a new piece is worth more than moving a piece twice.',
        moves: ['e4', 'e5'],
        exercise: { prompt: 'Develop a knight toward the centre.', answers: ['Nf3', 'Nc3'], explanation: 'Nf3 attacks the e5 pawn and prepares to castle. Nc3 also works.' },
      },
      {
        title: 'Castle early', text: 'Castling tucks the king away and brings a rook toward the centre. Aim to castle within the first ten moves.',
        moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'],
        exercise: { prompt: 'The squares between king and rook are clear. Castle.', answers: ['O-O'], explanation: 'The king is safe on g1 and the rook is ready to join the game.' },
      },
      { title: "Don't rush the queen out", text: 'Early queen moves invite attacks that gain tempo. After 1.e4 e5 2.Qh5?! Black can play ...Nc6 and ...g6 with gain of time. Develop minor pieces first.', moves: ['e4', 'e5', 'Qh5'] },
    ],
  },
  {
    id: 'opening-lines',
    category: 'openings',
    title: 'Popular openings',
    summary: 'Four classic ways to start a game.',
    steps: [
      { title: 'Italian Game', text: '1.e4 e5 2.Nf3 Nc6 3.Bc4. White aims the bishop at f7 and prepares c3 and d4. A natural, open game that rewards development.', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] },
      { title: 'Ruy Lopez', text: '1.e4 e5 2.Nf3 Nc6 3.Bb5. One of the oldest openings. The bishop pressures the knight that defends e5, and play is strategic and rich.', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'] },
      { title: "Queen's Gambit", text: "1.d4 d5 2.c4. White offers a pawn to deflect Black's centre pawn. If Black takes, White regains it while keeping a strong centre.", moves: ['d4', 'd5', 'c4'] },
      { title: 'Sicilian Defence', text: "1.e4 c5. Black fights for the centre from the side and unbalances the game. It is the most popular reply to 1.e4 and leads to sharp play.", moves: ['e4', 'c5'] },
    ],
  },
  {
    id: 'tactics-fork',
    category: 'tactics',
    title: 'Forks',
    summary: 'Attack two things at once.',
    steps: [
      {
        title: 'The knight fork', text: 'A fork is one piece attacking two or more enemy pieces at once. Knights are the classic forkers because their attack pattern is hard to see and cannot be blocked.',
        fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
        exercise: { prompt: 'Fork the king and the rook.', answers: ['Nc7'], hint: 'Which square attacks both e8 and a8?', explanation: 'From c7 the knight checks the king on e8 and attacks the rook on a8. Black must save the king, then White takes the rook.' },
      },
      {
        title: 'The pawn fork', text: 'Pawns fork too. A pawn that attacks two pieces wins one of them, because a pawn is worth less than any piece.',
        fen: '4k3/8/2r1n3/8/3P4/8/8/4K3 w - - 0 1',
        exercise: { prompt: 'Fork the rook and the knight with a pawn.', answers: ['d5'], explanation: 'The pawn on d5 attacks both c6 and e6. Neither piece can take it, so one of them is lost.' },
      },
    ],
  },
  {
    id: 'tactics-pins',
    category: 'tactics',
    title: 'Pins, skewers, discoveries',
    summary: 'Using lines to win material.',
    steps: [
      { title: 'The pin', text: 'A pinned piece cannot move without exposing something more valuable behind it. Here the knight on e7 is pinned to the king by the rook: it cannot legally move at all.', fen: '4k3/4n3/8/8/8/8/8/4R1K1 w - - 0 1' },
      {
        title: 'The skewer', text: 'A skewer is a pin in reverse: the more valuable piece is in front and must move, exposing the piece behind it.',
        fen: '4q3/8/4k3/8/8/8/8/R5K1 w - - 0 1',
        exercise: { prompt: 'Check the king so that the queen behind it falls.', answers: ['Re1'], explanation: 'Re1+ forces the king off the e-file, and then the rook takes the queen on e8.' },
      },
      {
        title: 'Discovered attack', text: 'Move one piece to uncover an attack by another. If the moved piece also makes a threat, the opponent can only meet one of them.',
        fen: '4k3/8/3q4/8/4N3/8/8/4R1K1 w - - 0 1',
        exercise: { prompt: 'Move the knight with a discovered check and win the queen.', answers: ['Nxd6'], explanation: 'The knight captures the queen and uncovers the rook\'s check on the e-file. It is also a double check from the knight on d6, so the king has to move.' },
      },
    ],
  },
  {
    id: 'mates-patterns',
    category: 'checkmates',
    title: 'Checkmate patterns',
    summary: "Back rank, ladder, Scholar's and Fool's mate.",
    steps: [
      {
        title: 'Back-rank mate', text: "A king hemmed in by its own pawns on the back rank is vulnerable to a rook or queen check it cannot escape.",
        fen: '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1',
        exercise: { prompt: 'Deliver checkmate.', answers: ['Ra8'], explanation: 'The rook checks along the eighth rank. The king cannot step forward because its own pawns are in the way.' },
      },
      {
        title: 'The ladder mate', text: 'Two rooks drive the king to the edge, one rank at a time. One rook cuts off a rank while the other gives check.',
        fen: '7k/R7/8/8/8/8/8/1R2K3 w - - 0 1',
        exercise: { prompt: 'Deliver checkmate.', answers: ['Rb8'], explanation: 'The rook on a7 covers the seventh rank, and Rb8 checks along the eighth. Every flight square is covered.' },
      },
      {
        title: "Scholar's mate", text: "A four-move trap that works against careless defence: the queen and bishop gang up on f7.",
        moves: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6'],
        exercise: { prompt: 'Black has blundered with ...Nf6. Mate in one.', answers: ['Qxf7'], explanation: 'The queen takes f7, protected by the bishop on c4, and the king has nowhere to go.' },
      },
      {
        title: "Fool's mate", text: "The fastest possible checkmate: White's weakening opening moves open the diagonal to the king.",
        moves: ['f3', 'e5', 'g4'],
        exercise: { prompt: 'You are Black. Deliver checkmate in one move.', answers: ['Qh4'], explanation: "The queen travels d8-h4 along the diagonal that White's f- and g-pawn moves opened, and the king has no escape." },
      },
    ],
  },
  {
    id: 'endgame-basics',
    category: 'endgames',
    title: 'Endgame basics',
    summary: 'Promotion, stalemate and the opposition.',
    steps: [
      {
        title: 'Push the passed pawn', text: 'In endgames, a pawn with no enemy pawn in its way is a powerful asset. Get it to the last rank.',
        fen: '8/4P3/8/8/8/k7/8/4K3 w - - 0 1',
        exercise: { prompt: 'Promote the pawn.', answers: ['e8=Q'], explanation: 'A new queen decides the game.' },
      },
      { title: 'Beware of stalemate', text: 'Black to move has no legal moves but is not in check, so the game is drawn despite White being a queen up. When you are winning, always check that your opponent has a legal move.', fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1' },
      { title: 'Opposition', text: 'Kings can never stand next to each other. When they face each other with one square between, the side NOT to move has the opposition, which often decides whether a king can advance.', fen: '8/8/8/4k3/8/4K3/8/8 w - - 0 1' },
    ],
  },
  {
    id: 'mistakes-common',
    category: 'mistakes',
    title: 'Common mistakes',
    summary: 'Hanging pieces and early queen sorties.',
    steps: [
      { title: 'Early queen attacks', text: "After 1.e4 e5 2.Bc4 Nc6 3.Qh5 Black can defend with ...g6, attacking the queen and gaining time. Attacking with the queen alone rarely works against sensible defence.", moves: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'g6'] },
      {
        title: 'Hanging pieces', text: 'Before every move, ask: is any of my pieces undefended and attackable? And is any enemy piece undefended and attackable? Most games below master level are decided by pieces left hanging.',
        fen: '4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1',
        exercise: { prompt: "Black left a knight undefended. Take it.", answers: ['Qxd5'], explanation: 'Nothing protects the knight on d5, so the queen wins it for free.' },
      },
      { title: 'A checklist before every move', text: "1. What did my opponent's last move threaten? 2. Is anything of mine undefended? 3. Does my move leave something hanging? 4. Do I have a forcing move (check, capture, threat)?" },
    ],
  },
]

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id)
