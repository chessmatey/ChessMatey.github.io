import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { checkedKingSquare, getOutcome, legalTargets, timeoutOutcome, tryMove } from './engine'

const play = (chess: Chess, ...sans: string[]) => sans.forEach((s) => chess.move(s))

describe('legal moves', () => {
  it('rejects illegal moves without throwing', () => {
    const c = new Chess()
    expect(tryMove(c, 'e2', 'e5')).toBeNull()
    expect(tryMove(c, 'e7', 'e5')).toBeNull() // not Black's turn
    expect(tryMove(c, 'e1', 'e2')).toBeNull() // own piece in the way
    expect(c.fen()).toBe(new Chess().fen())
  })

  it('plays a legal move', () => {
    const c = new Chess()
    expect(tryMove(c, 'e2', 'e4')?.san).toBe('e4')
    expect(c.turn()).toBe('b')
  })

  it('does not let a pinned piece move off the pin line', () => {
    const c = new Chess('4r1k1/8/8/8/8/8/4B3/4K3 w - - 0 1')
    expect(legalTargets(c, 'e2')).toEqual([])
  })

  it('does not allow moving into check', () => {
    const c = new Chess('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1')
    expect(tryMove(c, 'e1', 'd2')).toBeNull() // d2 is attacked by the rook on e2
  })
})

describe('special moves', () => {
  it('offers both castling moves when legal', () => {
    const c = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    const targets = legalTargets(c, 'e1').map((t) => t.to)
    expect(targets.includes('g1')).toBe(true)
    expect(targets.includes('c1')).toBe(true)
  })

  it('forbids castling through an attacked square', () => {
    const c = new Chess('r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1') // rook on f2 attacks f1
    expect(legalTargets(c, 'e1').map((t) => t.to).includes('g1')).toBe(false)
  })

  it('forbids castling after the king has moved', () => {
    const c = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    play(c, 'Ke2', 'Ke7', 'Ke1', 'Ke8')
    expect(legalTargets(c, 'e1').map((t) => t.to).includes('g1')).toBe(false)
  })

  it('supports en passant', () => {
    const c = new Chess('4k3/8/8/8/3pP3/8/8/4K3 b - e3 0 1')
    const t = legalTargets(c, 'd4').find((x) => x.to === 'e3')
    expect(t?.capture).toBe(true)
    const m = tryMove(c, 'd4', 'e3')
    expect(m?.isEnPassant()).toBe(true)
    expect(c.get('e4')).toBeUndefined() // the captured pawn is removed (chess.js returns undefined for empty squares)
  })

  it('en passant is only available immediately', () => {
    const c = new Chess()
    play(c, 'e4', 'a6', 'e5', 'd5') // d5 double step next to the e5 pawn
    expect(legalTargets(c, 'e5').some((t) => t.to === 'd6')).toBe(true)
    play(c, 'Nf3', 'a5')
    expect(legalTargets(c, 'e5').some((t) => t.to === 'd6')).toBe(false)
  })

  it('flags promotion and requires a piece choice', () => {
    const c = new Chess('8/P6k/8/8/8/8/8/K7 w - - 0 1')
    const t = legalTargets(c, 'a7').find((x) => x.to === 'a8')
    expect(t?.promotion).toBe(true)
    expect(tryMove(c, 'a7', 'a8', 'n')?.san.startsWith('a8=N')).toBe(true)
    expect(c.get('a8')?.type).toBe('n')
  })
})

describe('game end detection', () => {
  it("detects fool's mate", () => {
    const c = new Chess()
    play(c, 'f3', 'e5', 'g4', 'Qh4#')
    expect(getOutcome(c)).toEqual({ result: 'black', reason: 'checkmate' })
  })

  it('detects scholar\'s mate for White', () => {
    const c = new Chess()
    play(c, 'e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#')
    expect(getOutcome(c)).toEqual({ result: 'white', reason: 'checkmate' })
  })

  it('detects stalemate', () => {
    const c = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')
    expect(getOutcome(c)).toEqual({ result: 'draw', reason: 'stalemate' })
  })

  it('detects insufficient material', () => {
    expect(getOutcome(new Chess('8/8/8/4k3/8/8/3K4/8 w - - 0 1'))?.reason).toBe('insufficient_material')
    expect(getOutcome(new Chess('8/8/8/4k3/8/8/3KB3/8 w - - 0 1'))?.reason).toBe('insufficient_material')
    expect(getOutcome(new Chess('8/8/8/4k3/8/8/3KR3/8 w - - 0 1'))).toBeNull()
  })

  it('detects threefold repetition', () => {
    const c = new Chess()
    play(c, 'Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1')
    expect(getOutcome(c)).toBeNull()
    play(c, 'Ng8')
    expect(getOutcome(c)).toEqual({ result: 'draw', reason: 'threefold' })
  })

  it('detects the fifty-move rule', () => {
    expect(getOutcome(new Chess('8/8/8/4k3/8/8/3K3R/8 w - - 99 80'))).toBeNull()
    expect(getOutcome(new Chess('8/8/8/4k3/8/8/3K3R/8 w - - 100 80'))?.reason).toBe('fifty_move')
  })

  it('reports no outcome in the starting position', () => {
    expect(getOutcome(new Chess())).toBeNull()
  })
})

describe('check display and timeouts', () => {
  it('finds the checked king', () => {
    const c = new Chess()
    play(c, 'e4', 'f6', 'Qh5+')
    expect(checkedKingSquare(c)).toBe('e8')
    expect(checkedKingSquare(new Chess())).toBeNull()
  })

  it('awards a timeout win when the opponent can still mate', () => {
    expect(timeoutOutcome(new Chess(), 'b')).toEqual({ result: 'white', reason: 'timeout' })
  })

  it('draws a timeout when the opponent has only a bare king or a lone minor piece', () => {
    expect(timeoutOutcome(new Chess('8/8/8/4k3/8/8/3K4/8 w - - 0 1'), 'b').result).toBe('draw')
    expect(timeoutOutcome(new Chess('8/8/8/4k3/8/8/3KB3/8 w - - 0 1'), 'b').result).toBe('draw')
    expect(timeoutOutcome(new Chess('8/8/8/4k3/8/8/3KP3/8 w - - 0 1'), 'b').result).toBe('white')
  })
})
