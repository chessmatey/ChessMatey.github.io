import { describe, expect, it } from 'vitest'
import { BOTS, CATEGORY_INFO, botById, botsIn, engineBot } from './roster'
import { crownsForAssists } from './crowns'
import { reactionFor } from './chat'
import { MAX_BOT_ELO, MIN_BOT_ELO } from './strength'

describe('roster', () => {
  it('has unique ids, names and Elo values inside the supported range', () => {
    expect(new Set(BOTS.map((b) => b.id)).size).toBe(BOTS.length)
    expect(new Set(BOTS.map((b) => b.elo)).size).toBe(BOTS.length)
    for (const b of BOTS) {
      expect(b.elo).toBeGreaterThanOrEqual(MIN_BOT_ELO)
      expect(b.elo).toBeLessThan(MAX_BOT_ELO)
      expect(b.name.length).toBeGreaterThan(1)
      for (const line of [b.title, b.bio, b.hello, b.wins, b.loses, b.draws]) expect(line.trim().length).toBeGreaterThan(3)
    }
  })
  it('covers every category with several bots, weakest to strongest', () => {
    for (const cat of Object.keys(CATEGORY_INFO) as (keyof typeof CATEGORY_INFO)[]) {
      const list = botsIn(cat)
      expect(list.length).toBeGreaterThanOrEqual(6)
      expect([...list].sort((a, b) => a.elo - b.elo)).toEqual(list)
    }
    expect(BOTS.length).toBeGreaterThanOrEqual(36)
  })
  it('gives every bot its own look', () => {
    const looks = new Set(BOTS.map((b) => JSON.stringify(b.avatar)))
    expect(looks.size).toBe(BOTS.length)
  })
  it('looks bots up and builds the engine opponent', () => {
    expect(botById('pebble')?.elo).toBe(250)
    expect(botById('nobody')).toBeUndefined()
    expect(engineBot(1234).elo).toBe(1234)
    expect(engineBot(99999).elo).toBe(3200)
    expect(engineBot(3200).title).toBe('Full strength')
    expect(engineBot(1).elo).toBe(250)
  })
})

describe('crowns and chat', () => {
  it('awards crowns like chess.com: 3 / 2 / 1', () => {
    expect(crownsForAssists(0)).toBe(3)
    expect(crownsForAssists(1)).toBe(2)
    expect(crownsForAssists(3)).toBe(2)
    expect(crownsForAssists(4)).toBe(1)
  })
  it('every mood has a line for every event', () => {
    for (const b of BOTS) for (const e of ['check', 'capture', 'lost-piece'] as const) expect(reactionFor(b, e, () => 0).length).toBeGreaterThan(3)
  })
})

import { ladderProgress } from './crowns'
import { adaptiveBot } from './roster'

describe('bot ladder and adaptive coach', () => {
  it('points at the weakest bot you have not beaten', () => {
    const bots = [{ id: 'a', elo: 300 }, { id: 'b', elo: 500 }, { id: 'c', elo: 900 }]
    expect(ladderProgress(bots, {})).toMatchObject({ beaten: 0, total: 3, next: { id: 'a' }, hardest: null })
    expect(ladderProgress(bots, { a: 3, c: 1 })).toMatchObject({ beaten: 2, next: { id: 'b' }, hardest: { id: 'c' } })
    expect(ladderProgress(bots, { a: 1, b: 2, c: 3 }).next).toBeNull()
  })
  it('the coach follows the Elo it is given', () => {
    expect(adaptiveBot(1000).elo).toBe(1000)
    expect(adaptiveBot(100).elo).toBe(250)
  })
})
