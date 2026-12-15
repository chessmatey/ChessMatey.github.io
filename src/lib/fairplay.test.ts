import { describe, expect, it } from 'vitest'
import { summariseEngine, type AnalysedMove } from './fairplay'

const mk = (ply: number, uci: string, lines: [string, number][], afterCp: number | null): AnalysedMove => ({
  ply, mover: ply % 2 === 1 ? 'w' : 'b', uci, lines: lines.map(([u, cp]) => ({ uci: u, cp })), afterCp,
})

describe('summariseEngine', () => {
  it('ignores the opening, forced moves and decided positions', () => {
    const moves = [
      mk(9, 'a2a3', [['a2a3', 0], ['b2b3', 0]], 0), // opening
      mk(11, 'a2a3', [['a2a3', 0]], 0), // forced
      mk(13, 'a2a3', [['a2a3', 900], ['b2b3', 880]], 900), // already decided
      mk(15, 'a2a3', [['a2a3', 20], ['b2b3', 10]], 20), // counted
    ]
    expect(summariseEngine(moves, 'w')).toEqual({ moves: 1, top1: 1, top3: 1, acpl: 0 })
  })

  it('measures top-move agreement and centipawn loss from the mover\'s point of view', () => {
    const moves = [
      mk(11, 'e2e4', [['e2e4', 30], ['d2d4', 25], ['g1f3', 20]], 30),   // best
      mk(13, 'd2d4', [['e2e4', 30], ['d2d4', 25], ['g1f3', 20]], 5),    // 2nd choice, loses 25
      mk(15, 'h2h4', [['e2e4', 30], ['d2d4', 25], ['g1f3', 20]], -170), // not in top 3, loses 200
      mk(17, 'g1f3', [['e2e4', 30], ['d2d4', 25], ['g1f3', 20]], 20),   // 3rd choice, loses 10
    ]
    const s = summariseEngine(moves, 'w')
    expect(s.moves).toBe(4)
    expect(s.top1).toBeCloseTo(0.25)
    expect(s.top3).toBeCloseTo(0.75)
    expect(s.acpl).toBeCloseTo((0 + 25 + 200 + 10) / 4)
  })

  it('treats Black\'s scores as reversed and caps a single blunder', () => {
    const lines: [string, number][] = [['e7e5', -20], ['c7c5', -10]]
    const s = summariseEngine([mk(12, 'a7a6', lines, 900)], 'b')
    expect(s.moves).toBe(1)
    expect(s.acpl).toBe(500)
    expect(s.top3).toBe(0)
  })

  it('returns zeros when nothing can be analysed', () => {
    expect(summariseEngine([], 'w')).toEqual({ moves: 0, top1: 0, top3: 0, acpl: 0 })
  })
})
