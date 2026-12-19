// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BOTS } from './bots/roster'
import { botOfTheDay, dailyStreak, dayKey, dayNumber, previousDay, readDaily, recordDailyWin } from './daily'

describe('bot of the day', () => {
  it('is the same for the same date and every bot comes up once per cycle', () => {
    const day = '2026-12-19'
    expect(botOfTheDay(BOTS, day).id).toBe(botOfTheDay([...BOTS].reverse(), day).id)
    const seen = new Set<string>()
    let d = day
    for (let i = 0; i < BOTS.length; i++) {
      seen.add(botOfTheDay(BOTS, d).id)
      d = new Date(Date.UTC(2026, 11, 19 + i + 1)).toISOString().slice(0, 10)
    }
    expect(seen.size).toBe(BOTS.length)
  })
  it('does not repeat on consecutive days', () => {
    let d = '2026-01-01'
    let last = ''
    for (let i = 0; i < 100; i++) {
      const b = botOfTheDay(BOTS, d).id
      expect(b).not.toBe(last)
      last = b
      d = new Date(Date.UTC(2026, 0, 1 + i + 1)).toISOString().slice(0, 10)
    }
  })
})

describe('dates', () => {
  it('formats and steps days across month and year ends', () => {
    expect(dayKey(new Date(2026, 11, 9))).toBe('2026-12-09')
    expect(previousDay('2027-01-01')).toBe('2026-12-31')
    expect(previousDay('2026-03-01')).toBe('2026-02-28')
    expect(dayNumber('2026-12-19') - dayNumber('2026-12-18')).toBe(1)
  })
})

describe('daily streak', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })
  })
  it('counts consecutive days and stays alive until the day ends', () => {
    expect(dailyStreak(readDaily(), '2026-12-19')).toBe(0)
    recordDailyWin('2026-12-17', 'a')
    recordDailyWin('2026-12-18', 'b')
    expect(dailyStreak(readDaily(), '2026-12-18')).toBe(2)
    expect(dailyStreak(readDaily(), '2026-12-19')).toBe(2) // today not done yet, still alive
    recordDailyWin('2026-12-19', 'c')
    expect(dailyStreak(readDaily(), '2026-12-19')).toBe(3)
    expect(dailyStreak(readDaily(), '2026-12-21')).toBe(0) // a missed day breaks it
  })
  it('ignores junk in storage', () => {
    localStorage.setItem('chessmatey.daily.v1', '{"wins":{"nope":"x","2026-12-19":5}}')
    expect(readDaily().wins).toEqual({})
  })
})
