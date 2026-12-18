import { describe, expect, it } from 'vitest'
import { BOPPY, BOTS } from './roster'
import { adviceFor, calloutFor, classifyUserMove, hasCallouts, maybeMistake, shouldAdvise } from './callout'

describe('classifyUserMove', () => {
  it('measures the loss against the best move, from the player’s point of view', () => {
    expect(classifyUserMove(30, 20)).toBeNull() // a normal move
    expect(classifyUserMove(30, -100)).toBeNull() // 130 lost: still not a mistake
    expect(classifyUserMove(30, -125)).toBe('mistake') // 155
    expect(classifyUserMove(200, -150)).toBe('blunder') // 350
    expect(classifyUserMove(900, 0)).toBe('howler') // 900
    expect(classifyUserMove(0, 0)).toBeNull()
  })
  it('does not scold a move in a position that was already lost', () => {
    expect(classifyUserMove(-450, -1500)).toBeNull()
    expect(classifyUserMove(-300, -900)).toBe('howler')
  })
  it('only asks for a second opinion when the bot’s own evaluation jumped', () => {
    expect(maybeMistake(20, 60)).toBe(false)
    expect(maybeMistake(20, 140)).toBe(true)
    expect(maybeMistake(null, 30)).toBe(true) // no earlier search to compare with: take the second look
  })
})

describe('calloutFor', () => {
  it('only Boppy Fisher points out mistakes, with lines for every severity', () => {
    expect(hasCallouts(BOPPY)).toBe(true)
    for (const b of BOTS) expect(hasCallouts(b), b.name).toBe(false)
    for (const k of ['mistake', 'blunder', 'howler'] as const) expect(BOPPY.callouts?.[k].length, k).toBeGreaterThanOrEqual(4)
  })
  it('adds the better move when it is known', () => {
    const withMove = calloutFor(BOPPY, 'blunder', 'Qd5', () => 0)!
    expect(withMove.startsWith(BOPPY.callouts!.blunder[0])).toBe(true)
    expect(withMove).toContain('Qd5')
    const without = calloutFor(BOPPY, 'blunder', null, () => 0)!
    expect(without).toBe(BOPPY.callouts!.blunder[0])
    const any = calloutFor(BOPPY, 'blunder', 'Qd5', () => 0, true)!
    expect(any).not.toContain('Qd5') // many moves would have done: no single "best move" is named
    expect(any).toContain('Nearly any other move')
    expect(calloutFor(BOTS[0], 'mistake', 'e4')).toBeNull()
  })
  it('is rude about the move, not about who the person is', () => {
    const all = [...Object.values(BOPPY.callouts!).flat(), ...BOPPY.advice!, ...BOPPY.cold!].join(' ').toLowerCase()
    for (const bad of ['kill', 'die', 'suicide', 'retard', 'gay', 'nigg', 'fag', 'cunt', 'whore', 'jew', 'muslim', 'black', 'woman']) expect(all, bad).not.toContain(bad)
  })
})

describe('cold lines', () => {
  it('Boppy has plenty of quiet-move lines, all different, and no other bot has any', () => {
    expect(BOPPY.cold!.length).toBeGreaterThanOrEqual(12)
    expect(new Set(BOPPY.cold).size).toBe(BOPPY.cold!.length)
    for (const b of BOTS) expect(b.cold, b.name).toBeUndefined()
  })
})

describe('advice to resign', () => {
  it('is only given when the bot is clearly winning, not too early and not too often', () => {
    expect(shouldAdvise(700, 20, -20, () => 0)).toBe(true)
    expect(shouldAdvise(300, 20, -20, () => 0)).toBe(false) // only a little ahead
    expect(shouldAdvise(-700, 20, -20, () => 0)).toBe(false) // losing
    expect(shouldAdvise(null, 20, -20, () => 0)).toBe(false)
    expect(shouldAdvise(900, 4, -20, () => 0)).toBe(false) // too early
    expect(shouldAdvise(900, 20, 16, () => 0)).toBe(false) // said it 4 half-moves ago
    expect(shouldAdvise(900, 24, 16, () => 0)).toBe(true)
    expect(shouldAdvise(900, 24, 16, () => 0.99)).toBe(false) // not every time
  })
  it('only Boppy Fisher has any, and one of his lines is the aura warning', () => {
    expect(BOPPY.advice!.length).toBeGreaterThanOrEqual(6)
    expect(BOPPY.advice![0]).toBe('I advise you to resign before you lose your aura.')
    expect(adviceFor(BOPPY, () => 0)).toBe(BOPPY.advice![0])
    for (const b of BOTS) expect(adviceFor(b), b.name).toBeNull()
  })
})
