import { describe, expect, it } from 'vitest'
import { reviewUrl } from './review'

describe('reviewUrl', () => {
  it('opens the review app on its own', () => {
    expect(reviewUrl()).toBe('/review/')
    expect(reviewUrl('')).toBe('/review/')
  })
  it('passes a PGN through a query string that round-trips', () => {
    const pgn = '[Event "x"]\n\n1. e4 e5 2. Nf3 1/2-1/2'
    const url = new URL(reviewUrl(pgn), 'https://chessmatey.github.io')
    expect(url.pathname).toBe('/review/')
    expect(url.searchParams.get('pgn')).toBe(pgn)
  })
})
