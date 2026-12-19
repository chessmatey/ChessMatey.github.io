// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { BOTS, BOPPY } from './bots/roster'
import { buildShareSvg, headlineFor, type ShareCardInput } from './shareCard'

const base: ShareCardInput = {
  fen: '4k3/p7/8/2b5/8/8/8/3QK3 w - - 0 1',
  orientation: 'w',
  result: 'win',
  botName: BOPPY.name,
  botElo: BOPPY.elo,
  botAvatar: BOPPY.avatar,
  plies: 33,
  detail: 'Checkmate',
  crowns: 3,
  boardTheme: 'walnut',
  pieceStyle: 'classic',
}

describe('share card', () => {
  it('says what really happened', () => {
    expect(headlineFor('win', 'Boppy Fisher')).toBe('I beat Boppy Fisher')
    expect(headlineFor('loss', 'Boppy Fisher')).toBe('Boppy Fisher beat me')
    expect(headlineFor('draw', 'Boppy Fisher')).toBe('I drew with Boppy Fisher')
  })
  it('draws 64 squares and one drawing per piece on the final position', () => {
    const svg = buildShareSvg(base)
    expect(svg.match(/<rect x="\d+" y="\d+" width="90" height="90"/g)).toHaveLength(64)
    // 5 pieces on the board (two kings, queen, bishop, pawn), plus the nested bot avatar
    expect(svg.match(/viewBox="0 0 100 100"/g)!.length).toBe(5 + 1)
    expect(svg).toContain('I beat Boppy Fisher')
    expect(svg).toContain('3 crowns')
    expect(svg).toContain("bot scale")
    expect(svg.startsWith('<svg xmlns=')).toBe(true)
    // no nested <svg> may carry two width attributes (that would be invalid XML and the picture would not draw)
    for (const tag of svg.match(/<svg [^>]*>/g) ?? []) expect((tag.match(/ width=/g) ?? []).length, tag).toBeLessThanOrEqual(1)
  })
  it('keeps names safe in the markup and never calls a loss a win', () => {
    const svg = buildShareSvg({ ...base, result: 'loss', botName: '<b>"&', crowns: 0 })
    expect(svg).not.toContain('<b>')
    expect(svg).toContain('&lt;b&gt;&quot;&amp; beat me')
    expect(svg).not.toContain('I beat')
    expect(svg).not.toContain('crown')
  })
  it('works for every bot, both sides and every board and piece style', () => {
    for (const b of BOTS) expect(buildShareSvg({ ...base, botName: b.name, botAvatar: b.avatar }).length).toBeGreaterThan(2000)
    expect(buildShareSvg({ ...base, orientation: 'b', pieceStyle: 'gilt', boardTheme: 'midnight' })).toContain('#2c3558')
    expect(buildShareSvg({ ...base, pieceStyle: 'outline' })).toContain('<svg')
  })
})
