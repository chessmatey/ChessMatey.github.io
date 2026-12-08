import { describe, expect, it } from 'vitest'
import { buildFen, cellsFromFen, EMPTY_CELLS, isPlayable, possibleCastling, validatePosition } from './editor'
import { START_FEN } from './engine'

const all = { K: true, Q: true, k: true, q: true }

describe('board editor helpers', () => {
  it('round-trips the starting position', () => {
    expect(buildFen(cellsFromFen(START_FEN), 'w', all)).toBe(START_FEN)
  })
  it('drops castling rights that the pieces cannot support', () => {
    const cells = cellsFromFen('4k3/8/8/8/8/8/8/4K2R w - - 0 1')
    expect(possibleCastling(cells)).toEqual({ K: true, Q: false, k: false, q: false })
    expect(buildFen(cells, 'w', all)).toBe('4k3/8/8/8/8/8/8/4K2R w K - 0 1')
  })
  it('requires exactly one king per side', () => {
    expect(validatePosition(buildFen(EMPTY_CELLS, 'w', all)).ok).toBe(false)
    expect(validatePosition('4k3/8/8/8/8/8/8/4K3 w - - 0 1').ok).toBe(true)
  })
  it('rejects pawns on the back ranks', () => {
    expect(validatePosition('P3k3/8/8/8/8/8/8/4K3 w - - 0 1').ok).toBe(false)
  })
  it('rejects a position where the side not to move is in check', () => {
    // White to move, but Black's king is attacked by the rook: impossible.
    expect(validatePosition('4k3/8/8/8/8/8/8/4RK2 w - - 0 1').ok).toBe(false)
  })
  it('allows the side to move to be in check', () => {
    expect(validatePosition('4k3/8/8/8/8/8/8/4RK2 b - - 0 1').ok).toBe(true)
  })
  it('flags finished positions as not playable', () => {
    expect(isPlayable('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toBe(false) // stalemate
    expect(isPlayable(START_FEN)).toBe(true)
  })
})
