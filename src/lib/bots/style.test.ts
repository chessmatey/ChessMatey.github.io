import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { STYLES, bonusesFor, featuresOf, pickStyled, styleBonus } from './style'
import { chooseBotMove, type SearchFn } from './play'

describe('move features and style bonuses', () => {
  it('reads checks, captures, castling and flank pawns from real moves', () => {
    const chess = new Chess('r3k2r/pppq1ppp/2n5/3pp3/3PP3/2N2N2/PPP2PPP/R2QK2R w KQkq - 0 1')
    const byUci = new Map(chess.moves({ verbose: true }).map((m) => [m.from + m.to + (m.promotion ?? ''), featuresOf(m)]))
    expect(byUci.get('e1g1')).toMatchObject({ castle: true, capture: false })
    expect(byUci.get('d4e5')).toMatchObject({ capture: true, piece: 'p', center: true })
    expect(byUci.get('a2a4')).toMatchObject({ flank: true, piece: 'p' })
    expect(byUci.get('c3d5')).toMatchObject({ capture: true, piece: 'n' })
    const mate = featuresOf(new Chess('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1').moves({ verbose: true }).find((m) => m.san === 'Ra8#')!)
    expect(mate.check).toBe(true)
  })

  it('styles reward what they say they like', () => {
    const f = (o: Partial<ReturnType<typeof featuresOf>>) => ({ capture: false, check: false, piece: 'n' as const, castle: false, flank: false, center: false, ...o })
    expect(styleBonus(STYLES.attacker, f({ check: true }))).toBeGreaterThan(styleBonus(STYLES.attacker, f({})))
    expect(styleBonus(STYLES.turtle, f({ castle: true, piece: 'k' }))).toBeGreaterThan(0)
    expect(styleBonus(STYLES.turtle, f({ piece: 'q' }))).toBeLessThan(0)
    expect(styleBonus(STYLES.pusher, f({ piece: 'p' }))).toBeGreaterThan(styleBonus(STYLES.pusher, f({ piece: 'b' })))
    expect(styleBonus(STYLES.hypermodern, f({ piece: 'p', flank: true }))).toBeGreaterThan(styleBonus(STYLES.hypermodern, f({ piece: 'p', center: true })))
    expect(styleBonus(STYLES.balanced, f({ check: true, capture: true }))).toBe(0)
  })

  it('gives balanced bots no bonuses and styled bots one for every legal move', () => {
    const fen = new Chess().fen()
    expect(bonusesFor(fen, STYLES.balanced).size).toBe(0)
    expect(bonusesFor(fen, STYLES.pusher).size).toBe(20)
  })
})

describe('pickStyled', () => {
  const cands = [{ uci: 'a2a3', cp: 50 }, { uci: 'b2b4', cp: 40 }, { uci: 'g1f3', cp: -120 }]
  const bonuses = new Map([['b2b4', 30], ['g1f3', 200]])
  it('prefers its style among moves that are close to the engine choice', () => {
    expect(pickStyled(cands, 'a2a3', bonuses, STYLES.attacker, () => 0)).toBe('b2b4')
  })
  it('never strays further than its window, even for a huge bonus', () => {
    expect(pickStyled(cands, 'a2a3', bonuses, STYLES.attacker, () => 0)).not.toBe('g1f3')
  })
  it('never picks a move better than the engine choice, so a style cannot make a bot stronger than its Elo', () => {
    const better = [{ uci: 'a2a3', cp: 50 }, { uci: 'e2e4', cp: 160 }, { uci: 'b2b4', cp: 45 }]
    expect(pickStyled(better, 'a2a3', new Map([['e2e4', 100]]), STYLES.attacker, () => 0)).toBe('a2a3')
  })
  it('keeps the engine move for balanced bots, when the engine move is unknown, and when mate is on the board', () => {
    expect(pickStyled(cands, 'a2a3', bonuses, STYLES.balanced, () => 0)).toBe('a2a3')
    expect(pickStyled(cands, 'h2h3', bonuses, STYLES.attacker, () => 0)).toBe('h2h3')
    expect(pickStyled([{ uci: 'a2a3', cp: 99000 }, { uci: 'b2b4', cp: 98990 }], 'a2a3', bonuses, STYLES.attacker, () => 0)).toBe('a2a3')
  })
})

describe('chooseBotMove with a style', () => {
  const fen = new Chess().fen()
  const legal = new Chess().moves({ verbose: true }).map((m) => m.from + m.to)
  // a pretend engine: it reports four lines (white's point of view) and chooses e2e4
  const fake: SearchFn = async (_f, options, onLine) => {
    if (options.multipv) {
      ;[['e2e4', 40], ['d2d4', 38], ['g1f3', 36], ['a2a4', -150]].forEach(([uci, cp], i) => onLine?.({ multipv: i + 1, depth: 12, score: { cp: cp as number }, pv: [uci as string] }))
    }
    return { bestMove: 'e2e4', score: { cp: 40 }, pv: ['e2e4'], depth: 12 }
  }
  it('a full-strength bot thinks for as long as it is told to, and a limited one ignores that', async () => {
    const seen: (number | undefined)[] = []
    const spy: SearchFn = async (_f, o) => { seen.push(o.movetime); return { bestMove: 'e2e4', score: { cp: 30 }, pv: ['e2e4'], depth: 20 } }
    await chooseBotMove(spy, fen, 3200, legal, () => 0, 'balanced', 6000)
    await chooseBotMove(spy, fen, 3200, legal, () => 0, 'balanced')
    await chooseBotMove(spy, fen, 2200, legal, () => 0, 'balanced', 6000)
    expect(seen).toEqual([6000, 3000, 900])
  })
  it('a strong balanced bot plays the engine move', async () => {
    expect((await chooseBotMove(fake, fen, 2200, legal, () => 0, 'balanced')).bestMove).toBe('e2e4')
  })
  it('a strong hypermodern bot may pick a close alternative but never the move that is far worse', async () => {
    const r = await chooseBotMove(fake, fen, 2200, legal, () => 0, 'hypermodern')
    expect(['e2e4', 'd2d4', 'g1f3']).toContain(r.bestMove) // never the 190cp-worse a2a4
  })
  it('a strong bot never plays a move far worse than the engine choice, whatever its style', async () => {
    for (const style of Object.keys(STYLES) as (keyof typeof STYLES)[]) {
      const r = await chooseBotMove(fake, fen, 1800, legal, () => 0.3, style)
      expect(r.bestMove).not.toBe('a2a4')
    }
  })
})
