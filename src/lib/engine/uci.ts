/**
 * Pure UCI helpers (no DOM, no worker) so they can be unit-tested.
 * Scores are always converted to White's point of view.
 */
export interface Score {
  /** centipawns, White's point of view */
  cp?: number
  /** moves to mate, positive = White mates, negative = Black mates */
  mate?: number
}

export interface InfoLine {
  depth?: number
  /** 1-based rank of this line when the engine is asked for several (MultiPV) */
  multipv?: number
  score?: Score
  pv?: string[]
}

export function sideToMove(fen: string): 'w' | 'b' {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w'
}

/** Parses `info depth 12 ... score cp 34 ... pv e2e4 e7e5`. Returns null for lines without a score. */
export function parseInfo(line: string, fen: string): InfoLine | null {
  if (!line.startsWith('info ')) return null
  const t = line.split(/\s+/)
  const out: InfoLine = {}
  const flip = sideToMove(fen) === 'b' ? -1 : 1
  for (let i = 1; i < t.length; i++) {
    if (t[i] === 'depth') out.depth = Number(t[i + 1])
    else if (t[i] === 'multipv') out.multipv = Number(t[i + 1])
    else if (t[i] === 'score') {
      const kind = t[i + 1]
      const value = Number(t[i + 2])
      if (Number.isFinite(value)) out.score = kind === 'mate' ? { mate: value * flip } : { cp: value * flip }
    } else if (t[i] === 'pv') {
      out.pv = t.slice(i + 1)
      break
    }
  }
  return out.score ? out : null
}

/** `bestmove e2e4 ponder e7e5` -> `e2e4`; `bestmove (none)` -> null. */
export function parseBestMove(line: string): string | null | undefined {
  if (!line.startsWith('bestmove')) return undefined
  const m = line.split(/\s+/)[1]
  return !m || m === '(none)' || m === '0000' ? null : m
}

export function uciToParts(uci: string): { from: string; to: string; promotion?: string } {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined }
}

/** Mate scores are mapped far outside normal centipawn range, closer mates being larger. */
export function scoreToCp(s: Score): number {
  if (s.mate !== undefined) {
    if (s.mate === 0) return 0
    return Math.sign(s.mate) * (100000 - Math.abs(s.mate) * 100)
  }
  return s.cp ?? 0
}

export function formatScore(s: Score): string {
  if (s.mate !== undefined) return `${s.mate > 0 ? '' : '-'}M${Math.abs(s.mate)}`
  const v = (s.cp ?? 0) / 100
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}`
}

/** Lichess's published centipawn -> win-probability curve, result in 0..100 for White. */
export function winPercent(cp: number): number {
  const clamped = Math.max(-1000, Math.min(1000, cp))
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1)
}

export type Judgement = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'

export interface MoveJudgement {
  judgement: Judgement
  /** win-percentage points the mover gave away */
  loss: number
  /** the mover was clearly better and let it slip */
  missedWin: boolean
}

/**
 * Compares the engine's evaluation before and after a move, from the mover's side.
 * Thresholds are this project's own choice (they are not Lichess's or Chess.com's):
 * <2 best, <5 good, <10 inaccuracy, <20 mistake, otherwise blunder.
 */
export function judgeMove(before: Score, after: Score, mover: 'w' | 'b'): MoveJudgement {
  const sign = mover === 'w' ? 1 : -1
  const wpBefore = winPercent(sign * scoreToCp(before))
  const wpAfter = winPercent(sign * scoreToCp(after))
  const loss = Math.max(0, wpBefore - wpAfter)
  const judgement: Judgement = loss < 2 ? 'best' : loss < 5 ? 'good' : loss < 10 ? 'inaccuracy' : loss < 20 ? 'mistake' : 'blunder'
  return { judgement, loss, missedWin: wpBefore >= 70 && loss >= 15 }
}
