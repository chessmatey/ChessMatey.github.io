import { describe, expect, it } from 'vitest'
import { DEFAULT_RATING, isRatedEligible, rateGame, updateGlicko2 } from './rating.ts'

describe('Glicko-2', () => {
  it('matches the worked example from Glickman (2013)', () => {
    const player = { rating: 1500, rd: 200, vol: 0.06 }
    const out = updateGlicko2(
      player,
      [
        { opponent: { rating: 1400, rd: 30, vol: 0.06 }, score: 1 },
        { opponent: { rating: 1550, rd: 100, vol: 0.06 }, score: 0 },
        { opponent: { rating: 1700, rd: 300, vol: 0.06 }, score: 0 },
      ],
      0.5,
    )
    expect(out.rating).toBeCloseTo(1464.06, 1)
    expect(out.rd).toBeCloseTo(151.52, 1)
    expect(out.vol).toBeCloseTo(0.05999, 4)
  })

  it('only grows RD when the player has no games', () => {
    const out = updateGlicko2({ rating: 1600, rd: 100, vol: 0.06 }, [])
    expect(out.rating).toBe(1600)
    expect(out.rd).toBeGreaterThan(100)
  })

  it('winner gains, loser drops, and the winner of equal players gains what a loser loses (roughly)', () => {
    const { white, black } = rateGame(DEFAULT_RATING, DEFAULT_RATING, 1)
    expect(white.rating).toBeGreaterThan(1500)
    expect(black.rating).toBeLessThan(1500)
    expect(white.rating - 1500).toBeCloseTo(1500 - black.rating, 5)
  })

  it('a draw between equal players leaves ratings unchanged', () => {
    const { white, black } = rateGame(DEFAULT_RATING, DEFAULT_RATING, 0.5)
    expect(white.rating).toBeCloseTo(1500, 5)
    expect(black.rating).toBeCloseTo(1500, 5)
  })

  it('shrinks RD after a game', () => {
    const { white } = rateGame(DEFAULT_RATING, DEFAULT_RATING, 1)
    expect(white.rd).toBeLessThan(350)
  })
})

describe('rating eligibility', () => {
  const base = { rated: true, plyCount: 20, whiteId: 'a', blackId: 'b', pairGamesLast24h: 0 }

  it('accepts a normal rated game', () => {
    expect(isRatedEligible(base).eligible).toBe(true)
  })
  it('rejects casual games', () => {
    expect(isRatedEligible({ ...base, rated: false }).eligible).toBe(false)
  })
  it('rejects games abandoned almost immediately', () => {
    expect(isRatedEligible({ ...base, plyCount: 2 }).eligible).toBe(false)
  })
  it('rejects playing yourself', () => {
    expect(isRatedEligible({ ...base, blackId: 'a' }).eligible).toBe(false)
  })
  it('rejects rating farming between the same pair', () => {
    expect(isRatedEligible({ ...base, pairGamesLast24h: 6 }).eligible).toBe(false)
    expect(isRatedEligible({ ...base, pairGamesLast24h: 5 }).eligible).toBe(true)
  })
})
