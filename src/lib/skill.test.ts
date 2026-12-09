import { describe, expect, it } from 'vitest'
import { DEFAULT_SKILL, SKILL_OPTIONS, isSkillLevel, skillOption, startingRating } from './skill'

describe('skill levels', () => {
  it('uses the agreed starting ratings', () => {
    expect(Object.fromEntries(SKILL_OPTIONS.map((o) => [o.id, o.rating]))).toEqual({
      new: 400, beginner: 800, casual: 1200, larper: 1200, tournament: 1500, advanced: 1800,
    })
  })
  it('chess larper starts exactly like casual', () => {
    expect(startingRating('larper')).toBe(startingRating('casual'))
  })
  it('tournament players start on 1500', () => {
    expect(startingRating('tournament')).toBe(1500)
  })
  it('falls back to casual for anything unknown', () => {
    for (const bad of [undefined, null, '', 'grandmaster', 3000, {}, 'TOURNAMENT']) {
      expect(isSkillLevel(bad)).toBe(false)
      expect(skillOption(bad).id).toBe(DEFAULT_SKILL)
      expect(startingRating(bad)).toBe(1200)
    }
  })
  it('has unique ids and labels, with ratings in ascending order', () => {
    expect(new Set(SKILL_OPTIONS.map((o) => o.id)).size).toBe(SKILL_OPTIONS.length)
    expect(new Set(SKILL_OPTIONS.map((o) => o.label)).size).toBe(SKILL_OPTIONS.length)
    const r = SKILL_OPTIONS.map((o) => o.rating)
    expect([...r].sort((a, b) => a - b)).toEqual(r)
  })
})
