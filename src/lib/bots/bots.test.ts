import { describe, expect, it } from 'vitest'
import { BOPPY, BOTS, CATEGORY_INFO, botById, botsIn, engineBot } from './roster'
import { repertoireFor } from './openings'
import { crownsForAssists } from './crowns'
import { reactionFor } from './chat'
import { MAX_BOT_ELO, MIN_BOT_ELO, strengthFor } from './strength'
import { STYLES } from './style'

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
      expect(list.length).toBe(4)
      expect([...list].sort((a, b) => a.elo - b.elo)).toEqual(list)
    }
    expect(BOTS.length).toBe(16)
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

describe('Boppy Fisher', () => {
  it('is the strongest bot, runs on the maximum engine, has no book and stays out of the 16-bot ladder', () => {
    expect(botById('boppy')).toBe(BOPPY)
    expect(BOPPY.name).toBe('Boppy Fisher')
    expect(BOPPY.elo).toBe(MAX_BOT_ELO)
    expect(strengthFor(BOPPY.elo).mode).toBe('full')
    expect(BOPPY.engine).toBe('max')
    expect(BOPPY.avatar.crazed).toBe(true)
    expect(BOPPY.stubborn).toBe(true)
    expect(repertoireFor(BOPPY)).toBeNull()
    expect(BOTS.some((b) => b.id === 'boppy')).toBe(false)
    for (const b of BOTS) expect(b.elo).toBeLessThan(BOPPY.elo)
    for (const e of ['check', 'capture', 'lost-piece', 'queen-won', 'queen-lost', 'promotion'] as const) expect(reactionFor(BOPPY, e, () => 0).length).toBeGreaterThan(3)
  })
})

describe('crowns and chat', () => {
  it('awards crowns like chess.com: 3 / 2 / 1', () => {
    expect(crownsForAssists(0)).toBe(3)
    expect(crownsForAssists(1)).toBe(2)
    expect(crownsForAssists(3)).toBe(2)
    expect(crownsForAssists(4)).toBe(1)
  })
  it('every bot has a line for every event, and its own words for the common ones', () => {
    for (const b of BOTS) {
      for (const e of ['check', 'capture', 'lost-piece', 'queen-won', 'queen-lost', 'promotion'] as const) expect(reactionFor(b, e, () => 0).length, `${b.name} ${e}`).toBeGreaterThan(3)
      for (const e of ['check', 'capture', 'lost-piece'] as const) expect(b.lines?.[e]?.length, `${b.name} ${e}`).toBeGreaterThanOrEqual(2)
    }
  })
  it('gives every bot a style, a quirk and an opening book', () => {
    for (const b of BOTS) {
      expect(STYLES[b.style], b.name).toBeDefined()
      expect(b.quirk.length, b.name).toBeGreaterThan(5)
      expect(b.book, b.name).toBeTruthy()
    }
    expect(new Set(BOTS.map((b) => b.style)).size).toBeGreaterThanOrEqual(10)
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
