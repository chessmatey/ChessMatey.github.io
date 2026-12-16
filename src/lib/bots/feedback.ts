/** Move feedback shown during bot games (an assistance option, so it counts toward crowns). Wording and thresholds are this project's own. */
import { judgeMove, type Judgement, type Score } from '../engine/uci'

export type FeedbackLabel = 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'

export interface Feedback {
  label: FeedbackLabel
  text: string
  /** Tailwind colour classes for the chip */
  tone: string
  /** win-percentage points given away */
  loss: number
}

const TEXT: Record<FeedbackLabel, { text: string; tone: string }> = {
  best: { text: 'Best move', tone: 'bg-grass-500/20 text-grass-700 dark:text-grass-300' },
  excellent: { text: 'Excellent', tone: 'bg-grass-500/15 text-grass-700 dark:text-grass-300' },
  good: { text: 'Good', tone: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' },
  inaccuracy: { text: 'Inaccuracy', tone: 'bg-gold-400/25 text-gold-700 dark:text-gold-300' },
  mistake: { text: 'Mistake', tone: 'bg-orange-500/20 text-orange-700 dark:text-orange-300' },
  blunder: { text: 'Blunder', tone: 'bg-red-500/20 text-red-600 dark:text-red-300' },
}

const FROM: Record<Judgement, FeedbackLabel> = { best: 'excellent', good: 'good', inaccuracy: 'inaccuracy', mistake: 'mistake', blunder: 'blunder' }

/**
 * `before` is the engine's evaluation of the position the player moved from, `after` of the position they reached
 * (both White's point of view). `playedEngineMove` says the move equals the engine's first choice.
 */
export function feedbackFor(before: Score, after: Score, mover: 'w' | 'b', playedEngineMove: boolean): Feedback {
  const j = judgeMove(before, after, mover)
  const label: FeedbackLabel = playedEngineMove && j.loss < 5 ? 'best' : FROM[j.judgement]
  return { label, ...TEXT[label], loss: j.loss }
}
