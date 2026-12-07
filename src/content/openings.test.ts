import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { OPENINGS, matchOpenings } from './openings'

describe('opening lines', () => {
  it('every opening is a legal sequence of moves', () => {
    for (const op of OPENINGS) {
      const chess = new Chess()
      for (const m of op.moves) expect(() => chess.move(m)).not.toThrow()
    }
  })
  it('has unique names', () => {
    expect(new Set(OPENINGS.map((o) => o.name)).size).toBe(OPENINGS.length)
  })
})

describe('matchOpenings', () => {
  it('finds the most specific opening already reached', () => {
    expect(matchOpenings(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']).exact?.name).toBe('Italian Game')
    expect(matchOpenings(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']).exact?.name).toBe('Italian Game')
    expect(matchOpenings(['e4']).exact?.name).toBe("King's Pawn Game")
  })
  it('lists openings you could still reach', () => {
    const names = matchOpenings(['e4', 'e5']).continuations.map((o) => o.name)
    expect(names.includes('Italian Game')).toBe(true)
    expect(names.includes('Sicilian Defence')).toBe(false)
  })
  it('knows nothing about unnamed lines', () => {
    expect(matchOpenings(['a3']).exact).toBeNull()
  })
})
