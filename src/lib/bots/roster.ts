/**
 * The computer opponents. Each bot has a target Elo (see strength.ts for what that means), a name, a short
 * personality and an avatar. The characters, names and avatars are original to chessmatey: the structure
 * (Beginner / Intermediate / Advanced / Master groups, personalities, chat) follows the idea of chess.com's bots,
 * but none of its characters are copied.
 */
import { clampElo, MAX_BOT_ELO, MIN_BOT_ELO } from './strength'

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
}

export const SKIN = ['#f6d7bf', '#f1c9a5', '#e0ac82', '#c68863', '#a1664a', '#7a4a34', '#5a3425']
export const HAIR = ['#1f1a17', '#4a2f1f', '#8a5a2b', '#d9b45a', '#a8441f', '#b9b7b2', '#ecebe6', '#3a6ea5', '#8a3d7a']

export const CATEGORY_INFO: Record<BotCategory, { label: string; blurb: string }> = {
  beginner: { label: 'Beginner', blurb: 'New to chess? Start here. These bots make plenty of mistakes.' },
  intermediate: { label: 'Intermediate', blurb: 'Know the rules and the basic tactics? Time for a real game.' },
  advanced: { label: 'Advanced', blurb: 'Solid players who punish loose moves.' },
  master: { label: 'Master', blurb: 'Strong tournament-level opposition.' },
}

type Row = [elo: number, name: string, title: string, mood: BotMood, bio: string, av: Partial<AvatarSpec> & { bg: string }, hello: string, wins: string, loses: string, draws: string]

function category(elo: number): BotCategory {
  return elo < 900 ? 'beginner' : elo < 1450 ? 'intermediate' : elo < 2150 ? 'advanced' : 'master'
}

const A = (p: Partial<AvatarSpec> & { bg: string }): AvatarSpec => ({ skin: 1, hair: 1, style: 1, glasses: 0, beard: 0, extra: 0, shirt: '#81b64c', mouth: 1, ...p })

const ROWS: Row[] = [
  // ---- Beginner ----
  [250, 'Pebble', 'Learned the rules this morning', 'nervous', 'Still checking which way the bishop goes. Cheerfully loses pieces and never minds.', { bg: '#9ec9e8', skin: 1, hair: 2, style: 7, shirt: '#f2a65a', mouth: 4 },
    'Hi! Is the horse the one that jumps?', 'Wait, I won? Really?', 'Oh no… well done, you!', 'A draw? I think that is good?'],
  [300, 'Dottie', 'Collects stickers, plays pawns', 'cheerful', 'Loves pushing pawns forward just to see what happens.', { bg: '#f7d27a', skin: 0, hair: 4, style: 7, shirt: '#e86f6f', mouth: 1 },
    'Pawns first! Always pawns first.', 'Yay! More stickers for me!', 'You get a sticker for that one.', 'Nobody wins, everybody gets a sticker.'],
  [350, 'Bumble', 'Moves fast, thinks later', 'cheerful', 'Plays the first move that comes to mind. Sometimes that is even a good one.', { bg: '#b7e0a5', skin: 3, hair: 0, style: 1, extra: 5, shirt: '#4f9bd9', mouth: 1 },
    'Ready when you are! I already know my move.', 'Ha! That worked out.', 'Oops. Should have thought for a second.', 'Phew, that was close to a mess.'],
  [400, 'Wobbles', 'Shaky hands, shaky openings', 'nervous', 'Knocks over pieces and defends by accident.', { bg: '#d8c3f0', skin: 2, hair: 1, style: 4, glasses: 1, shirt: '#9b7bd1', mouth: 4 },
    'Sorry in advance for any dropped pieces.', 'Did I just… win?', 'I knew you would be good at this.', 'Maybe we both just got lucky.'],
  [450, 'Tinker', 'Likes to build little traps', 'sly', 'Sets tiny traps. They only work on people who are not looking.', { bg: '#f5b78e', skin: 4, hair: 0, style: 2, glasses: 2, shirt: '#3d5a80', mouth: 2 },
    'I made you a little surprise. Eventually.', 'The trap worked, mostly by accident!', 'My trap fell apart. Nicely played.', 'A draw. I will build a better trap next time.'],
  [500, 'Nibbles', 'Always snacking, rarely castling', 'sleepy', 'Takes any piece offered. Sometimes forgets about its own king.', { bg: '#f2d4a0', skin: 2, hair: 2, style: 3, extra: 4, shirt: '#e0a43a', mouth: 1 },
    'One second, I am just finishing my sandwich.', 'Nom nom. Checkmate.', 'You ate my king. Rude. Good game though.', 'Draw! Time for a snack.'],
  [550, 'Mop', 'Cleans up loose pieces', 'calm', 'Tidy, careful and a bit slow. Hates leaving pieces undefended.', { bg: '#a8d5d1', skin: 5, hair: 0, style: 6, shirt: '#2f8f83', mouth: 3 },
    'Let us keep the board tidy.', 'All wrapped up neatly.', 'You tidied me up. Well played.', 'Nice and even. A tidy draw.'],
  [600, 'Clover', 'Lucky and knows it', 'cheerful', 'Stumbles into good moves and is never surprised by it.', { bg: '#b5e3a6', skin: 0, hair: 3, style: 3, shirt: '#3c9a54', mouth: 1 },
    'Feeling lucky today!', 'Luck of the draw. Or the moves.', 'My luck ran out. Congratulations!', 'Half a lucky day.'],
  [650, 'Fidget', 'Cannot sit still', 'nervous', 'Changes plans every move. Hard to predict, mostly because there is no plan.', { bg: '#f6c1d0', skin: 3, hair: 8, style: 5, shirt: '#d1527a', mouth: 4 },
    'Okay okay okay, let us go, let us go!', 'I did it! Did you see that?', 'That was fast. You are good!', 'Draw. Rematch? Right now?'],
  [700, 'Rusty', 'Dusting off an old set', 'sleepy', 'Used to play with grandpa. Remembers a few openings and little else.', { bg: '#d9c6a5', skin: 1, hair: 5, style: 2, beard: 1, shirt: '#8a6f4a', mouth: 3 },
    'Haven\'t played in years. Be gentle.', 'The old tricks still work.', 'Grandpa would have been proud of you.', 'An old-fashioned draw.'],
  [800, 'Sprocket', 'Machine-minded and methodical', 'serious', 'Thinks in tidy little plans. Mixes up tactics under pressure.', { bg: '#9fb7d6', skin: 4, hair: 0, style: 1, glasses: 2, shirt: '#44546a', mouth: 3 },
    'Initiating game. Please make your move.', 'Plan complete. Result: win.', 'Error found. You win.', 'Result: draw. Recalculating.'],
  [850, 'Gumdrop', 'Sweet with a sneaky streak', 'sly', 'Looks harmless, then grabs a free pawn the moment you blink.', { bg: '#f4b8c9', skin: 2, hair: 1, style: 4, shirt: '#7b5ea7', mouth: 2 },
    'Want a candy? Do not take my pawns though.', 'Gotcha! Sweet.', 'You were too sharp for me.', 'Draw. I still want your pawn.'],
  // ---- Intermediate ----
  [1000, 'Idris', 'Club player, weekend regular', 'calm', 'Solid basics. Develops, castles, and waits for you to slip.', { bg: '#a9c7e8', skin: 5, hair: 0, style: 1, beard: 1, shirt: '#355c9a', mouth: 1 },
    'Good luck. Let us see a proper game.', 'Good fight. I got there in the end.', 'Fair play. Nicely done.', 'A fair result.'],
  [1050, 'Calla', 'Loves a bishop pair', 'cheerful', 'Keeps both bishops and a big smile.', { bg: '#f7d7a8', skin: 1, hair: 4, style: 3, shirt: '#c4562f', mouth: 1 },
    'Bishops at the ready!', 'The bishops did it again.', 'You earned that one.', 'We shared the points.'],
  [1100, 'Bram', 'Plays the same opening every time', 'proud', 'Knows one opening very well. Hopes you do not.', { bg: '#c9b7e0', skin: 2, hair: 1, style: 2, glasses: 1, shirt: '#5a4a8a', mouth: 3 },
    'You know my opening. I know my opening.', 'As prepared.', 'Hm. That was not in my notes.', 'A draw by my preparation.'],
  [1150, 'Odette', 'Quiet, patient, tricky endgames', 'calm', 'Trades pieces down and grinds out endgames.', { bg: '#bfe0d2', skin: 0, hair: 5, style: 5, glasses: 1, shirt: '#2b7a66', mouth: 3 },
    'Take your time. I will.', 'Endgames are my favourite.', 'You were the better player today.', 'Equal in the end.'],
  [1200, 'Soren', 'Attacks first, asks later', 'proud', 'Throws pieces at your king. Works about half the time.', { bg: '#f1b0a2', skin: 0, hair: 3, style: 6, shirt: '#b3342a', mouth: 2 },
    'Brace yourself. I am coming for your king.', 'Attack wins games!', 'My attack ran out of steam.', 'A wild draw.'],
  [1250, 'Tamsin', 'Counts material, rarely hangs pieces', 'serious', 'Careful with captures and checks every threat.', { bg: '#b5d3f2', skin: 3, hair: 0, style: 2, glasses: 2, shirt: '#2f5f98', mouth: 3 },
    'Let us play carefully.', 'The material count told the story.', 'You out-calculated me.', 'The balance held.'],
  [1300, 'Ravi', 'Rapid-fire tactician', 'sly', 'Loves forks and skewers. Will happily trade a pawn for a tactic.', { bg: '#f5cf8e', skin: 4, hair: 0, style: 4, shirt: '#d1822b', mouth: 2 },
    'Watch your knights.', 'A fork wins again.', 'You spotted it. Impressive.', 'Honours even.'],
  [1350, 'Linnea', 'Positional, loves open files', 'calm', 'Puts rooks on open files and squeezes slowly.', { bg: '#c7e6a0', skin: 0, hair: 3, style: 3, shirt: '#5a8f2f', mouth: 1 },
    'The rooks will come in time.', 'A slow squeeze, as planned.', 'You broke the squeeze. Well played.', 'Balanced to the end.'],
  [1400, 'Cormac', 'Coffee, clocks and counter-attack', 'proud', 'Defends patiently and hits back hard.', { bg: '#d6b99a', skin: 1, hair: 4, style: 2, beard: 2, shirt: '#6b4a2e', mouth: 2 },
    'Let us find out who blinks first.', 'Counter-attack sealed it.', 'You hit harder than I expected.', 'A fair fight.'],
  // ---- Advanced ----
  [1500, 'Ines', 'Fianchetto fan', 'calm', 'Long diagonals and flexible pawn structures.', { bg: '#b8d4ee', skin: 3, hair: 0, style: 3, glasses: 1, shirt: '#33689e', mouth: 1 },
    'Welcome. Mind the long diagonal.', 'The long diagonal decided it.', 'Excellent game.', 'A hard-fought draw.'],
  [1550, 'Teodor', 'Gambit enthusiast', 'sly', 'Will gladly give up a pawn for the initiative.', { bg: '#e0c0a8', skin: 1, hair: 4, style: 2, beard: 2, extra: 2, shirt: '#7a3b2e', mouth: 2 },
    'I offer you a pawn. Do take it.', 'The gambit paid off.', 'The gambit failed. You defended well.', 'Not even the gambit tipped it.'],
  [1600, 'Priya', 'Clean technique, no fuss', 'serious', 'Converts small advantages without drama.', { bg: '#c2e0d0', skin: 4, hair: 0, style: 5, shirt: '#2e7d62', mouth: 3 },
    'Let us see how technical you are.', 'Technique wins.', 'Your technique was better today.', 'Neither side found more.'],
  [1650, 'Alaric', 'Old-school attacker', 'proud', 'Open games, sacrifices, and long attacks.', { bg: '#d9c3b0', skin: 0, hair: 5, style: 2, beard: 1, extra: 3, shirt: '#58422e', mouth: 2 },
    'Open lines and open hearts. En garde.', 'The attack landed.', 'You survived my attack. Respect.', 'A fine battle, undecided.'],
  [1700, 'Noor', 'Prepares everything', 'serious', 'Knows many openings deeper than you would guess.', { bg: '#bcd7ee', skin: 3, hair: 0, style: 3, glasses: 2, shirt: '#294f7a', mouth: 3 },
    'I have prepared for this.', 'Preparation pays.', 'You left my preparation. Well done.', 'We both knew our lines.'],
  [1750, 'Gideon', 'Dry humour, dry endgames', 'sleepy', 'Trades everything off and wins the ending.', { bg: '#cfd2d6', skin: 2, hair: 5, style: 1, glasses: 1, beard: 1, shirt: '#59606b', mouth: 3 },
    'I would like the queens off, please.', 'As the endgame always tells us.', 'Fine. You win. I am going for tea.', 'Draw. Predictable. Delightful.'],
  [1800, 'Mirela', 'Dynamic and fearless', 'proud', 'Imbalances, initiative, and risk. Loves unclear positions.', { bg: '#f4b6a6', skin: 1, hair: 4, style: 3, shirt: '#c0392b', mouth: 2 },
    'Let us make this complicated.', 'Chaos favours the prepared.', 'You navigated the chaos better.', 'Wild, balanced, drawn.'],
  [1850, 'Haruto', 'Calm calculator', 'calm', 'Looks many moves ahead and rarely panics.', { bg: '#c6d8ee', skin: 1, hair: 0, style: 2, shirt: '#2b4c7e', mouth: 3 },
    'A quiet game, I hope.', 'The calculation held.', 'A miscalculation on my part. Well played.', 'Everything cancelled out.'],
  [1900, 'Beatrix', 'Pressure player', 'serious', 'Keeps asking questions with every move.', { bg: '#e0b8d4', skin: 0, hair: 8, style: 5, glasses: 1, shirt: '#7a2e6a', mouth: 3 },
    'Every move should pose a question.', 'Pressure tells.', 'You answered every question.', 'The pressure was mutual.'],
  [2000, 'Kwame', 'Sharp, fast, clock-aware', 'proud', 'A strong club player who plays fast and punishes hesitation.', { bg: '#f0d29a', skin: 6, hair: 0, style: 4, extra: 1, shirt: '#2b8a6a', mouth: 1 },
    'Keep up the pace.', 'Time and tactics. Thanks for the game.', 'You were faster and sharper.', 'A tense draw.'],
  [2050, 'Sunniva', 'Universal style', 'calm', 'No weaknesses, no favourite plan. Plays what the position asks.', { bg: '#b9dce8', skin: 0, hair: 3, style: 3, shirt: '#2d8aa8', mouth: 1 },
    'Let us see what the position wants.', 'The position spoke clearly.', 'You listened to it better.', 'A balanced position stays balanced.'],
  [2100, 'Lucian', 'Relentless and exact', 'serious', 'Rarely makes a loose move. Waits for yours.', { bg: '#cfc6e8', skin: 2, hair: 0, style: 2, glasses: 2, beard: 2, shirt: '#3b2f73', mouth: 3 },
    'I will not make it easy.', 'Precision.', 'You found everything. Congratulations.', 'Exact play on both sides.'],
  // ---- Master ----
  [2200, 'Evander', 'Tournament veteran', 'proud', 'Has seen your opening a thousand times.', { bg: '#d9c2a0', skin: 1, hair: 5, style: 2, beard: 1, glasses: 1, shirt: '#4a3a24', mouth: 3 },
    'Shall we begin?', 'Experience counts.', 'A strong game. Thank you.', 'A sound draw.'],
  [2250, 'Saskia', 'Positional squeeze', 'calm', 'Takes space slowly and suffocates counterplay.', { bg: '#bfe0e6', skin: 0, hair: 6, style: 5, shirt: '#2a7a8c', mouth: 3 },
    'I will take my time. You will not like it.', 'The squeeze held.', 'You found the break. Well played.', 'No breakthrough for either of us.'],
  [2300, 'Anselm', 'Endgame professor', 'serious', 'Turns tiny edges into wins. Fantastic technique.', { bg: '#cdd6e0', skin: 2, hair: 6, style: 1, glasses: 1, beard: 2, shirt: '#33415c', mouth: 3 },
    'Material is a means. The endgame is the aim.', 'Textbook.', 'I will have to study that game.', 'The textbook says draw.'],
  [2350, 'Rhea', 'Tactical monster', 'sly', 'Sees a combination before you have finished your move.', { bg: '#f2b8b8', skin: 5, hair: 0, style: 6, shirt: '#a3242a', mouth: 2 },
    'Careful. Everything is hanging.', 'The combination was there all along.', 'Wow. You saw it first.', 'Neither of us blinked.'],
  [2400, 'Kasimir', 'Hypermodern thinker', 'proud', 'Lets you take the centre, then breaks it apart.', { bg: '#c4cfe8', skin: 1, hair: 5, style: 2, glasses: 2, extra: 2, shirt: '#2b3a6e', mouth: 2 },
    'Take the centre. I insist.', 'Your centre was a target.', 'Your centre was stronger than my plan.', 'A principled draw.'],
  [2450, 'Isolde', 'Master of the initiative', 'serious', 'Combines deep preparation with cold calculation.', { bg: '#d4c6ea', skin: 0, hair: 0, style: 3, glasses: 1, shirt: '#4b2d7a', mouth: 3 },
    'Good luck. You will need it.', 'The initiative never left me.', 'Outstanding play.', 'Even after all that.'],
]

export const BOTS: Bot[] = ROWS.map(([elo, name, title, mood, bio, av, hello, wins, loses, draws]) => ({
  id: name.toLowerCase(),
  name,
  elo,
  category: category(elo),
  title,
  mood,
  bio,
  avatar: A(av),
  hello,
  wins,
  loses,
  draws,
}))

export function botById(id: string): Bot | undefined {
  return BOTS.find((b) => b.id === id)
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
  }
}
