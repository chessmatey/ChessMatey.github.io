// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextAdaptiveElo, readAdaptive, recordAdaptive, resetAdaptive, ADAPTIVE_START } from './adaptive'

describe('adaptive coach', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('moves up on a win (less with help), down on a loss, stays on a draw, and stays inside the range', () => {
    expect(nextAdaptiveElo(800, 'win', 0)).toBe(900)
    expect(nextAdaptiveElo(800, 'win', 2)).toBe(850)
    expect(nextAdaptiveElo(800, 'loss', 0)).toBe(700)
    expect(nextAdaptiveElo(800, 'draw', 0)).toBe(800)
    expect(nextAdaptiveElo(250, 'loss', 0)).toBe(250)
    expect(nextAdaptiveElo(2800, 'win', 0)).toBe(2800)
  })

  it('remembers results between games and can be reset', () => {
    expect(readAdaptive().elo).toBe(ADAPTIVE_START)
    recordAdaptive('win', 0)
    const s = recordAdaptive('loss', 0)
    expect(s).toMatchObject({ elo: 800, games: 2, wins: 1, losses: 1, draws: 0 })
    expect(readAdaptive().games).toBe(2)
    resetAdaptive()
    expect(readAdaptive().games).toBe(0)
  })

  it('ignores damaged stored data', () => {
    localStorage.setItem('chessmatey.adaptive.v1', '{"elo":"high"}')
    expect(readAdaptive().elo).toBe(ADAPTIVE_START)
  })
})
