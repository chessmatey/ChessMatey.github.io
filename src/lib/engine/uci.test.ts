import { describe, expect, it } from 'vitest'
import { formatScore, judgeMove, parseBestMove, parseInfo, scoreToCp, sideToMove, uciToParts, winPercent } from './uci.ts'

const W = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const B = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'

describe('UCI parsing', () => {
  it('reads depth, score and principal variation', () => {
    const r = parseInfo('info depth 12 seldepth 16 multipv 1 score cp 34 nodes 1000 nps 500000 pv e2e4 e7e5 g1f3', W)
    expect(r?.depth).toBe(12)
    expect(r?.score).toEqual({ cp: 34 })
    expect(r?.pv).toEqual(['e2e4', 'e7e5', 'g1f3'])
  })
  it("converts scores to White's point of view when Black is to move", () => {
    expect(parseInfo('info depth 10 score cp 50 pv e7e5', B)?.score).toEqual({ cp: -50 })
    expect(parseInfo('info depth 10 score mate 3 pv e7e5', B)?.score).toEqual({ mate: -3 })
    expect(parseInfo('info depth 10 score mate -2 pv e7e5', B)?.score).toEqual({ mate: 2 })
  })
  it('ignores lines that carry no score', () => {
    expect(parseInfo('info string NNUE evaluation using nn.nnue', W)).toBeNull()
    expect(parseInfo('uciok', W)).toBeNull()
    expect(parseInfo('info depth 1 currmove e2e4 currmovenumber 1', W)).toBeNull()
  })
  it('reads best moves', () => {
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toBe('e2e4')
    expect(parseBestMove('bestmove e7e8q')).toBe('e7e8q')
    expect(parseBestMove('bestmove (none)')).toBeNull()
    expect(parseBestMove('info depth 1')).toBe(undefined)
  })
  it('splits UCI moves', () => {
    expect(uciToParts('e2e4')).toEqual({ from: 'e2', to: 'e4', promotion: undefined })
    expect(uciToParts('a7a8q')).toEqual({ from: 'a7', to: 'a8', promotion: 'q' })
  })
  it('finds the side to move', () => {
    expect(sideToMove(W)).toBe('w')
    expect(sideToMove(B)).toBe('b')
  })
})

describe('scores', () => {
  it('formats centipawns and mates', () => {
    expect(formatScore({ cp: 34 })).toBe('+0.34')
    expect(formatScore({ cp: -120 })).toBe('-1.20')
    expect(formatScore({ cp: 0 })).toBe('0.00')
    expect(formatScore({ mate: 3 })).toBe('M3')
    expect(formatScore({ mate: -2 })).toBe('-M2')
  })
  it('ranks nearer mates above farther mates and above any material edge', () => {
    expect(scoreToCp({ mate: 1 })).toBeGreaterThan(scoreToCp({ mate: 5 }))
    expect(scoreToCp({ mate: 5 })).toBeGreaterThan(scoreToCp({ cp: 3000 }))
    expect(scoreToCp({ mate: -1 })).toBeLessThan(scoreToCp({ mate: -5 }))
  })
  it('maps centipawns to win probability', () => {
    expect(winPercent(0)).toBeCloseTo(50, 5)
    expect(winPercent(300)).toBeGreaterThan(70)
    expect(winPercent(-300)).toBeLessThan(30)
    expect(winPercent(300) + winPercent(-300)).toBeCloseTo(100, 5)
  })
})

describe('move judgement', () => {
  it('calls an unchanged evaluation best', () => {
    expect(judgeMove({ cp: 20 }, { cp: 15 }, 'w').judgement).toBe('best')
  })
  it('detects a blunder for White', () => {
    expect(judgeMove({ cp: 100 }, { cp: -500 }, 'w').judgement).toBe('blunder')
  })
  it('reads the same swing from Black\'s side as a blunder only when it favours White', () => {
    expect(judgeMove({ cp: -100 }, { cp: 500 }, 'b').judgement).toBe('blunder')
    expect(judgeMove({ cp: -100 }, { cp: -500 }, 'b').judgement).toBe('best') // got better for Black
  })
  it('grades smaller losses between good and mistake', () => {
    const j = (after: number) => judgeMove({ cp: 0 }, { cp: after }, 'w').judgement
    expect(j(-40)).toBe('good')
    expect(j(-100)).toBe('inaccuracy')
    expect(j(-200)).toBe('mistake')
  })
  it('flags a missed win and a missed mate', () => {
    expect(judgeMove({ cp: 400 }, { cp: 20 }, 'w').missedWin).toBe(true)
    expect(judgeMove({ mate: 2 }, { cp: 100 }, 'w').missedWin).toBe(true)
    expect(judgeMove({ cp: 400 }, { cp: 350 }, 'w').missedWin).toBe(false)
  })
})

describe('parseInfo multipv', () => {
  it('reads the line rank', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    const r = parseInfo('info depth 8 seldepth 10 multipv 3 score cp 21 nodes 5 pv d2d4 d7d5', fen)
    expect(r?.multipv).toBe(3)
    expect(r?.score).toEqual({ cp: 21 })
  })
})
