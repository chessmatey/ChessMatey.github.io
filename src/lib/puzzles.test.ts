import { describe, expect, it } from 'vitest'
import { THEME_INFO, isSolverTurn, solverMoves, themeLabel } from './puzzles'

describe('puzzle helpers', () => {
  it('splits solver moves from opponent moves', () => {
    expect(solverMoves(['a1a2', 'b1b2', 'c1c2', 'd1d2', 'e1e2'])).toEqual(['b1b2', 'd1d2'])
    expect(solverMoves(['a1a2', 'b1b2'])).toEqual(['b1b2'])
  })
  it('knows whose turn each index is', () => {
    expect(isSolverTurn(0)).toBe(false)
    expect(isSolverTurn(1)).toBe(true)
    expect(isSolverTurn(2)).toBe(false)
    expect(isSolverTurn(3)).toBe(true)
  })
  it('labels themes, falling back to a readable name', () => {
    expect(themeLabel('fork')).toBe('Fork')
    expect(themeLabel('queenEndgame')).toBe('Queen Endgame')
    expect(THEME_INFO.mate.text.length).toBeGreaterThan(5)
  })
})
