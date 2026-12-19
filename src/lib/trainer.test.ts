// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Chess } from 'chess.js'
import { TRAINER_LINES } from '../content/trainerLines'
import { INTERVAL_DAYS, cardKey, dueCount, nextState, readTrainer, recordRun, statusOf } from './trainer'

const DAY = 86_400_000
const NOW = Date.parse('2026-12-19T00:00:00Z')

describe('trainer lines', () => {
  it('are legal, at least 12 plies long, unique and not already over', () => {
    expect(new Set(TRAINER_LINES.map((l) => l.id)).size).toBe(TRAINER_LINES.length)
    for (const l of TRAINER_LINES) {
      const c = new Chess()
      for (const san of l.moves) expect(() => c.move(san), `${l.name}: ${san}`).not.toThrow()
      expect(l.moves.length, l.name).toBeGreaterThanOrEqual(12)
      expect(c.isGameOver(), l.name).toBe(false)
    }
  })
})

describe('spaced repetition', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })
  })
  it('moves a perfect run up one box and schedules it further out', () => {
    const a = nextState(undefined, true, NOW)
    expect(a).toMatchObject({ box: 1, runs: 1, perfect: 1 })
    expect(a.due).toBe(NOW + INTERVAL_DAYS[1] * DAY)
    const b = nextState(a, true, NOW)
    expect(b.box).toBe(2)
    expect(b.due).toBe(NOW + 3 * DAY)
  })
  it('sends a mistake back to box 1 (tomorrow) and never goes past box 5', () => {
    let s = nextState(undefined, true, NOW)
    for (let i = 0; i < 10; i++) s = nextState(s, true, NOW)
    expect(s.box).toBe(5)
    expect(s.due).toBe(NOW + 30 * DAY)
    const failed = nextState(s, false, NOW)
    expect(failed).toMatchObject({ box: 1, perfect: s.perfect })
    expect(failed.due).toBe(NOW + DAY)
  })
  it('reports new, due and later', () => {
    expect(statusOf(undefined, NOW)).toEqual({ kind: 'new' })
    const s = nextState(undefined, true, NOW)
    expect(statusOf(s, NOW)).toEqual({ kind: 'later', days: 1 })
    expect(statusOf(s, NOW + DAY)).toEqual({ kind: 'due' })
  })
  it('stores runs per line and side', () => {
    recordRun('italian', 'w', true, NOW)
    recordRun('italian', 'b', false, NOW)
    const all = readTrainer()
    expect(Object.keys(all).sort()).toEqual([cardKey('italian', 'b'), cardKey('italian', 'w')])
    expect(dueCount(all, NOW)).toBe(0)
    expect(dueCount(all, NOW + 2 * DAY)).toBe(2)
  })
  it('ignores broken storage contents', () => {
    localStorage.setItem('chessmatey.trainer.v1', '[1,2')
    expect(readTrainer()).toEqual({})
    localStorage.setItem('chessmatey.trainer.v1', JSON.stringify({ 'x:w': { box: 99, due: 1 } }))
    expect(readTrainer()).toEqual({})
  })
})
