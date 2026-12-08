import { describe, expect, it } from 'vitest'
import { premoveTargets, resolvePremove, withTurnSwapped } from './premove'
import { START_FEN } from './engine'

describe('premoves', () => {
  it('swaps the side to move and clears en passant', () => {
    expect(withTurnSwapped('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1')).toBe(
      'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1',
    )
    expect(withTurnSwapped('bad')).toBeNull()
  })

  it('lists targets for the side that is NOT on move', () => {
    // After 1.e4 it is Black's move, but White's g1 knight can still be given a premove target.
    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'
    const white = premoveTargets(afterE4, 'g1').map((t) => t.to).sort()
    expect(white).toEqual(['e2', 'f3', 'h3'])
  })

  it('plays a premove that is still legal', () => {
    expect(resolvePremove(START_FEN, { from: 'e2', to: 'e4' })).toEqual({ from: 'e2', to: 'e4', promotion: undefined })
  })

  it('drops a premove that became illegal', () => {
    expect(resolvePremove(START_FEN, { from: 'e2', to: 'e5' })).toBeNull()
    expect(resolvePremove(START_FEN, { from: 'e7', to: 'e5' })).toBeNull() // not Black's turn
  })
})
