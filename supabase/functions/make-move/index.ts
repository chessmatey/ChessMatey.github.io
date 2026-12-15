// make-move: the only way a chess move reaches the database.
//
// 1. Authenticates the caller from their JWT.
// 2. Loads the authoritative game state with the service role.
// 3. Rebuilds the position by replaying every stored move with chess.js.
// 4. Asks chess.js whether the submitted move is legal; the browser is never trusted.
// 5. Decides checkmate / stalemate / repetition / fifty-move / insufficient material.
// 6. Calls apply_move(), which atomically checks the ply token, the turn and the clock.
//
// Required secrets (provided automatically by Supabase): SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY.
import { createClient } from '@supabase/supabase-js'
import { Chess } from 'chess.js'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SQUARE = /^[a-h][1-8]$/

type Reason = 'checkmate' | 'stalemate' | 'insufficient_material' | 'threefold' | 'fifty_move'

function adjudicate(chess: Chess, moverColor: 'w' | 'b'): { result: 'white' | 'black' | 'draw'; reason: Reason } | null {
  if (chess.isCheckmate()) return { result: moverColor === 'w' ? 'white' : 'black', reason: 'checkmate' }
  if (chess.isStalemate()) return { result: 'draw', reason: 'stalemate' }
  if (chess.isInsufficientMaterial()) return { result: 'draw', reason: 'insufficient_material' }
  if (chess.isThreefoldRepetition()) return { result: 'draw', reason: 'threefold' }
  if (chess.isDrawByFiftyMoves()) return { result: 'draw', reason: 'fifty_move' }
  return null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !anonKey || !serviceKey) return json({ error: 'server_misconfigured' }, 500)

  // 1. who is calling?
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'not_signed_in' }, 401)
  const userClient = createClient(url, anonKey)
  const { data: userData } = await userClient.auth.getUser(token)
  const user = userData?.user
  if (!user) return json({ error: 'not_signed_in' }, 401)

  // 2. validate input shape
  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ error: 'bad_json' }, 400)
  }
  const { gameId, from, to, promotion, expectedPly, blur, hiddenMs } = body as {
    gameId?: string; from?: string; to?: string; promotion?: string; expectedPly?: number
    // advisory fair-play telemetry from the browser: how often the window lost focus during this move, and for how long
    blur?: number; hiddenMs?: number
  }
  if (
    typeof gameId !== 'string' || !UUID.test(gameId) ||
    typeof from !== 'string' || !SQUARE.test(from) ||
    typeof to !== 'string' || !SQUARE.test(to) ||
    (promotion !== undefined && promotion !== null && !/^[qrbn]$/.test(String(promotion))) ||
    !Number.isInteger(expectedPly) || (expectedPly as number) < 0
  ) {
    return json({ error: 'bad_request' }, 400)
  }

  // 3. authoritative state
  const admin = createClient(url, serviceKey)
  const { data: game, error: gameErr } = await admin.from('games').select('*').eq('id', gameId).maybeSingle()
  if (gameErr) return json({ error: 'db_error' }, 500)
  if (!game) return json({ error: 'game_not_found' }, 404)
  if (game.status !== 'active') return json({ error: 'game_not_active' }, 409)
  if (user.id !== game.white_id && user.id !== game.black_id) return json({ error: 'not_a_player' }, 403)
  if (game.ply !== expectedPly) return json({ error: 'stale_ply' }, 409)

  const turn: 'w' | 'b' = game.ply % 2 === 0 ? 'w' : 'b'
  if (user.id !== (turn === 'w' ? game.white_id : game.black_id)) return json({ error: 'not_your_turn' }, 409)

  const { data: rows, error: movesErr } = await admin.from('moves').select('ply,uci').eq('game_id', gameId).order('ply')
  if (movesErr) return json({ error: 'db_error' }, 500)

  // 4. replay, then validate the new move with the rules engine
  const chess = new Chess()
  try {
    for (const r of rows ?? []) {
      chess.move({ from: r.uci.slice(0, 2), to: r.uci.slice(2, 4), promotion: r.uci.length > 4 ? r.uci[4] : undefined })
    }
  } catch {
    return json({ error: 'corrupt_history' }, 500)
  }
  if ((rows ?? []).length !== game.ply || chess.fen() !== game.fen) return json({ error: 'state_mismatch' }, 500)

  let move
  try {
    move = chess.move({ from, to, promotion: promotion ?? undefined })
  } catch {
    return json({ error: 'illegal_move' }, 422)
  }

  // 5. did that move end the game?
  const end = adjudicate(chess, turn)

  // 6. commit atomically
  const { data, error } = await admin.rpc('apply_move', {
    p_game: gameId,
    p_player: user.id,
    p_expected_ply: expectedPly,
    p_san: move.san,
    p_uci: move.from + move.to + (move.promotion ?? ''),
    p_fen_after: chess.fen(),
    p_result: end?.result ?? null,
    p_reason: end?.reason ?? null,
  })
  if (error) {
    const known = ['stale_ply', 'not_your_turn', 'game_not_active']
    const code = known.find((k) => error.message.includes(k))
    return json({ error: code ?? 'db_error' }, code ? 409 : 500)
  }
  // Advisory telemetry for the fair-play review (never affects the move). Values are clamped by the database.
  if (data?.ok) {
    const b = Number.isFinite(blur) ? Math.trunc(blur as number) : 0
    const h = Number.isFinite(hiddenMs) ? Math.trunc(hiddenMs as number) : 0
    if (b > 0 || h > 0) {
      await admin.rpc('record_move_telemetry', { p_game: gameId, p_ply: (expectedPly as number) + 1, p_user: user.id, p_blur: b, p_hidden_ms: h })
    }
  }
  return json({ ...data, san: move.san })
})
