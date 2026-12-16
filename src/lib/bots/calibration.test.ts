import { describe, expect, it } from 'vitest'
import { fitRatings, planPairs, type GameResult } from './calibration'

// deterministic "games": the expected score is split exactly as the Elo formula says
function simulate(pairs: [string, string, number, number][], n: number): GameResult[] {
  const out: GameResult[] = []
  for (const [a, b, ra, rb] of pairs) {
    const e = 1 / (1 + Math.pow(10, (rb - ra) / 400))
    const wins = Math.round(e * n)
    for (let i = 0; i < n; i++) out.push({ white: i % 2 ? a : b, black: i % 2 ? b : a, score: ((i % 2 ? (i < wins ? 1 : 0) : (i < wins ? 0 : 1)) as 0 | 1) })
  }
  return out
}

describe('fitRatings', () => {
  it('recovers a rating from results against a fixed anchor', () => {
    const games = simulate([['bot', 'anchor', 1700, 1500]], 200)
    const rows = fitRatings(games, { fixed: { anchor: 1500 }, prior: { bot: 1000 }, priorSd: 1000 })
    const bot = rows.find((r) => r.id === 'bot')!
    expect(bot.rating).toBeGreaterThan(1670)
    expect(bot.rating).toBeLessThan(1730)
    expect(bot.games).toBe(200)
  })

  it('rates a bot it never played the anchors with through a chain of other bots', () => {
    const games = [
      ...simulate([['b1', 'anchor', 1400, 1500], ['b1', 'b2', 1400, 1100], ['b2', 'b3', 1100, 800]], 300),
    ]
    const rows = fitRatings(games, { fixed: { anchor: 1500 }, prior: { b1: 1000, b2: 1000, b3: 1000 }, priorSd: 1000 })
    const get = (id: string) => rows.find((r) => r.id === id)!.rating
    expect(Math.abs(get('b1') - 1400)).toBeLessThan(40)
    expect(Math.abs(get('b2') - 1100)).toBeLessThan(50)
    expect(Math.abs(get('b3') - 800)).toBeLessThan(70)
  })

  it('stays finite when a bot wins every game', () => {
    const games: GameResult[] = Array.from({ length: 10 }, (_, i) => ({ white: i % 2 ? 'bot' : 'anchor', black: i % 2 ? 'anchor' : 'bot', score: i % 2 ? 1 : 0 }))
    const r = fitRatings(games, { fixed: { anchor: 1500 }, prior: { bot: 1600 } }).find((x) => x.id === 'bot')!
    expect(Number.isFinite(r.rating)).toBe(true)
    expect(r.rating).toBeGreaterThan(1600)
    expect(r.rating).toBeLessThan(3200)
  })
})

describe('planPairs', () => {
  it('pairs each bot with its two nearest stronger bots and the anchors around it', () => {
    const bots = [{ id: 'a', elo: 300 }, { id: 'b', elo: 500 }, { id: 'c', elo: 900 }, { id: 'd', elo: 1500 }]
    const anchors = [{ id: 'sf1320', elo: 1320 }, { id: 'sf1800', elo: 1800 }]
    const p = planPairs(bots, anchors).map(([x, y]) => `${x}-${y}`)
    expect(p).toContain('a-b'); expect(p).toContain('a-c'); expect(p).toContain('b-c'); expect(p).toContain('b-d')
    expect(p).toContain('a-sf1320'); expect(p).toContain('d-sf1320'); expect(p).toContain('d-sf1800')
    expect(p).not.toContain('d-a')
  })
})
