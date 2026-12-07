import { describe, expect, it } from 'vitest'
import { chargeTime, completeMove, initialClock } from './clock.ts'
import { classifyTimeControl, formatClock, validateTimeControl } from './timeControl.ts'

describe('classifyTimeControl', () => {
  it('classifies the standard presets', () => {
    expect(classifyTimeControl({ baseSeconds: 60, incrementSeconds: 0 })).toBe('bullet')
    expect(classifyTimeControl({ baseSeconds: 60, incrementSeconds: 1 })).toBe('bullet')
    expect(classifyTimeControl({ baseSeconds: 180, incrementSeconds: 0 })).toBe('blitz')
    expect(classifyTimeControl({ baseSeconds: 300, incrementSeconds: 3 })).toBe('blitz')
    expect(classifyTimeControl({ baseSeconds: 600, incrementSeconds: 0 })).toBe('rapid')
    expect(classifyTimeControl({ baseSeconds: 900, incrementSeconds: 10 })).toBe('rapid')
    expect(classifyTimeControl({ baseSeconds: 1800, incrementSeconds: 0 })).toBe('classical')
  })
  it('counts increment toward the class', () => {
    expect(classifyTimeControl({ baseSeconds: 120, incrementSeconds: 2 })).toBe('blitz')
  })
})

describe('validateTimeControl', () => {
  it('accepts sane custom values', () => {
    expect(validateTimeControl({ baseSeconds: 45, incrementSeconds: 5 })).toBeNull()
  })
  it('rejects out-of-range and non-integer values', () => {
    expect(validateTimeControl({ baseSeconds: 1, incrementSeconds: 0 })).not.toBeNull()
    expect(validateTimeControl({ baseSeconds: 99999, incrementSeconds: 0 })).not.toBeNull()
    expect(validateTimeControl({ baseSeconds: 60, incrementSeconds: -1 })).not.toBeNull()
    expect(validateTimeControl({ baseSeconds: 60.5, incrementSeconds: 0 })).not.toBeNull()
  })
})

describe('formatClock', () => {
  it('formats minutes, hours and the last ten seconds', () => {
    expect(formatClock(300_000)).toBe('5:00')
    expect(formatClock(65_000)).toBe('1:05')
    expect(formatClock(3_725_000)).toBe('1:02:05')
    expect(formatClock(9_400)).toBe('9.4')
    expect(formatClock(-50)).toBe('0.0')
  })
})

describe('clock', () => {
  it('charges only the side on move and flags at zero', () => {
    const start = initialClock(60)
    const r = chargeTime(start, 'w', 61_000)
    expect(r.flagged).toBe(true)
    expect(r.clock.w).toBe(0)
    expect(r.clock.b).toBe(60_000)
  })
  it('adds increment after a completed move', () => {
    const r = completeMove(initialClock(60), 'w', 5_000, 2)
    expect(r.flagged).toBe(false)
    expect(r.clock.w).toBe(57_000)
  })
  it('gives no increment to a flagged mover', () => {
    const r = completeMove(initialClock(10), 'b', 10_000, 5)
    expect(r.flagged).toBe(true)
    expect(r.clock.b).toBe(0)
  })
})
