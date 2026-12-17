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

const QUEEN_WON: Record<BotMood, string[]> = {
  cheerful: ['Ooh, a queen! Is that a prize?', 'Your queen! Thank you so much!'],
  serious: ['Your queen is gone.', 'That should decide it.'],
  sly: ['You really left the queen out for me.', 'Queens are heavy. I will carry it.'],
  sleepy: ['Oh. Was that the queen? Nice.', 'A queen for lunch.'],
  proud: ['The queen falls. As expected.', 'Your best piece, mine.'],
  nervous: ['I took your queen?! Is that okay?!', 'Wow, your queen. Wow.'],
  calm: ['A fair price for the queen.', 'I will look after it.'],
}
const QUEEN_LOST: Record<BotMood, string[]> = {
  cheerful: ['Not my queen! Okay, okay.', 'Oh well, I have other pieces!'],
  serious: ['That hurts.', 'A serious loss.'],
  sly: ['Hm. Not quite what I planned.', 'Was that a trade? It did not feel like one.'],
  sleepy: ['Hm. I liked the queen.', 'Ow. That was my favourite.'],
  proud: ['A temporary setback.', 'Even without the queen, I am dangerous.'],
  nervous: ['My queen! Oh no, no, no.', 'That was my queen!'],
  calm: ['It happens.', 'The queen is gone, but the game is not.'],
}
const PROMOTION: Record<BotMood, string[]> = {
  cheerful: ['A new queen! Hooray!', 'Look, my pawn grew up!'],
  serious: ['Promotion.', 'The pawn becomes a queen.'],
  sly: ['Another queen, hmm?', 'That pawn was never just a pawn.'],
  sleepy: ['Oh, my pawn made it all the way.', 'Promoted. Nice.'],
  proud: ['A queen. As planned.', 'That pawn did its duty.'],
  nervous: ['It reached the end! What now?', 'I made a queen! Is that allowed?'],
  calm: ['A patient pawn, rewarded.', 'Promotion.'],
}

export type BotEvent = 'check' | 'capture' | 'lost-piece' | 'queen-won' | 'queen-lost' | 'promotion'

const MOOD_POOLS: Record<BotEvent, Record<BotMood, string[]>> = {
  check: CHECK, capture: CAPTURE, 'lost-piece': LOST_PIECE, 'queen-won': QUEEN_WON, 'queen-lost': QUEEN_LOST, promotion: PROMOTION,
}

/** The bot's own line for this event if it has one, otherwise one that fits its mood. */
export function reactionFor(bot: Pick<Bot, 'mood' | 'lines'>, event: BotEvent, rng: () => number = Math.random): string {
  const pool = bot.lines?.[event]?.length ? bot.lines[event]! : MOOD_POOLS[event][bot.mood]
  return pool[Math.floor(rng() * pool.length)]
}
