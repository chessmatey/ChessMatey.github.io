import { describe, expect, it } from 'vitest'
import { clampElo, humanDelayMs, pickWeakMove, strengthFor, weakSettingsElo, type Candidate } from './strength'

// deterministic pseudo-random source
function lcg(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

describe('strengthFor', () => {
  it('uses the engine Elo option from 1320 up and full strength at 3200', () => {
    expect(strengthFor(1320).mode).toBe('uci')
    expect(strengthFor(1320).uciElo).toBe(1320)
    expect(strengthFor(2450).uciElo).toBe(2450)
    expect(strengthFor(3190).uciElo).toBe(3190)
    expect(strengthFor(3200).mode).toBe('full')
    expect(strengthFor(9999).mode).toBe('full')
  })
  it('uses the move-choice model below 1320', () => {
    for (const e of [250, 600, 1000, 1300]) expect(strengthFor(e).mode).toBe('weak')
    expect(strengthFor(250).temperature).toBeGreaterThan(strengthFor(1300).temperature)
    expect(strengthFor(250).depth).toBe(1)
    expect(strengthFor(250).carelessness).toBeGreaterThan(strengthFor(900).carelessness)
    expect(strengthFor(1000).carelessness).toBeGreaterThan(0)
    expect(strengthFor(1319).carelessness).toBeGreaterThan(0)
    expect(strengthFor(1319).depth).toBeLessThanOrEqual(6)
  })
  it('clamps to the supported range', () => {
    expect(clampElo(10)).toBe(250)
    expect(clampElo(99999)).toBe(3200)
    expect(strengthFor(10).mode).toBe('weak')
  })
  it('gets monotonically more careful as Elo rises', () => {
    let prev = Infinity
    for (let e = 250; e < 1320; e += 50) {
      const t = strengthFor(e).temperature
      expect(t).toBeLessThanOrEqual(prev)
      prev = t
    }
  })
})

describe('pickWeakMove', () => {
  const cands: Candidate[] = [
    { uci: 'e2e4', cp: 40 },
    { uci: 'd2d4', cp: 30 },
    { uci: 'g1f3', cp: 0 },
    { uci: 'a2a3', cp: -150 },
    { uci: 'h2h4', cp: -400 },
    { uci: 'f2f3', cp: -900 },
  ]
  const legal = ['e2e4', 'd2d4', 'g1f3', 'a2a3', 'h2h4', 'f2f3', 'b1c3', 'a2a4']
  const share = (elo: number, n = 4000) => {
    const rng = lcg(7)
    const s = strengthFor(elo)
    let best = 0
    for (let i = 0; i < n; i++) if (pickWeakMove(cands, legal, s, rng) === 'e2e4') best++
    return best / n
  }
  it('plays the best move more often as Elo rises', () => {
    expect(share(1300)).toBeGreaterThan(share(700))
    expect(share(700)).toBeGreaterThan(share(250))
  })
  it('only plays legal moves', () => {
    const rng = lcg(3)
    const s = strengthFor(300)
    for (let i = 0; i < 500; i++) expect(legal).toContain(pickWeakMove(cands, legal, s, rng))
  })
  it('handles degenerate input', () => {
    const s = strengthFor(500)
    expect(pickWeakMove([], [], s, Math.random)).toBeNull()
    expect(pickWeakMove([], ['a2a3'], s, () => 0.5)).toBe('a2a3')
    expect(pickWeakMove([{ uci: 'a2a3', cp: 0 }], ['a2a3', 'b2b3'], { ...s, carelessness: 0 }, () => 0.9)).toBe('a2a3')
  })
  it('copes with mate-sized scores without NaN', () => {
    const c: Candidate[] = [{ uci: 'a', cp: 99900 }, { uci: 'b', cp: -99900 }]
    const rng = lcg(1)
    for (let i = 0; i < 100; i++) expect(['a', 'b']).toContain(pickWeakMove(c, ['a', 'b'], { ...strengthFor(1300), carelessness: 0 }, rng))
  })
})

describe('humanDelayMs', () => {
  it('stays within a believable range', () => {
    const rng = lcg(5)
    for (const e of [250, 1000, 1700, 2500]) for (let i = 0; i < 50; i++) {
      const d = humanDelayMs(e, rng)
      expect(d).toBeGreaterThanOrEqual(300)
      expect(d).toBeLessThanOrEqual(1500)
    }
  })
  it('the weak-bot calibration curve is monotone and never above the label', () => {
    let prev = 0
    for (let e = 250; e <= 1320; e += 10) {
      const p = weakSettingsElo(e)
      expect(p).toBeGreaterThanOrEqual(prev)
      expect(p).toBeLessThanOrEqual(e)
      prev = p
    }
    expect(weakSettingsElo(250)).toBe(250)
  })
})
