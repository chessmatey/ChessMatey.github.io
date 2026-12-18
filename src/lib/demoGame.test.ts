import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { OPERA_GAME, demoFrames } from './demoGame'

describe('the Opera Game replay', () => {
  it('is 33 legal half-moves ending in checkmate', () => {
    const frames = demoFrames()
    expect(frames).toHaveLength(OPERA_GAME.sans.length + 1)
    expect(OPERA_GAME.sans).toHaveLength(33)
    expect(new Chess(frames[frames.length - 1].fen).isCheckmate()).toBe(true)
    expect(frames[0].label).toBeNull()
    expect(frames[10].label).toBe('5... dxe5')
    expect(frames[17].label).toBe('9. Bg5')
    expect(frames[33].label).toBe('17. Rd8#')
  })
  it('only comments on half-moves that exist, and the comments sit on the moves they describe', () => {
    const frames = demoFrames()
    for (const ply of Object.keys(OPERA_GAME.notes).map(Number)) expect(ply).toBeLessThan(frames.length)
    expect(frames[17].label).toBe('9. Bg5')
    expect(frames[19].label).toBe('10. Nxb5')
    expect(frames[31].label).toBe('16. Qb8+')
    expect(frames[31].note).toMatch(/queen sacrifice/i)
    expect(frames[33].note).toMatch(/checkmate/i)
  })
})
