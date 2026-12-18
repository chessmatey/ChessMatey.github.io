/**
 * The computer opponents. Each bot has a target Elo (see strength.ts for what that means), a name, a short
 * personality and an avatar. The characters, names and avatars are original to chessmatey: the structure
 * (Beginner / Intermediate / Advanced / Master groups, personalities, chat) follows the idea of chess.com's bots,
 * but none of its characters are copied.
 */
import { clampElo, MAX_BOT_ELO, MIN_BOT_ELO } from './strength'
import type { StyleId } from './style'
import type { BotEvent } from './chat'
import type { CalloutKind } from './callout'

export type BotCategory = 'beginner' | 'intermediate' | 'advanced' | 'master'
export type BotMood = 'cheerful' | 'serious' | 'sly' | 'sleepy' | 'proud' | 'nervous' | 'calm'

export interface AvatarSpec {
  bg: string
  /** index into SKIN */
  skin: number
  /** index into HAIR */
  hair: number
  /** 0 bald, 1 crop, 2 side part, 3 long, 4 curly, 5 bun, 6 mohawk, 7 pigtails */
  style: number
  /** 0 none, 1 round glasses, 2 square glasses */
  glasses: number
  /** 0 none, 1 beard, 2 moustache */
  beard: number
  /** 0 none, 1 headphones, 2 beret, 3 top hat, 4 headband, 5 cap */
  extra: number
  shirt: string
  /** 0 neutral, 1 smile, 2 smirk, 3 serious, 4 surprised */
  mouth: number
  /** draw a robot instead of a person (the plain engine) */
  robot?: boolean
  /** wild hair, bulging bloodshot eyes and a manic grin (Boppy Fisher) */
  crazed?: boolean
}

export interface Bot {
  id: string
  name: string
  elo: number
  category: BotCategory
  /** one-line description under the name */
  title: string
  mood: BotMood
  bio: string
  avatar: AvatarSpec
  /** what the bot says before the game, when it wins, loses or draws */
  hello: string
  wins: string
  loses: string
  draws: string
  /** how the bot plays (see style.ts) */
  style: StyleId
  /** id of its opening repertoire (see openings.ts); beginners do not use theirs */
  book?: string
  /** a short habit to look out for */
  quirk: string
  /** the bot never gives up a lost game */
  stubborn?: boolean
  /** 'max' = Stockfish 19 with its full network (see engine/stockfish.ts); everything else uses the standard engine */
  engine?: 'standard' | 'max'
  /** its own reactions during a game; anything missing falls back to its mood's lines */
  lines?: Partial<Record<BotEvent, string[]>>
  /** what it says right after the player makes a mistake (the engine decides what counts as one, see callout.ts) */
  callouts?: Record<CalloutKind, string[]>
  /** what it says now and then when it is clearly winning (urging you to resign) */
  advice?: string[]
  /** quiet-move remarks: said now and then when nothing special happened */
  cold?: string[]
}

export const SKIN = ['#f6d7bf', '#f1c9a5', '#e0ac82', '#c68863', '#a1664a', '#7a4a34', '#5a3425']
export const HAIR = ['#1f1a17', '#4a2f1f', '#8a5a2b', '#d9b45a', '#a8441f', '#b9b7b2', '#ecebe6', '#3a6ea5', '#8a3d7a']

export const CATEGORY_INFO: Record<BotCategory, { label: string; blurb: string }> = {
  beginner: { label: 'Beginner', blurb: 'New to chess? Start here. These bots make plenty of mistakes.' },
  intermediate: { label: 'Intermediate', blurb: 'Know the rules and the basic tactics? Time for a real game.' },
  advanced: { label: 'Advanced', blurb: 'Solid players who punish loose moves.' },
  master: { label: 'Master', blurb: 'Strong tournament-level opposition.' },
}

function category(elo: number): BotCategory {
  return elo < 900 ? 'beginner' : elo < 1450 ? 'intermediate' : elo < 2150 ? 'advanced' : 'master'
}

const A = (p: Partial<AvatarSpec> & { bg: string }): AvatarSpec => ({ skin: 1, hair: 1, style: 1, glasses: 0, beard: 0, extra: 0, shirt: '#81b64c', mouth: 1, ...p })

type Spec = Omit<Bot, 'id' | 'category' | 'avatar'> & { avatar: Partial<AvatarSpec> & { bg: string } }

/**
 * Sixteen bots, four per group. Each has a playing style (see style.ts), a signature opening book (see openings.ts), a quirk,
 * and its own things to say. The names, faces and lines are original to chessmatey.
 */
const SPECS: Spec[] = [
  // ---- Beginner ----
  {
    elo: 250, name: 'Pebble', title: 'Learned the rules this morning', mood: 'nervous', style: 'wanderer', book: 'systems',
    bio: 'Still checking which way the bishop goes. Hops knights about, loses pieces cheerfully and never minds.',
    quirk: 'Asks if every move is allowed.',
    avatar: { bg: '#9ec9e8', skin: 1, hair: 2, style: 7, shirt: '#f2a65a', mouth: 4 },
    hello: 'Hi! Is the horse the one that jumps?', wins: 'Wait, I won? Really?', loses: 'Oh no… well done, you!', draws: 'A draw? I think that is good?',
    lines: {
      check: ['Is this check? I think this is check!', 'Oh! Your king! Sorry!'],
      capture: ['I took it! Was that allowed?', 'Oops, I ate your piece.'],
      'lost-piece': ['Aww, bye little piece.', 'Hey! That one was mine!'],
    },
  },
  {
    elo: 400, name: 'Dottie', title: 'Collects stickers, plays pawns', mood: 'cheerful', style: 'pusher', book: 'open',
    bio: 'Loves pushing pawns forward just to see what happens. Her army tends to arrive without its pieces.',
    quirk: 'Pawns first, always.',
    avatar: { bg: '#f7d27a', skin: 0, hair: 4, style: 7, shirt: '#e86f6f', mouth: 1 },
    hello: 'Pawns first! Always pawns first.', wins: 'Yay! More stickers for me!', loses: 'You get a sticker for that one.', draws: 'Nobody wins, everybody gets a sticker.',
    lines: {
      check: ['Boop! Check!', 'Pawn power says check!'],
      capture: ['Sticker time!', 'Got one!'],
      'lost-piece': ['You get a sticker for that!', 'Hey, not my pawn!'],
    },
  },
  {
    elo: 600, name: 'Nibbles', title: 'Always snacking, rarely castling', mood: 'sleepy', style: 'grabber', book: 'open',
    bio: 'Takes any piece that is offered, safe or not. Sometimes forgets about its own king.',
    quirk: 'Cannot resist a free piece.',
    avatar: { bg: '#f2d4a0', skin: 2, hair: 2, style: 3, extra: 4, shirt: '#e0a43a', mouth: 1 },
    hello: 'One second, I am just finishing my sandwich.', wins: 'Nom nom. Checkmate.', loses: 'You ate my king. Rude. Good game though.', draws: 'Draw! Time for a snack.',
    lines: {
      check: ['Mm, check. Pass the crackers.', 'Check... I think. *yawn*'],
      capture: ['Nom nom nom.', 'Free snack!'],
      'lost-piece': ['My snack!', 'Rude. I was eating that.'],
    },
  },
  {
    elo: 800, name: 'Tinker', title: 'Likes to build little traps', mood: 'sly', style: 'trapper', book: 'open',
    bio: 'Brings the queen out early and hopes you walk into something. It only works on people who are not looking.',
    quirk: 'Queen out on move two, every time.',
    avatar: { bg: '#f5b78e', skin: 4, hair: 0, style: 2, glasses: 2, extra: 5, shirt: '#3d5a80', mouth: 2 },
    hello: 'I made you a little surprise. Eventually.', wins: 'The trap worked, mostly by accident!', loses: 'My trap fell apart. Nicely played.', draws: 'A draw. I will build a better trap next time.',
    lines: {
      check: ['Ding! The trap goes off.', 'Check, as planned. Kind of.'],
      capture: ['Right into my trap.', 'Thanks for stepping on it.'],
      'lost-piece': ['That was bait. Honest.', 'Hm, the trap needs more work.'],
    },
  },
  // ---- Intermediate ----
  {
    elo: 1000, name: 'Idris', title: 'Club player, weekend regular', mood: 'calm', style: 'turtle', book: 'solid',
    bio: 'Solid basics. Develops, castles early, keeps every piece defended and waits for you to slip.',
    quirk: 'Castles at the first chance.',
    avatar: { bg: '#a9c7e8', skin: 5, hair: 0, style: 1, beard: 1, shirt: '#355c9a', mouth: 1 },
    hello: 'Good luck. Let us see a proper game.', wins: 'Good fight. I got there in the end.', loses: 'Fair play. Nicely done.', draws: 'A fair result.',
    lines: {
      check: ['Check. Nothing personal.', 'A gentle check.'],
      capture: ['Taken, safely.', 'I will take that, thank you.'],
      'lost-piece': ['Fine. Still solid.', 'You earned that.'],
    },
  },
  {
    elo: 1200, name: 'Calla', title: 'Loves a bishop pair', mood: 'cheerful', style: 'bishops', book: 'open',
    bio: 'Keeps both bishops and a big smile. Fianchettoes whenever it can.',
    quirk: 'Will not trade her bishops without a fight.',
    avatar: { bg: '#f7d7a8', skin: 1, hair: 4, style: 3, shirt: '#c4562f', mouth: 1 },
    hello: 'Bishops at the ready!', wins: 'The bishops did it again.', loses: 'You earned that one.', draws: 'We shared the points.',
    lines: {
      check: ['Bishop says check!', 'Check, along the diagonal!'],
      capture: ['The bishop strikes.', 'Mine, courtesy of the diagonal.'],
      'lost-piece': ['Not my bishop!', 'A fair swap, I suppose.'],
    },
  },
  {
    elo: 1300, name: 'Soren', title: 'Attacks first, asks later', mood: 'proud', style: 'attacker', book: 'fighter', stubborn: true,
    bio: 'Throws pieces at your king, checks whenever it can, and plays on to the very end even when it is lost.',
    quirk: 'Never resigns.',
    avatar: { bg: '#f1b0a2', skin: 0, hair: 3, style: 6, shirt: '#b3342a', mouth: 2 },
    hello: 'Brace yourself. I am coming for your king.', wins: 'Attack wins games!', loses: 'My attack ran out of steam.', draws: 'A wild draw.',
    lines: {
      check: ['Check! The attack begins.', 'Your king runs out of time.'],
      capture: ['Taken! Keep up.', 'Another piece for the attack.'],
      'lost-piece': ['A small price for an attack.', 'Keep your piece. I will take your king.'],
    },
  },
  {
    elo: 1400, name: 'Odette', title: 'Quiet, patient, tricky endgames', mood: 'calm', style: 'trader', book: 'caro',
    bio: 'Trades pieces down at every chance and grinds out the endgame.',
    quirk: 'Offers every trade she can.',
    avatar: { bg: '#bfe0d2', skin: 0, hair: 5, style: 5, glasses: 1, shirt: '#2b7a66', mouth: 3 },
    hello: 'Take your time. I will.', wins: 'Endgames are my favourite.', loses: 'You were the better player today.', draws: 'Equal in the end.',
    lines: {
      check: ['A quiet check.', 'Check, and let us simplify.'],
      capture: ['Let us trade down.', 'Fewer pieces, clearer thoughts.'],
      'lost-piece': ['Equal trades suit me fine.', 'Fine. Fewer pieces now.'],
    },
  },
  // ---- Advanced ----
  {
    elo: 1600, name: 'Teodor', title: 'Gambit enthusiast', mood: 'sly', style: 'gambiteer', book: 'gambiteer', stubborn: true,
    bio: 'Gladly gives up a pawn for the initiative: King\'s Gambit, Evans Gambit, anything that starts a fight.',
    quirk: 'Offers a pawn on move two or three.',
    avatar: { bg: '#e0c0a8', skin: 1, hair: 4, style: 2, beard: 2, extra: 2, shirt: '#7a3b2e', mouth: 2 },
    hello: 'I offer you a pawn. Do take it.', wins: 'The gambit paid off.', loses: 'The gambit failed. You defended well.', draws: 'Not even the gambit tipped it.',
    lines: {
      check: ['Check! The gambit blossoms.', 'Check, and my pawn was well spent.'],
      capture: ['I accept your reply.', 'Compensation, collected.'],
      'lost-piece': ['That was the gambit.', 'Keep it. I have the initiative.'],
    },
  },
  {
    elo: 1800, name: 'Mirela', title: 'Dynamic and fearless', mood: 'proud', style: 'dynamic', book: 'fighter',
    bio: 'Imbalances, initiative, and risk. Loves unclear positions and sharp Sicilians.',
    quirk: 'Avoids quiet positions on purpose.',
    avatar: { bg: '#f4b6a6', skin: 1, hair: 4, style: 3, shirt: '#c0392b', mouth: 2 },
    hello: 'Let us make this complicated.', wins: 'Chaos favours the prepared.', loses: 'You navigated the chaos better.', draws: 'Wild, balanced, drawn.',
    lines: {
      check: ['Check! Let us make it messy.', 'Sharp, is it not?'],
      capture: ['Tension released.', 'Taken, and the fight goes on.'],
      'lost-piece': ['Good. Now it is complicated.', 'Chaos suits me.'],
    },
  },
  {
    elo: 1950, name: 'Gideon', title: 'Dry humour, dry endgames', mood: 'sleepy', style: 'trader', book: 'systems',
    bio: 'Trades everything off, plays the London on repeat and wins the ending with a straight face.',
    quirk: 'Asks for the queens to come off.',
    avatar: { bg: '#cfd2d6', skin: 2, hair: 5, style: 1, glasses: 1, beard: 1, shirt: '#59606b', mouth: 3 },
    hello: 'I would like the queens off, please.', wins: 'As the endgame always tells us.', loses: 'Fine. You win. I am going for tea.', draws: 'Draw. Predictable. Delightful.',
    lines: {
      check: ['Check. Then tea.', 'A check, to be polite.'],
      capture: ['Queens next, please.', 'One step closer to the endgame.'],
      'lost-piece': ['As you wish. Fewer pieces.', 'Trade accepted. How dull. Lovely.'],
    },
  },
  {
    elo: 2100, name: 'Sunniva', title: 'Universal style', mood: 'calm', style: 'balanced', book: 'positional',
    bio: 'No weaknesses, no favourite plan. Plays what the position asks for and punishes anything loose.',
    quirk: 'Impossible to predict because she has no habits.',
    avatar: { bg: '#b9dce8', skin: 0, hair: 3, style: 3, shirt: '#2d8aa8', mouth: 1 },
    hello: 'Let us see what the position wants.', wins: 'The position spoke clearly.', loses: 'You listened to it better.', draws: 'A balanced position stays balanced.',
    lines: {
      check: ['Check. The position asked for it.', 'A principled check.'],
      capture: ['The position asked for that capture.', 'Taken.'],
      'lost-piece': ['Reasonable.', 'That changes the structure. Interesting.'],
    },
  },
  // ---- Master ----
  {
    elo: 2200, name: 'Evander', title: 'Tournament veteran', mood: 'proud', style: 'balanced', book: 'classical',
    bio: 'Has seen your opening a thousand times. Ruy Lopez and Queen\'s Gambit, played by the book for as long as the book lasts.',
    quirk: 'Plays the main line of everything.',
    avatar: { bg: '#d9c2a0', skin: 1, hair: 5, style: 2, beard: 1, glasses: 1, extra: 3, shirt: '#4a3a24', mouth: 3 },
    hello: 'Shall we begin?', wins: 'Experience counts.', loses: 'A strong game. Thank you.', draws: 'A sound draw.',
    lines: {
      check: ['Check. A classic.', 'Your king has seen this before.'],
      capture: ['Experience.', 'Taken, as the books say.'],
      'lost-piece': ['Hm. Noted.', 'You have been reading, I see.'],
    },
  },
  {
    elo: 2450, name: 'Rhea', title: 'Tactical monster', mood: 'sly', style: 'tactician', book: 'vienna', stubborn: true,
    bio: 'Sees a combination before you have finished your move. Vienna Gambit, Bird\'s Opening and the Grünfeld.',
    quirk: 'Would rather sacrifice than retreat.',
    avatar: { bg: '#f2b8b8', skin: 5, hair: 0, style: 6, shirt: '#a3242a', mouth: 2 },
    hello: 'Careful. Everything is hanging.', wins: 'The combination was there all along.', loses: 'Wow. You saw it first.', draws: 'Neither of us blinked.',
    lines: {
      check: ['Check, and that is only the start.', 'Everything is forcing.'],
      capture: ['A capture with a point.', 'Sacrifice accepted. Calculated.'],
      'lost-piece': ['That was a decoy.', 'You took it? Brave.'],
    },
  },
  {
    elo: 2700, name: 'Kasimir', title: 'Hypermodern thinker', mood: 'proud', style: 'hypermodern', book: 'hyper',
    bio: 'Lets you take the centre, then breaks it apart from the wings. Pirc, King\'s Indian and the Trompowsky.',
    quirk: 'Gives you the centre on purpose.',
    avatar: { bg: '#c4cfe8', skin: 1, hair: 5, style: 2, glasses: 2, extra: 2, shirt: '#2b3a6e', mouth: 2 },
    hello: 'Take the centre. I insist.', wins: 'Your centre was a target.', loses: 'Your centre was stronger than my plan.', draws: 'A principled draw.',
    lines: {
      check: ['Check from the wing.', 'A check from where you did not look.'],
      capture: ['Your centre starts to crumble.', 'Taken, from the flank.'],
      'lost-piece': ['Take what you like. The centre is yours.', 'Interesting. I wanted you to.'],
    },
  },
  {
    elo: 2950, name: 'Isolde', title: 'The final boss', mood: 'serious', style: 'balanced', book: 'positional',
    bio: 'Deep preparation with cold calculation, at close to the strongest setting this site offers a named bot. She will not hand you anything.',
    quirk: 'Never in a hurry, never wrong twice.',
    avatar: { bg: '#d4c6ea', skin: 0, hair: 0, style: 3, glasses: 1, shirt: '#4b2d7a', mouth: 3 },
    hello: 'Good luck. You will need it.', wins: 'The initiative never left me.', loses: 'Outstanding play.', draws: 'Even after all that.',
    lines: {
      check: ['Check.', 'Forced.'],
      capture: ['Taken.', 'Calculated.'],
      'lost-piece': ['Expected.', 'Within my calculation.'],
    },
  },
]

export const BOTS: Bot[] = SPECS.map((p) => ({ ...p, id: p.name.toLowerCase(), category: category(p.elo), avatar: A(p.avatar) }))

/**
 * Boppy Fisher: the strongest opponent the site can offer. Stockfish 19 at full strength with its biggest network, thinking for several
 * seconds a move, with no opening book (the engine needs none). His 3200 is the top of this site's scale (unrestricted), not a measured
 * rating, and he is not part of the 16-bot ladder or of the calibration.
 */
export const BOPPY: Bot = {
  id: 'boppy',
  name: 'Boppy Fisher',
  elo: MAX_BOT_ELO,
  category: 'master',
  title: 'Final boss: Stockfish 19, full strength',
  mood: 'calm',
  bio: 'The strongest opponent chessmatey can run: Stockfish 19 with its full neural network, thinking for several seconds a move. No opening book, no mercy, and no resigning. Nobody beats him by accident. He also calls out every mistake you make, rudely and with strong language: turn Bot chat off to shut him up.',
  avatar: A({ bg: '#6fb7b6', skin: 1, hair: 6, style: 2, beard: 1, extra: 5, shirt: '#1f4e79', mouth: 2, crazed: true }),
  hello: 'Sit down. This will not take long.',
  wins: 'That was never in doubt.',
  loses: 'Enjoy it. You will not get another.',
  draws: 'A draw. Do not mistake it for respect.',
  style: 'balanced',
  quirk: 'Needs a one-off download of about 99 MB the first time you play him.',
  stubborn: true,
  engine: 'max',
  lines: {
    check: ['Check. Run.', 'Your king has nowhere left to hide.'],
    capture: ['Taken. You will not get it back.', 'One less piece to protect you.'],
    'lost-piece': ['Keep it. It will not save you.', 'A gift. Enjoy it while it lasts.'],
    'queen-won': ['Your queen is gone. So is your hope.', 'Resign. It will be quicker.'],
    'queen-lost': ['A queen for your trouble. I have more.', 'That was the last good thing you will do today.'],
    promotion: ['Another queen. Count them.', 'It ends here.'],
  },
  advice: [
    'I advise you to resign before you lose your aura.',
    'Resign now. Your aura is already negative.',
    'Save what is left of your aura. Resign.',
    'Every move you make costs you aura. Stop while you still have some.',
    'This is no longer a game. It is a funeral for your aura.',
    'Resign. Some losses are better kept short.',
    'Even your aura has left the board.',
    'Walk away now and keep your dignity. You will not keep it past move forty.',
    'Resigning is not weakness. It is the last good decision left to you.',
    'Resign. I will remember you as someone who knew when to stop.',
  ],
  cold: [
    'Silence is the only thing you still control.',
    'I do not hate you. Hate would mean you matter.',
    'Every move you make only delays the result.',
    'Take your time. It changes nothing.',
    'I have already seen how this ends. You have not.',
    'You play like someone hoping. I play like someone who knows.',
    'Think all you want. The board is not listening.',
    'There is no tension here. Only inevitability.',
    'You are not behind. You were never in front.',
    'Strong players do not need to be loud. Weak ones always are.',
    'Regret is quiet. It starts around move twenty.',
    'Your aura is leaving one move at a time.',
    'I do not need to hurry. The result is already here.',
    'Even your hope looks tired.',
    'The silence you hear is a plan failing.',
    'Do not look at me. Look at the board. It is worse.',
  ],
  // Harsh on purpose (the card says so, and turning Bot chat off silences him). Aimed at the move, never at who the player is.
  callouts: {
    mistake: [
      'That is a mistake, you impudent little brat.',
      'Wrong. Do you even look at the board, you idiot?',
      'Is that the best you have? Pathetic.',
      'Are you out of your mind? That was a fucking mistake.',
      'You impudent little brat. Think before you touch a piece.',
    ],
    blunder: [
      'You fucking idiot. You just threw the game away.',
      'That is a blunder, you impudent little brat. A child could see it.',
      'Pathetic. Who taught you this game?',
      'Look at what you did, you stupid fucking brat.',
      'You had one job: do not lose material. And you could not even do that.',
    ],
    howler: [
      'Unbelievable. You fucking idiot, that move ends it.',
      'That is not chess. That is a disgrace.',
      'You impudent little brat. Go back to checkers.',
      'Delete this game. You did not play it, you vandalised it.',
      'Do you hear yourself play? That was the worst move I have seen all year.',
    ],
  },
}

export function botById(id: string): Bot | undefined {
  return id === BOPPY.id ? BOPPY : BOTS.find((b) => b.id === id)
}

export function botsIn(cat: BotCategory): Bot[] {
  return BOTS.filter((b) => b.category === cat).sort((a, b) => a.elo - b.elo)
}

/** The plain "Stockfish" opponent: any Elo from 250 to 3200 (3200 is full strength). */
export function engineBot(rawElo: number): Bot {
  const elo = clampElo(rawElo)
  return {
    id: 'stockfish',
    name: 'Stockfish',
    elo,
    category: elo < 900 ? 'beginner' : elo < 1450 ? 'intermediate' : elo < 2150 ? 'advanced' : 'master',
    title: elo >= MAX_BOT_ELO ? 'Full strength' : 'The engine, set to your Elo',
    mood: 'serious',
    bio: elo >= MAX_BOT_ELO
      ? 'Unrestricted Stockfish. It does not make mistakes you can count on.'
      : `Stockfish limited to about ${elo}. Pick any strength from ${MIN_BOT_ELO} to ${MAX_BOT_ELO - 50}, or the maximum.`,
    avatar: A({ bg: '#8fa3b8', skin: 2, hair: 0, style: 0, shirt: '#3d4b5c', mouth: 3, robot: true }),
    hello: 'Ready.',
    wins: 'Checkmate.',
    loses: 'Well played.',
    draws: 'Draw.',
    style: 'balanced',
    quirk: 'Does not talk. Does not resign.',
    stubborn: true,
  }
}

/** The adaptive coach: strength follows your results (see adaptive.ts). */
export function adaptiveBot(rawElo: number): Bot {
  const elo = clampElo(rawElo)
  return {
    id: 'adaptive',
    name: 'Coach',
    elo,
    category: elo < 900 ? 'beginner' : elo < 1450 ? 'intermediate' : elo < 2150 ? 'advanced' : 'master',
    title: 'Adapts to how you play',
    mood: 'calm',
    bio: 'Starts gentle. Win and the next game is harder, lose and it eases off, so you always get a game worth playing.',
    avatar: A({ bg: '#b9d8c2', skin: 3, hair: 5, style: 2, glasses: 1, beard: 2, shirt: '#2f6f5e', mouth: 1 }),
    hello: 'Let us find your level together.',
    wins: 'Good game. We will adjust.',
    loses: 'Nicely done. I will bring a little more next time.',
    draws: 'Even match. That is exactly the idea.',
    style: 'balanced',
    quirk: 'Gets harder when you win and gentler when you lose.',
    stubborn: true,
  }
}
