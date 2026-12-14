import { describe, expect, it } from 'vitest'
import { endBadges, moveBadge } from './badges'

describe('endBadges', () => {
  it("marks the mated king and the winner's king after fool's mate", () => {
    const fen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'
    expect(endBadges(fen)).toEqual([
      { square: 'e1', kind: 'checkmate' },
      { square: 'e8', kind: 'winner' },
    ])
  })
  it('marks both kings in a stalemate', () => {
    const kinds = endBadges('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').map((b) => b.kind)
    expect(kinds).toEqual(['draw', 'draw'])
  })
  it('has no badges in an ordinary position', () => {
    expect(endBadges('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toEqual([])
  })
})

describe('moveBadge', () => {
  it('brilliant wins over everything else', () => {
    expect(moveBadge({ judgement: 'best', brilliant: true }, 'e4')).toEqual([{ square: 'e4', kind: 'brilliant' }])
  })
  it('shows blunders and nothing for ordinary good moves', () => {
    expect(moveBadge({ judgement: 'blunder', brilliant: false }, 'e4')).toEqual([{ square: 'e4', kind: 'blunder' }])
    expect(moveBadge({ judgement: 'good', brilliant: false }, 'e4')).toEqual([])
    expect(moveBadge(undefined, 'e4')).toEqual([])
  })
})
