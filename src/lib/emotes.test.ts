// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EMOTES, emoteLabel } from './emotes'

describe('emotes', () => {
  it('match the list the database accepts', () => {
    const sql = readFileSync('supabase/migrations/0012_emotes_clubs.sql', 'utf8')
    const m = sql.match(/emote in \(([^)]*)\)/)
    expect(m).toBeTruthy()
    const allowed = [...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]).sort()
    expect(EMOTES.map((e) => e.id).sort()).toEqual(allowed)
  })
  it('have a label each and unknown ids give nothing', () => {
    for (const e of EMOTES) expect(emoteLabel(e.id).length).toBeGreaterThan(2)
    expect(emoteLabel('free text')).toBe('')
  })
})
