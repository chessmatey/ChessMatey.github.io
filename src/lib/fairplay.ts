/**
 * Pure maths for the moderators' engine check (no DOM, no worker, so it can be unit-tested).
 *
 * The engine looks at the position before every move of one player and ranks the best few moves; the player's actual move
 * is compared with that list. Engine agreement alone proves nothing (forced and obvious moves match for everybody), so the
 * result is only a signal that is shown to a human moderator next to timing data. The server caps how many points it can add.
 */
export interface EngineLine { uci: string; cp: number }

export interface AnalysedMove {
  ply: number
  /** colour of the player who made the move */
  mover: 'w' | 'b'
  uci: string
  /** the engine's best lines for the position before the move, best first, centipawns from White's point of view */
  lines: EngineLine[]
  /** engine evaluation of the position after the move (White's point of view), or null if the game ended with it */
  afterCp: number | null
}

export interface EngineSummary {
  moves: number
  top1: number
  top3: number
  acpl: number
}

/** Openings are memorised and decided positions prove nothing, so those moves are left out (like most published methods do). */
export const FIRST_ANALYSED_PLY = 11
export const DECIDED_CP = 500
export const LOSS_CAP_CP = 500

export function summariseEngine(all: AnalysedMove[], color: 'w' | 'b'): EngineSummary {
  let n = 0, t1 = 0, t3 = 0, loss = 0
  for (const m of all) {
    if (m.mover !== color || m.ply < FIRST_ANALYSED_PLY) continue
    if (m.lines.length < 2) continue // a forced move says nothing
    const sign = color === 'w' ? 1 : -1
    const best = m.lines[0].cp * sign
    if (Math.abs(best) > DECIDED_CP) continue
    n++
    if (m.lines[0].uci === m.uci) t1++
    if (m.lines.slice(0, 3).some((l) => l.uci === m.uci)) t3++
    const played = m.lines.find((l) => l.uci === m.uci)
    const after = m.afterCp !== null ? m.afterCp * sign : played ? played.cp * sign : best
    loss += Math.min(LOSS_CAP_CP, Math.max(0, best - after))
  }
  return n === 0 ? { moves: 0, top1: 0, top3: 0, acpl: 0 } : { moves: n, top1: t1 / n, top3: t3 / n, acpl: loss / n }
}
