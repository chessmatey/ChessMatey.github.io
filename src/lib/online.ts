import { supabase } from './supabase'

export type Result = 'white' | 'black' | 'draw'
export interface GameRow {
  id: string
  white_id: string | null
  black_id: string | null
  status: 'waiting' | 'active' | 'finished' | 'aborted'
  result: Result | null
  end_reason: string | null
  time_kind: 'bullet' | 'blitz' | 'rapid' | 'classical'
  base_seconds: number
  increment_seconds: number
  rated: boolean
  is_public: boolean
  room_code: string | null
  fen: string
  ply: number
  white_ms: number
  black_ms: number
  last_move_at: string | null
  draw_offered_by: string | null
  white_rating_before: number | null
  black_rating_before: number | null
  white_rating_after: number | null
  black_rating_after: number | null
  created_by: string | null
  white_seen_at: string | null
  black_seen_at: string | null
  tournament_id?: string | null
}
export interface MoveRow {
  ply: number
  san: string
  uci: string
  fen_after: string
}

const MESSAGES: Record<string, string> = {
  reason_required: 'Write a reason (at least 3 characters) before confirming.',
  already_decided: 'Another moderator already decided this flag.',
  cannot_suspend_admin: 'Administrator accounts cannot be suspended here.',
  flag_not_found: 'That flag no longer exists.',
  bad_engine_result: 'The engine result was not valid.',
  not_signed_in: 'Please sign in first.',
  game_not_found: 'That game was not found, or it has already started.',
  cannot_join_own_game: "You can't join your own game.",
  not_invited: 'That game is a private challenge for someone else.',
  cannot_join: "You can't join this game.",
  too_many_open_games: 'You already have 3 open games. Cancel one first.',
  invalid_time_control: 'That time control is not allowed.',
  game_not_active: 'This game is already over.',
  stale_ply: 'The position changed. Refreshing.',
  not_your_turn: "It's not your turn.",
  illegal_move: "That move isn't legal.",
  already_offered: 'You already offered a draw.',
  no_draw_offer: 'There is no draw offer to answer.',
  not_flagged: "The opponent still has time on the clock.",
  opponent_still_here: 'Your opponent is still connected.',
  too_late_to_abort: 'Both players have moved, so the game can no longer be aborted.',
  too_many_challenges: 'You have sent too many challenges. Try again later.',
  cannot_challenge: "You can't challenge this player.",
  invalid_opponent: 'That player could not be found.',
  recipient_not_accepting_challenges: 'That player is not accepting challenges.',
  recipient_accepts_friends_only: 'That player only accepts challenges from friends.',
  recipient_not_accepting_messages: 'That player is not accepting messages.',
  account_suspended: 'Your account is suspended. You can still finish games in progress.',
  not_authorised: 'You do not have access to that.',
  mission_not_complete: 'Finish the mission first.',
  already_claimed: 'You already claimed that reward today.',
  unknown_mission: 'That mission does not exist.',
  too_many_bookmarks: 'You have reached the limit of 500 bookmarks.',
  too_many_saved_mistakes: 'You have 300 saved positions. Practise or delete some first.',
  tournament_not_found: 'That tournament was not found, or you cannot do that.',
  tournament_not_open: 'That tournament is not open for sign-up.',
  tournament_full: 'That tournament is full.',
  already_joined: 'You are already in this tournament.',
  creator_cannot_leave: 'The organiser cannot leave. Cancel the tournament instead.',
  need_two_players: 'A tournament needs at least two players to start.',
  too_many_tournaments: 'You already have two running tournaments.',
  invalid_name: 'Names must be 3 to 40 characters.',
  invalid_size: 'Choose 4, 8 or 16 players.',
  battle_not_found: 'That battle was not found, or the code was already used.',
  cannot_join_own_battle: "You can't join your own battle.",
  battle_not_active: 'This battle has not started yet.',
  run_already_started: 'You already played your run in this battle.',
  run_not_started: 'Start your run first.',
  wrong_puzzle_index: 'That answer was out of order.',
  too_many_battles: 'You already have 3 open battles.',
  not_enough_puzzles: 'Not enough puzzles have been imported yet.',
  invalid_settings: 'Those settings could not be saved.',
  club_name_not_allowed: 'That club name is not allowed. Please choose another.',
  club_description_not_allowed: 'That description is not allowed. Please reword it.',
}

export function friendlyError(message: string | undefined): string {
  if (!message) return 'Something went wrong.'
  const key = Object.keys(MESSAGES).find((k) => message.includes(k))
  return key ? MESSAGES[key] : message
}

function client() {
  if (!supabase) throw new Error('Online play needs a Supabase connection (see README).')
  return supabase
}

export async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await client().rpc(fn, args)
  if (error) throw new Error(friendlyError(error.message))
  return data as T
}

export const createGame = (base: number, inc: number, rated: boolean, color: 'white' | 'black' | 'random', isPublic = false) =>
  rpc<GameRow>('create_game', { p_base: base, p_inc: inc, p_rated: rated, p_color: color, p_public: isPublic })
export const joinGame = (code: string) => rpc<GameRow>('join_game', { p_code: code })
export const cancelGame = (id: string) => rpc<void>('cancel_game', { p_game: id })
// A function that returns "no row" may come back as an object whose fields are all null, so check the id.
const rowOrNull = (g: GameRow | null) => (g && g.id ? g : null)
export const findMatch = async (base: number, inc: number, rated: boolean) =>
  rowOrNull(await rpc<GameRow | null>('find_match', { p_base: base, p_inc: inc, p_rated: rated }))
export const pollMatch = async () => rowOrNull(await rpc<GameRow | null>('poll_match'))
export const cancelSeek = () => rpc<void>('cancel_seek')
export const resign = (id: string) => rpc<void>('resign', { p_game: id })
export const offerDraw = (id: string) => rpc<void>('offer_draw', { p_game: id })
export const respondDraw = (id: string, accept: boolean) => rpc<void>('respond_draw', { p_game: id, p_accept: accept })
export const claimTimeout = (id: string) => rpc<void>('claim_timeout', { p_game: id })
export const claimAbandonment = (id: string) => rpc<void>('claim_abandonment', { p_game: id })
export const abortGame = (id: string) => rpc<void>('abort_game', { p_game: id })
export const touchGame = (id: string) => rpc<void>('touch_game', { p_game: id })
export const challengeUser = (opponent: string, base: number, inc: number, rated: boolean, color: 'white' | 'black' | 'random', rematchOf?: string) =>
  rpc<GameRow>('challenge_user', {
    p_opponent: opponent, p_base: base, p_inc: inc, p_rated: rated, p_color: color, p_rematch_of: rematchOf ?? null,
  })
export const serverTime = () => rpc<string>('server_time')

/** Sends a move to the server. Legality is checked server-side; this never decides anything. */
export async function sendMove(
  gameId: string, from: string, to: string, promotion: string | undefined, expectedPly: number,
  focus?: { blur: number; hiddenMs: number },
) {
  const { data, error } = await client().functions.invoke('make-move', {
    body: { gameId, from, to, promotion, expectedPly, blur: focus?.blur, hiddenMs: focus?.hiddenMs },
  })
  if (error) {
    // supabase-js wraps non-2xx responses; try to read our JSON error code.
    let code: string | undefined
    try {
      const ctx = (error as unknown as { context?: Response }).context
      code = ctx ? ((await ctx.json()) as { error?: string }).error : undefined
    } catch {
      /* fall through */
    }
    throw new Error(friendlyError(code ?? error.message))
  }
  return data as { ok: boolean; error?: string }
}
