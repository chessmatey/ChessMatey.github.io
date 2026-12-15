import type { Bot, BotMood } from './roster'

/** Short reactions during the game. The bot picks one by its mood; nothing here depends on the engine. */
const CHECK: Record<BotMood, string[]> = {
  cheerful: ['Check! Hope you do not mind.', 'Ooh, check!'],
  serious: ['Check.', 'Your king is under attack.'],
  sly: ['Check. Did you see that coming?', 'Check, and I am not done yet.'],
  sleepy: ['Oh. Check, I think.', 'Check. Wake me if you need me.'],
  proud: ['Check! That is how it is done.', 'Check.'],
  nervous: ['Is that check? That is check!', 'Uh, check?'],
  calm: ['Check.', 'A small check, nothing personal.'],
}
const CAPTURE: Record<BotMood, string[]> = {
  cheerful: ['Thanks for the piece!', 'Mine now!'],
  serious: ['Material gained.', 'Taken.'],
  sly: ['Thank you kindly.', 'You left that one out for me.'],
  sleepy: ['Oh, that was free?', 'Hm, a piece. Nice.'],
  proud: ['Another one for me.', 'Predictable.'],
  nervous: ['I took it! Was that okay?', 'Sorry, I had to take that.'],
  calm: ['I will take that.', 'A fair trade.'],
}
const LOST_PIECE: Record<BotMood, string[]> = {
  cheerful: ['Oh well, easy come, easy go!', 'Nice grab!'],
  serious: ['Noted.', 'A fair capture.'],
  sly: ['You think that was free?', 'Interesting choice.'],
  sleepy: ['Hm. I liked that one.', 'Ow.'],
  proud: ['A minor setback.', 'Do not get used to it.'],
  nervous: ['Oh no, my piece!', 'Wait, did you just take that?'],
  calm: ['That is fine.', 'I saw it coming.'],
}

export type BotEvent = 'check' | 'capture' | 'lost-piece'

export function reactionFor(bot: Bot, event: BotEvent, rng: () => number = Math.random): string {
  const pool = (event === 'check' ? CHECK : event === 'capture' ? CAPTURE : LOST_PIECE)[bot.mood]
  return pool[Math.floor(rng() * pool.length)]
}
