import { describe, expect, it } from 'vitest'
import { isBrilliant, isPieceSacrifice } from './analysis'

describe('isPieceSacrifice', () => {
  it('a rook stepping onto a square a pawn attacks is a sacrifice', () => {
    expect(isPieceSacrifice('4k3/8/1p6/8/8/8/8/R3K3 w - - 0 1', 'a1a5')).toBe(true)
  })
  it('a safe rook move is not', () => {
    expect(isPieceSacrifice('4k3/8/1p6/8/8/8/8/R3K3 w - - 0 1', 'a1a2')).toBe(false)
  })
  it('an even knight trade that is defended is not a sacrifice', () => {
    expect(isPieceSacrifice('4k3/8/5n2/8/4P3/4N3/8/4K3 w - - 0 1', 'e3d5')).toBe(false)
  })
  it('pawn moves and king moves never count', () => {
    expect(isPieceSacrifice('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e2e4')).toBe(false)
    expect(isPieceSacrifice('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e1d1')).toBe(false)
  })
  it('a capture that wins back as much as the piece is not a sacrifice', () => {
    expect(isPieceSacrifice('4k3/8/1p6/r7/8/8/8/R3K3 w - - 0 1', 'a1a5')).toBe(false)
  })
})

describe('isBrilliant', () => {
  const fen = '4k3/8/1p6/8/8/8/8/R3K3 w - - 0 1'
  it('needs the sacrifice to keep the position healthy', () => {
    expect(isBrilliant(fen, 'a1a5', { cp: 50 }, { cp: 60 }, 'w')).toBe(true)
  })
  it('is not brilliant when already completely winning', () => {
    expect(isBrilliant(fen, 'a1a5', { cp: 1500 }, { cp: 1500 }, 'w')).toBe(false)
  })
  it('is not brilliant when the move throws the advantage away', () => {
    expect(isBrilliant(fen, 'a1a5', { cp: 50 }, { cp: -300 }, 'w')).toBe(false)
  })
  it('works for Black as well', () => {
    expect(isBrilliant('r3k3/8/8/8/8/1P6/8/4K3 b - - 0 1', 'a8a4', { cp: -50 }, { cp: -60 }, 'b')).toBe(true)
  })
})
