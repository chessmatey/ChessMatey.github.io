import type { Bot } from './roster'

/**
 * Some bots point out your mistakes. The judgement comes from the engine, never from chance:
 * `bestCp` is what the position was worth to the player before their move (with the best move), `afterCp` what it is worth to them now.
 * Both are centipawns from the player's point of view, so the loss is the difference.
 */
export type CalloutKind = 'mistake' | 'blunder' | 'howler'

export const CALLOUT_THRESHOLDS = { mistake: 150, blunder: 300, howler: 600 } as const

/** A position the player was already losing badly is not made by one more move: no call-out there. */
const ALREADY_LOST = -400

/** Cheap first check using only what the bot's own search already knows (how much its evaluation jumped after the player's move). */
export function maybeMistake(botCpBefore: number | null, botCpNow: number): boolean {
  if (botCpBefore === null) return true // nothing to compare with (the player moved first, maybe from a custom position): take the second look
  return botCpNow - botCpBefore >= 100
}

export function classifyUserMove(bestCp: number, afterCp: number): CalloutKind | null {
  if (bestCp <= ALREADY_LOST) return null
  const loss = bestCp - afterCp
  if (loss >= CALLOUT_THRESHOLDS.howler) return 'howler'
  if (loss >= CALLOUT_THRESHOLDS.blunder) return 'blunder'
  if (loss >= CALLOUT_THRESHOLDS.mistake) return 'mistake'
  return null
}

export function hasCallouts(bot: Pick<Bot, 'callouts'>): boolean {
  return !!bot.callouts && (['mistake', 'blunder', 'howler'] as const).every((k) => (bot.callouts?.[k]?.length ?? 0) > 0)
}

/**
 * One of the bot's lines for this kind of error, followed by the move the player should have made.
 * When the engine found no clearly best move (`manyWouldDo`), it says that nearly any other move would have been fine instead of naming one.
 */
export function calloutFor(bot: Pick<Bot, 'callouts'>, kind: CalloutKind, betterSan: string | null, rng: () => number = Math.random, manyWouldDo = false): string | null {
  const pool = bot.callouts?.[kind]
  if (!pool?.length) return null
  const line = pool[Math.floor(rng() * pool.length)]
  if (manyWouldDo) return `${line} ${ANYTHING[Math.floor(rng() * ANYTHING.length)]}`
  return betterSan ? `${line} ${BETTER[Math.floor(rng() * BETTER.length)].replace('{m}', betterSan)}` : line
}

const ANYTHING = ['Nearly any other move would have done.', 'Anything else. Literally anything else.', 'Almost every other move was better than that.']
const BETTER = ['{m} was right there.', 'You should have played {m}.', 'It was {m}. Even you could have found it.']

/** Cold advice to give up, for a bot that is clearly winning (the engine's own evaluation, from the bot's side, must be well ahead). */
export const ADVICE_AHEAD_CP = 500
export const ADVICE_EVERY_PLIES = 8

export function shouldAdvise(botCp: number | null, ply: number, lastAdvicePly: number, rng: () => number = Math.random): boolean {
  return botCp !== null && botCp >= ADVICE_AHEAD_CP && ply >= 6 && ply - lastAdvicePly >= ADVICE_EVERY_PLIES && rng() < 0.55
}

export function adviceFor(bot: Pick<Bot, 'advice'>, rng: () => number = Math.random): string | null {
  const pool = bot.advice
  return pool?.length ? pool[Math.floor(rng() * pool.length)] : null
}
