import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { BOTS } from './roster'
import { bookDepth, bookMove, REPERTOIRES, repertoireFor } from './openings'

describe('opening books', () => {
  it('every book line is a legal game from the start position', () => {
    for (const r of REPERTOIRES) {
      for (const line of [...r.asWhite, ...r.asBlack]) {
        const c = new Chess()
        for (const san of line) expect(() => c.move(san), `${r.id}: ${line.join(' ')}`).not.toThrow()
      }
    }
  })

  it('white lines start with a white move and every black repertoire covers e4, d4, c4 and Nf3', () => {
    for (const r of REPERTOIRES) {
      expect(r.asWhite.length).toBeGreaterThan(0)
      const firsts = new Set(r.asBlack.map((l) => l[0]))
      for (const f of ['e4', 'd4', 'c4', 'Nf3']) expect(firsts.has(f), `${r.id} lacks a reply to ${f}`).toBe(true)
    }
  })

  it('every named bot has a repertoire; the plain engine and adaptive coach do not', () => {
    for (const b of BOTS) expect(repertoireFor(b), b.name).not.toBeNull()
    expect(repertoireFor({ id: 'stockfish', mood: 'serious' })).toBeNull()
    expect(repertoireFor({ id: 'adaptive', mood: 'calm' })).toBeNull()
  })

  it('beginners have no book and stronger bots remember more', () => {
    expect(bookDepth(250)).toBe(0)
    expect(bookDepth(2300)).toBeGreaterThan(bookDepth(1200))
  })

  it('follows its line, answers 1.e4 as Black from its own book, and leaves the book when the opponent deviates', () => {
    const bot = { id: 'x', mood: 'serious' as const, elo: 2000 }
    expect(bookMove(bot, 'w', [], () => 0.4)).toBe('e4') // two lines start differently (e4, d4): the roll picks the first
    expect(bookMove(bot, 'w', [], () => 0.9)).toBe('d4')
    expect(bookMove(bot, 'w', ['e4', 'e5', 'Nf3', 'Nc6'], () => 0.5)).toBe('Bb5')
    expect(bookMove(bot, 'b', ['e4'], () => 0.5)).toBe('e5')
    expect(bookMove(bot, 'b', ['e4', 'c5'], () => 0.5)).toBeNull()
    expect(bookMove(bot, 'w', [], () => 0.05)).toBeNull() // the 15% chance of leaving book early
    expect(bookMove({ ...bot, elo: 300 }, 'w', [], () => 0.5)).toBeNull()
  })
})
