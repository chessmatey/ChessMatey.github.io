/**
 * Playing styles. Every named bot has a style: a set of small preferences (bonuses measured in centipawns) for kinds of moves, such as
 * checks, captures, pawn pushes or bishop moves. A bot never plays a move that is clearly worse than what its strength allows; the style
 * only decides between moves that are close in value, so an "attacker" really does reach for checks and captures when they are
 * reasonable, and a "turtle" really does castle early and avoid wild queen sorties.
 */
import { Chess, type Move } from 'chess.js'

export type StyleId = 'balanced' | 'wanderer' | 'pusher' | 'grabber' | 'trapper' | 'turtle' | 'bishops' | 'attacker' | 'trader' | 'gambiteer' | 'dynamic' | 'hypermodern' | 'tactician'

export interface StyleWeights {
  capture?: number
  check?: number
  /** any pawn move */
  pawn?: number
  /** pawn moves on the a, b, g and h files (flank play) */
  flankPawn?: number
  /** pawn moves on the d and e files */
  centerPawn?: number
  knight?: number
  bishop?: number
  rook?: number
  queen?: number
  /** king moves that are not castling */
  king?: number
  castle?: number
}

export interface Style {
  id: StyleId
  label: string
  blurb: string
  weights: StyleWeights
  /** how many centipawns worse than the best choice the style may stray (strong bots only; weak bots just add the bonus) */
  window: number
}

export const STYLES: Record<StyleId, Style> = {
  balanced: { id: 'balanced', label: 'All-rounder', blurb: 'No favourite plan: plays whatever the position asks for.', weights: {}, window: 0 },
  wanderer: { id: 'wanderer', label: 'Wanderer', blurb: 'Hops its knights around and changes its mind a lot.', weights: { knight: 30, castle: -10, pawn: -10 }, window: 60 },
  pusher: { id: 'pusher', label: 'Pawn pusher', blurb: 'Loves shoving pawns up the board.', weights: { pawn: 35, centerPawn: 10, castle: -10 }, window: 60 },
  grabber: { id: 'grabber', label: 'Grabber', blurb: 'Takes anything on offer, safe or not.', weights: { capture: 45, king: -10 }, window: 60 },
  trapper: { id: 'trapper', label: 'Trapper', blurb: 'Goes for early queen and bishop attacks and checks.', weights: { check: 30, queen: 25, bishop: 12 }, window: 50 },
  turtle: { id: 'turtle', label: 'Turtle', blurb: 'Castles early, keeps everything defended and avoids risks.', weights: { castle: 40, queen: -18, check: -8, pawn: -6, knight: 10, bishop: 10 }, window: 40 },
  bishops: { id: 'bishops', label: 'Bishop lover', blurb: 'Keeps its bishops active on the long diagonals.', weights: { bishop: 28, flankPawn: 8, capture: -4 }, window: 40 },
  attacker: { id: 'attacker', label: 'Attacker', blurb: 'Reaches for checks and captures whenever they are reasonable.', weights: { check: 32, capture: 18, pawn: 6, castle: -6 }, window: 45 },
  trader: { id: 'trader', label: 'Trader', blurb: 'Swaps pieces whenever it can and heads for the endgame.', weights: { capture: 30, queen: 6, check: -4, pawn: -4 }, window: 40 },
  gambiteer: { id: 'gambiteer', label: 'Gambiteer', blurb: 'Pushes pawns and throws pieces forward for the initiative.', weights: { pawn: 14, centerPawn: 10, check: 20, capture: 10, castle: -4 }, window: 50 },
  dynamic: { id: 'dynamic', label: 'Dynamic', blurb: 'Creates imbalances and keeps the position tense.', weights: { check: 16, capture: 6, pawn: 10, rook: 8, castle: -4 }, window: 35 },
  hypermodern: { id: 'hypermodern', label: 'Hypermodern', blurb: 'Fianchettoes its bishops and attacks the centre from the wings.', weights: { flankPawn: 18, bishop: 14, knight: 8, centerPawn: -8 }, window: 40 },
  tactician: { id: 'tactician', label: 'Tactician', blurb: 'Looks for forcing moves: checks, captures and sacrifices.', weights: { check: 26, capture: 20, queen: 8, rook: 6, castle: -4 }, window: 40 },
}

export interface MoveFeatures {
  capture: boolean
  check: boolean
  piece: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'
  castle: boolean
  flank: boolean
  center: boolean
}

export function featuresOf(m: Pick<Move, 'piece' | 'san' | 'flags' | 'captured' | 'to'>): MoveFeatures {
  const file = m.to[0]
  return {
    capture: m.captured !== undefined || m.flags.includes('c') || m.flags.includes('e'),
    check: m.san.includes('+') || m.san.includes('#'),
    piece: m.piece,
    castle: m.flags.includes('k') || m.flags.includes('q'),
    flank: m.piece === 'p' && 'abgh'.includes(file),
    center: m.piece === 'p' && 'de'.includes(file),
  }
}

/** Bonus in centipawns that a style gives a move. */
export function styleBonus(style: Style, f: MoveFeatures): number {
  const w = style.weights
  let b = 0
  if (f.capture) b += w.capture ?? 0
  if (f.check) b += w.check ?? 0
  if (f.castle) b += w.castle ?? 0
  else {
    if (f.piece === 'p') b += (w.pawn ?? 0) + (f.flank ? w.flankPawn ?? 0 : 0) + (f.center ? w.centerPawn ?? 0 : 0)
    if (f.piece === 'n') b += w.knight ?? 0
    if (f.piece === 'b') b += w.bishop ?? 0
    if (f.piece === 'r') b += w.rook ?? 0
    if (f.piece === 'q') b += w.queen ?? 0
    if (f.piece === 'k') b += w.king ?? 0
  }
  return b
}

/** Style bonus for every legal move of a position, keyed by the move in UCI notation. */
export function bonusesFor(fen: string, style: Style): Map<string, number> {
  const out = new Map<string, number>()
  if (style.id === 'balanced') return out
  for (const m of new Chess(fen).moves({ verbose: true })) out.set(m.from + m.to + (m.promotion ?? ''), styleBonus(style, featuresOf(m)))
  return out
}

/** how much better than the engine's own choice a style may pick (centipawns): none to speak of, so styles never add strength */
export const MAX_UPGRADE = 10

export interface StyledCandidate { uci: string; cp: number }

/**
 * Strong bots: the engine has already chosen its move at the bot's strength (`engineMove`). Among the engine's top lines that are no
 * more than `style.window` centipawns worse than that choice, the style's favourite wins. A style may never pick a move better than the
 * engine's own choice (beyond a rounding margin): that would make the bot play stronger than its Elo. Mate scores are never given up.
 */
export function pickStyled(candidates: StyledCandidate[], engineMove: string, bonuses: Map<string, number>, style: Style, rng: () => number): string {
  const chosen = candidates.find((c) => c.uci === engineMove)
  if (!chosen || style.window <= 0 || Math.abs(chosen.cp) >= 9000) return engineMove
  let best = engineMove
  let bestScore = -Infinity
  for (const c of candidates) {
    if (c.cp < chosen.cp - style.window || c.cp > chosen.cp + MAX_UPGRADE) continue
    if (Math.abs(c.cp) >= 9000 && c.cp < chosen.cp) continue
    const score = c.cp + (bonuses.get(c.uci) ?? 0) + rng() * 6
    if (score > bestScore) { bestScore = score; best = c.uci }
  }
  return best
}
