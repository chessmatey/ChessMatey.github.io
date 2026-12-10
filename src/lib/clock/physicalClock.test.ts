import { describe, expect, it } from 'vitest'
import { createClock, describeConfig, formatClock, isLow, pause, press, reset, resume, startClock, tick, type ClockConfig } from './physicalClock'

const cfg = (over: Partial<ClockConfig> = {}): ClockConfig => ({ baseMs: { w: 60_000, b: 60_000 }, mode: 'none', extraMs: 0, ...over })

describe('physical chess clock', () => {
  it('does not run until started', () => {
    const s = createClock(cfg())
    expect(tick(s, 5000).remaining.w).toBe(60_000)
    expect(press(s, 5000).status).toBe('idle')
  })

  it('counts down only the side to move', () => {
    let s = startClock(createClock(cfg()), 1000)
    s = tick(s, 4000)
    expect(s.remaining).toEqual({ w: 57_000, b: 60_000 })
    s = press(s, 4000)
    expect(s.active).toBe('b')
    s = tick(s, 6500)
    expect(s.remaining).toEqual({ w: 57_000, b: 57_500 })
    expect(s.moves).toEqual({ w: 1, b: 0 })
  })

  it('adds a Fischer increment after each move, including time spent', () => {
    let s = startClock(createClock(cfg({ mode: 'fischer', extraMs: 2000 })), 0)
    s = press(s, 3000) // white used 3 s, gets 2 s back
    expect(s.remaining.w).toBe(59_000)
    s = press(s, 4000) // black used 1 s, gets 2 s back
    expect(s.remaining.b).toBe(61_000)
  })

  it('simple delay burns before the clock drops, and resets every turn', () => {
    let s = startClock(createClock(cfg({ mode: 'delay', extraMs: 5000 })), 0)
    s = tick(s, 3000)
    expect(s.remaining.w).toBe(60_000) // still inside the delay
    s = tick(s, 8000)
    expect(s.remaining.w).toBe(57_000) // 5 s delay, then 3 s of real time
    s = press(s, 8000)
    expect(s.delayLeft).toBe(5000) // fresh delay for Black
    expect(s.remaining.w).toBe(57_000) // no increment in delay mode
  })

  it('flags the side that runs out and stops', () => {
    let s = startClock(createClock(cfg({ baseMs: { w: 5000, b: 5000 } })), 0)
    s = tick(s, 9000)
    expect(s.status).toBe('over')
    expect(s.loser).toBe('w')
    expect(s.remaining.w).toBe(0)
    expect(press(s, 10_000).status).toBe('over')
    expect(tick(s, 20_000).remaining.b).toBe(5000)
  })

  it('a press that arrives after the flag fell loses on time instead of passing the turn', () => {
    let s = startClock(createClock(cfg({ baseMs: { w: 2000, b: 2000 }, mode: 'fischer', extraMs: 5000 })), 0)
    s = press(s, 3000)
    expect(s.status).toBe('over')
    expect(s.loser).toBe('w')
    expect(s.moves.w).toBe(0)
  })

  it('pauses and resumes without losing or gaining time', () => {
    let s = startClock(createClock(cfg()), 0)
    s = pause(s, 10_000)
    expect(s.remaining.w).toBe(50_000)
    s = tick(s, 99_000)
    expect(s.remaining.w).toBe(50_000)
    s = resume(s, 100_000)
    s = tick(s, 101_000)
    expect(s.remaining.w).toBe(49_000)
  })

  it('supports different starting times for each side', () => {
    const s = createClock(cfg({ baseMs: { w: 300_000, b: 60_000 } }))
    expect(s.remaining).toEqual({ w: 300_000, b: 60_000 })
    expect(describeConfig(s.cfg)).toBe('White 5 min · Black 1 min')
  })

  it('reset restores the starting state', () => {
    let s = startClock(createClock(cfg()), 0)
    s = press(tick(s, 4000), 4000)
    const r = reset(s)
    expect(r.status).toBe('idle')
    expect(r.remaining).toEqual({ w: 60_000, b: 60_000 })
    expect(r.moves).toEqual({ w: 0, b: 0 })
  })

  it('formats time, rounding up and showing tenths when low', () => {
    expect(formatClock(600_000)).toBe('10:00')
    expect(formatClock(59_001)).toBe('1:00')
    expect(formatClock(3_661_000)).toBe('1:01:01')
    expect(formatClock(19_950)).toBe('20.0')
    expect(formatClock(4_320)).toBe('4.4')
    expect(formatClock(1)).toBe('0.1')
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(-50)).toBe('0:00')
  })

  it('flags low time sensibly for short and long games', () => {
    expect(isLow(9_000, 60_000)).toBe(true)
    expect(isLow(30_000, 60_000)).toBe(false)
    expect(isLow(50_000, 3_600_000)).toBe(true)
    expect(isLow(120_000, 3_600_000)).toBe(false)
  })

  it('describes the time control', () => {
    expect(describeConfig(cfg({ baseMs: { w: 180_000, b: 180_000 }, mode: 'fischer', extraMs: 2000 }))).toBe('3 min + 2 s increment')
    expect(describeConfig(cfg({ mode: 'delay', extraMs: 3000 }))).toBe('1 min, 3 s delay')
  })
})
