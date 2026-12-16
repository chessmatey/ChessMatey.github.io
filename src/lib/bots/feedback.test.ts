import { describe, expect, it } from 'vitest'
import { feedbackFor } from './feedback'

describe('feedbackFor', () => {
  it('calls the engine move "best" and a near-equal alternative "excellent"', () => {
    expect(feedbackFor({ cp: 30 }, { cp: 28 }, 'w', true).label).toBe('best')
    expect(feedbackFor({ cp: 30 }, { cp: 25 }, 'w', false).label).toBe('excellent')
  })
  it('grades losses from the mover\'s side', () => {
    expect(feedbackFor({ cp: 0 }, { cp: -300 }, 'w', false).label).toBe('blunder')
    // Black moved and White\'s evaluation rose by 300: that is Black\'s blunder
    expect(feedbackFor({ cp: 0 }, { cp: 300 }, 'b', false).label).toBe('blunder')
    expect(feedbackFor({ cp: 0 }, { cp: 300 }, 'w', false).label).toBe('excellent')
  })
  it('does not call a move that throws away a win "best" just because the engine liked it first', () => {
    expect(feedbackFor({ cp: 200 }, { cp: -400 }, 'w', true).label).toBe('blunder')
  })
  it('treats being mated as a blunder and ignores differences inside a decided position', () => {
    expect(feedbackFor({ cp: 100 }, { mate: -2 }, 'w', false).label).toBe('blunder')
    expect(feedbackFor({ cp: 900 }, { cp: 800 }, 'w', false).label).toBe('excellent')
  })
})
