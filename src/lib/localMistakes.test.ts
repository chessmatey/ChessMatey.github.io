// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mistakeId, readLocalMistakes, recordLocalAttempt, removeLocalMistake, saveLocalMistakes } from './localMistakes'
import type { SavableMistake } from './engine/analysis'

const m = (ply: number, fen = `8/8/8/8/8/8/8/K6${ply} w - - 0 1`): SavableMistake => ({ ply, fen, played_uci: 'a1a2', best_uci: 'a1b1', best_san: 'Kb1', loss_cp: 250, kind: 'mistake' })

describe('mistakes from bot games', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })
  })
  it('saves new positions once, however often the same game is saved', () => {
    expect(saveLocalMistakes([m(3), m(7)], 'vs Rhea (2450)')).toBe(2)
    expect(saveLocalMistakes([m(3), m(7)], 'vs Rhea (2450)')).toBe(0)
    expect(readLocalMistakes()).toHaveLength(2)
    expect(readLocalMistakes()[0].source).toBe('vs Rhea (2450)')
  })
  it('treats the same position with different move clocks as one', () => {
    expect(mistakeId('8/8/8/8/8/8/8/K7 w - - 5 30', 'a1b1')).toBe(mistakeId('8/8/8/8/8/8/8/K7 w - - 0 1', 'a1b1'))
  })
  it('counts attempts, marks solved and can delete', () => {
    saveLocalMistakes([m(3)], 'x')
    const id = readLocalMistakes()[0].id
    expect(recordLocalAttempt(id, false)[0]).toMatchObject({ attempts: 1, solved_at: null })
    expect(recordLocalAttempt(id, true, new Date('2026-12-19T00:00:00Z'))[0]).toMatchObject({ attempts: 2, solved_at: '2026-12-19T00:00:00.000Z' })
    expect(removeLocalMistake(id)).toEqual([])
    expect(readLocalMistakes()).toEqual([])
  })
  it('survives broken storage contents', () => {
    localStorage.setItem('chessmatey.mistakes.v1', '{nope')
    expect(readLocalMistakes()).toEqual([])
  })
})
