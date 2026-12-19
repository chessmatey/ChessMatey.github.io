// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { streakNotice } from './streak'

describe('streak notice', () => {
  const now = new Date('2026-12-19T18:30:00Z')
  it('warns when you were last active yesterday (UTC)', () => {
    const n = streakNotice(5, '2026-12-18', now)!
    expect(n.days).toBe(5)
    expect(n.hoursLeft).toBe(6)
    expect(n.endsAt.toISOString()).toBe('2026-12-20T00:00:00.000Z')
  })
  it('is quiet once today is counted, when there is no streak, or when it has already ended', () => {
    expect(streakNotice(5, '2026-12-19', now)).toBeNull()
    expect(streakNotice(0, '2026-12-18', now)).toBeNull()
    expect(streakNotice(5, '2026-12-16', now)).toBeNull()
    expect(streakNotice(5, null, now)).toBeNull()
    expect(streakNotice(5, 'junk', now)).toBeNull()
  })
  it('never says 0 hours', () => {
    expect(streakNotice(2, '2026-12-18', new Date('2026-12-19T23:59:59Z'))!.hoursLeft).toBe(1)
  })
})
