import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Chess, type Color, type Square } from 'chess.js'
import { Board } from '../components/Board'
import { ClockFace } from '../components/ClockFace'
import { MoveList } from '../components/MoveList'
import { resolvePremove, type Premove } from '../lib/chess/premove'
import { START_FEN, checkedKingSquare, describeOutcome, tryMove, type EndReason, type PromotionPiece } from '../lib/chess/engine'
import { useAuth } from '../lib/auth'
import {
  abortGame, cancelGame, challengeUser, claimAbandonment, claimTimeout, friendlyError, offerDraw, resign, respondDraw,
  sendMove, serverTime, touchGame, type GameRow, type MoveRow,
} from '../lib/online'
import { playSound } from '../lib/sound'
import { supabase } from '../lib/supabase'
import { classifyTimeControl, describeTimeControl } from '../../shared/timeControl.ts'
import { endBadges } from '../lib/chess/badges'
import { openReview } from '../lib/review'
import { FocusMeter } from '../lib/focus'
import { ReportDialog } from '../components/ReportDialog'
import { EmotePanel } from '../components/EmotePanel'
import { readEmotesMuted, type EmoteRow } from '../lib/emotes'

const ABANDON_MS = 60_000

export default function Game() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [game, setGame] = useState<GameRow | null>(null)
  const [moves, setMoves] = useState<MoveRow[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [offset, setOffset] = useState(0) // server clock minus device clock, ms
  const [now, setNow] = useState(Date.now())
  const [viewIndex, setViewIndex] = useState<number | null>(null) // null = latest position
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [flip, setFlip] = useState(false)
  const [showResult, setShowResult] = useState(true)
  const [copied, setCopied] = useState<string | null>(null)
  const claimedRef = useRef(false)
  const focusRef = useRef(new FocusMeter())
  useEffect(() => {
    const meter = focusRef.current
    meter.start()
    return () => meter.stop()
  }, [])
  const [reporting, setReporting] = useState(false)
  const [reportMsg, setReportMsg] = useState<string | null>(null)
  const [premove, setPremove] = useState<Premove | null>(null)
  const [bookmarked, setBookmarked] = useState(false)
  const [emotes, setEmotes] = useState<EmoteRow[]>([]) // newest first

  const me = user?.id ?? null
  const myColor: Color | null = game ? (me === game.white_id ? 'w' : me === game.black_id ? 'b' : null) : null

  const loadAll = useCallback(async () => {
    if (!supabase) return
    const [g, m, t, em] = await Promise.all([
      supabase.from('games').select('*').eq('id', id).maybeSingle(),
      supabase.from('moves').select('ply,san,uci,fen_after').eq('game_id', id).order('ply'),
      serverTime().catch(() => null),
      supabase.from('game_emotes').select('id,sender_id,emote').eq('game_id', id).order('id', { ascending: false }).limit(20),
    ])
    if (g.error) {
      setError(g.error.message)
      setLoading(false)
      return
    }
    if (!g.data) {
      setError('This game does not exist, or it is private.')
      setLoading(false)
      return
    }
    const row = g.data as GameRow
    setGame(row)
    setMoves((m.data ?? []) as MoveRow[])
    if (!em.error) setEmotes((em.data ?? []) as EmoteRow[])
    if (t) setOffset(Date.parse(t) - Date.now())
    const ids = [row.white_id, row.black_id].filter((x): x is string => Boolean(x))
    if (ids.length) {
      const p = await supabase.from('profiles').select('id,username').in('id', ids)
      setNames(Object.fromEntries((p.data ?? []).map((r: { id: string; username: string }) => [r.id, r.username])))
    }
    setLoading(false)
  }, [id])

  // initial load + realtime subscription (+ refetch on every (re)connect and when the tab wakes up)
  useEffect(() => {
    if (!supabase) return
    void loadAll()
    const channel = supabase
      .channel(`game:${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${id}` }, (p) => {
        const next = p.new as GameRow
        setGame((prev) => (prev && prev.ply > next.ply ? prev : { ...(prev ?? ({} as GameRow)), ...next }))
        if (next.status === 'active' && next.white_id && next.black_id) void loadAll()
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'moves', filter: `game_id=eq.${id}` }, (p) => {
        const m = p.new as MoveRow
        setMoves((prev) => (prev.some((x) => x.ply === m.ply) ? prev : [...prev, m].sort((a, b) => a.ply - b.ply)))
        playSound('move')
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'game_emotes', filter: `game_id=eq.${id}` }, (p) => {
        const e = p.new as EmoteRow
        setEmotes((prev) => (prev.some((x) => x.id === e.id) ? prev : [e, ...prev].slice(0, 20)))
        if (!readEmotesMuted()) playSound('move')
      })
      .subscribe((status: string) => {
        if (status === 'SUBSCRIBED') void loadAll()
      })
    const onVisible = () => document.visibilityState === 'visible' && void loadAll()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
      void supabase?.removeChannel(channel)
    }
  }, [id, loadAll])

  // heartbeat while playing, so the opponent can tell we are still here
  const active = game?.status === 'active'
  useEffect(() => {
    if (!active || !myColor) return
    void touchGame(id).catch(() => undefined)
    const t = window.setInterval(() => void touchGame(id).catch(() => undefined), 15_000)
    return () => window.clearInterval(t)
  }, [active, myColor, id])

  // smooth clock display
  useEffect(() => {
    if (!active) return
    const t = window.setInterval(() => setNow(Date.now()), 200)
    return () => window.clearInterval(t)
  }, [active])

  const turn: Color = game && game.ply % 2 === 0 ? 'w' : 'b'
  const serverNow = now + offset

  const clockMs = (side: Color): number => {
    if (!game) return 0
    const base = side === 'w' ? game.white_ms : game.black_ms
    const running = game.status === 'active' && game.ply >= 1 && turn === side && game.last_move_at
    return running ? Math.max(0, base - Math.max(0, serverNow - Date.parse(game.last_move_at as string))) : base
  }

  // The player NOT on move claims the win when the mover's clock hits zero.
  useEffect(() => {
    if (!game || game.status !== 'active' || !myColor || myColor === turn || game.ply < 1) return
    if (clockMs(turn) > 0 || claimedRef.current) return
    claimedRef.current = true
    // a failed claim (e.g. clock skew) is retried after a pause, not on every tick
    claimTimeout(id).catch(() => { window.setTimeout(() => { claimedRef.current = false }, 2500) }).finally(() => void loadAll())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now])

  const fens = useMemo(() => [START_FEN, ...moves.map((m) => m.fen_after)], [moves])
  const live = viewIndex === null || viewIndex >= moves.length
  const shownIndex = live ? moves.length : (viewIndex as number)
  const shownFen = game ? (live ? game.fen : fens[shownIndex]) : START_FEN
  const lastMove = shownIndex > 0 && moves[shownIndex - 1] ? { from: moves[shownIndex - 1].uci.slice(0, 2) as Square, to: moves[shownIndex - 1].uci.slice(2, 4) as Square } : null
  const checkSquare = useMemo(() => checkedKingSquare(new Chess(shownFen)), [shownFen])
  const badges = useMemo(() => endBadges(shownFen), [shownFen])

  const run = async (fn: () => Promise<unknown>) => {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(friendlyError((e as Error).message))
    } finally {
      void loadAll()
    }
  }

  const onMove = async (from: Square, to: Square, promotion?: PromotionPiece) => {
    if (!game || game.status !== 'active' || myColor !== turn || !live) return
    const local = new Chess(game.fen)
    const mv = tryMove(local, from, to, promotion)
    if (!mv) return
    const expectedPly = game.ply
    // optimistic update; the server's realtime event is the source of truth and overwrites it
    setGame({ ...game, fen: local.fen(), ply: game.ply + 1, last_move_at: new Date(Date.now() + offset).toISOString(), draw_offered_by: null })
    setMoves((prev) => [...prev, { ply: expectedPly + 1, san: mv.san, uci: mv.from + mv.to + (mv.promotion ?? ''), fen_after: local.fen() }])
    playSound(mv.isCapture() ? 'capture' : local.inCheck() ? 'check' : 'move')
    try {
      await sendMove(id, from, to, promotion, expectedPly, focusRef.current.take())
    } catch (e) {
      setError(friendlyError((e as Error).message))
    }
    void loadAll()
  }

  // A queued premove is played as soon as it is our turn, if it is still legal; otherwise it is dropped.
  const gameFen = game?.fen
  const gameStatus = game?.status
  useEffect(() => {
    if (!premove) return
    if (!game || gameStatus !== 'active' || !myColor) {
      setPremove(null)
      return
    }
    if (turn !== myColor) return
    const pending = premove
    setPremove(null)
    const real = resolvePremove(game.fen, pending)
    if (real) void onMove(real.from, real.to, real.promotion)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameFen, gameStatus, premove])

  // Bookmarks (finished games only, signed-in players and spectators alike).
  const finished = game?.status === 'finished'
  useEffect(() => {
    if (!supabase || !me || !finished) return
    void supabase.from('game_bookmarks').select('game_id').eq('game_id', id).eq('user_id', me).maybeSingle()
      .then(({ data }: { data: unknown }) => setBookmarked(Boolean(data)))
  }, [id, me, finished])

  const toggleBookmark = () => run(async () => {
    if (!supabase || !me) throw new Error('not_signed_in')
    if (bookmarked) {
      const { error } = await supabase.from('game_bookmarks').delete().eq('game_id', id).eq('user_id', me)
      if (error) throw new Error(error.message)
      setBookmarked(false)
    } else {
      const { error } = await supabase.from('game_bookmarks').insert({ game_id: id, user_id: me })
      if (error) throw new Error(error.message)
      setBookmarked(true)
    }
  })

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
      window.setTimeout(() => setCopied(null), 1600)
    } catch {
      window.prompt('Copy this:', text)
    }
  }

  if (!supabase) return <p className="card">Online play needs a Supabase connection. See the README.</p>
  if (loading) return <div className="flex justify-center py-24"><span className="spinner !h-8 !w-8" aria-label="Loading game" /></div>
  if (!game) {
    return (
      <div className="card mx-auto max-w-md text-center" role="alert">
        <h1 className="font-display text-xl font-bold">Game unavailable</h1>
        <p className="mt-1 text-sm text-ink-500 dark:text-ink-300">{error}</p>
        <Link to="/online" className="btn-primary mt-4">Back to lobby</Link>
      </div>
    )
  }

  const orientation: Color = flip ? (myColor === 'b' ? 'w' : 'b') : (myColor ?? 'w')
  const top: Color = orientation === 'w' ? 'b' : 'w'
  const gamePgn = () => {
    const chess = new Chess()
    for (const m of moves) { try { chess.move(m.san) } catch { break } }
    chess.setHeader('Event', game.rated ? 'chessmatey rated game' : 'chessmatey game')
    chess.setHeader('White', name('w'))
    chess.setHeader('Black', name('b'))
    if (game.white_rating_before != null) chess.setHeader('WhiteElo', String(Math.round(game.white_rating_before)))
    if (game.black_rating_before != null) chess.setHeader('BlackElo', String(Math.round(game.black_rating_before)))
    if (outcome) chess.setHeader('Result', outcome.result === 'white' ? '1-0' : outcome.result === 'black' ? '0-1' : '1/2-1/2')
    return chess.pgn()
  }
  const name = (c: Color) => names[(c === 'w' ? game.white_id : game.black_id) ?? ''] ?? (c === 'w' ? 'White' : 'Black')
  const ratingOf = (c: Color) => {
    const r = c === 'w' ? game.white_rating_before : game.black_rating_before
    return game.status === 'finished' && r ? `${Math.round(r)} Elo` : undefined
  }
  const tc = { baseSeconds: game.base_seconds, incrementSeconds: game.increment_seconds }
  const joinUrl = game.room_code ? `${window.location.origin}/join/${game.room_code}` : ''
  const opponentSeen = myColor === 'w' ? game.black_seen_at : myColor === 'b' ? game.white_seen_at : null
  const opponentGone = active && myColor && opponentSeen && serverNow - Date.parse(opponentSeen) > ABANDON_MS
  const offerFromOpponent = active && myColor && game.draw_offered_by && game.draw_offered_by !== me
  const iOffered = active && game.draw_offered_by === me
  const outcome = game.status === 'finished' && game.result
    ? { result: game.result, reason: (game.end_reason ?? 'agreement') as EndReason }
    : null
  const opponentId = myColor === 'w' ? game.black_id : game.white_id

  // ── waiting room ──
  if (game.status === 'waiting') {
    return (
      <div className="card fade-up mx-auto max-w-md space-y-4 text-center">
        <h1 className="font-display text-2xl font-bold">Waiting for an opponent</h1>
        <p className="text-sm text-ink-500 dark:text-ink-300">
          {describeTimeControl(tc)} · {classifyTimeControl(tc)} · {game.rated ? 'rated' : 'casual'}. Share this code or link. The game starts the moment they join.
        </p>
        <p className="font-mono text-4xl font-bold tracking-[0.3em]" aria-label="Room code">{game.room_code}</p>
        <div className="flex justify-center gap-2">
          <button className="btn-secondary" onClick={() => copy(game.room_code ?? '', 'code')}>{copied === 'code' ? 'Copied' : 'Copy code'}</button>
          <button className="btn-secondary" onClick={() => copy(joinUrl, 'link')}>{copied === 'link' ? 'Copied' : 'Copy link'}</button>
        </div>
        <span className="spinner" aria-label="Waiting" />
        <div>
          <button className="btn-danger" onClick={() => run(async () => { await cancelGame(id); navigate('/online') })}>Cancel game</button>
        </div>
        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
      </div>
    )
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,max(320px,min(640px,calc(100dvh-8.5rem))))_minmax(0,22rem)] lg:justify-center">
      <section className="mx-auto w-full max-w-[max(320px,min(640px,calc(100dvh-8.5rem)))] space-y-2" aria-label="Game board">
        <ClockFace label={name(top)} sub={ratingOf(top)} ms={clockMs(top)} active={active && turn === top} low={clockMs(top) < 20_000} />
        <div className="relative">
          <Board
            fen={shownFen}
            orientation={orientation}
            movableColor={active && myColor && live ? myColor : null}
            lastMove={lastMove}
            checkSquare={checkSquare} badges={badges}
            onMove={onMove}
            premoveColor={active && myColor && live ? myColor : null}
            premove={premove}
            onPremove={(from, to, promotion) => setPremove({ from, to, promotion })}
            onClearPremove={() => setPremove(null)}
          />
          {outcome && showResult && (
            <div className="absolute inset-0 z-50 flex items-center justify-center rounded-xl bg-ink-950/70 p-4 backdrop-blur-sm" role="dialog" aria-label="Game result">
              <div className="fade-up card w-full max-w-xs text-center">
                <p className="text-xs font-semibold uppercase tracking-widest text-ink-400">Game over</p>
                <h2 className="mt-1 font-display text-3xl font-bold">{describeOutcome(outcome).headline}</h2>
                <p className="mt-1 text-sm text-ink-500 dark:text-ink-300">{describeOutcome(outcome).detail}</p>
                {game.white_rating_after != null && game.black_rating_after != null && game.white_rating_before != null && game.black_rating_before != null && (
                  <p className="mt-3 text-sm">
                    {(['w', 'b'] as const).map((c) => {
                      const before = c === 'w' ? game.white_rating_before! : game.black_rating_before!
                      const after = c === 'w' ? game.white_rating_after! : game.black_rating_after!
                      const d = Math.round(after - before)
                      return (
                        <span key={c} className="mr-3">
                          {name(c)} {Math.round(after)} <span className={d >= 0 ? 'text-mint-600' : 'text-red-500'}>({d >= 0 ? '+' : ''}{d})</span>
                        </span>
                      )
                    })}
                  </p>
                )}
                {game.rated && game.white_rating_after == null && <p className="mt-3 text-xs text-ink-400">This game didn't affect Elo (too short, or too many games against the same opponent).</p>}
                <div className="mt-5 grid gap-2">
                  {myColor && opponentId && !game.tournament_id && (
                    <button
                      className="btn-primary"
                      onClick={() => run(async () => {
                        const g = await challengeUser(opponentId, game.base_seconds, game.increment_seconds, game.rated, myColor === 'w' ? 'black' : 'white', game.id)
                        navigate(`/game/${g.id}`)
                      })}
                    >
                      Rematch
                    </button>
                  )}
                  {game.tournament_id && <Link to={`/tournaments/${game.tournament_id}`} className="btn-primary">Back to tournament</Link>}
                  <button className="btn-secondary" onClick={() => openReview(gamePgn())}>Full game review</button>
                  <button className="btn-secondary" onClick={() => setShowResult(false)}>View board</button>
                  <button className="btn-secondary" onClick={() => copy(window.location.href, 'share')}>{copied === 'share' ? 'Link copied' : 'Share game link'}</button>
                  <Link to="/online" className="btn-secondary">Back to lobby</Link>
                </div>
              </div>
            </div>
          )}
        </div>
        <ClockFace label={name(orientation)} sub={ratingOf(orientation)} ms={clockMs(orientation)} active={active && turn === orientation} low={clockMs(orientation) < 20_000} />
      </section>

      <aside className="space-y-3">
        <div className="card !p-3">
          <div className="mb-1.5 flex items-center justify-between">
            <h1 className="font-display text-lg font-bold">
              {name('w')} vs {name('b')}
            </h1>
            <span className="text-xs text-ink-400">{describeTimeControl(tc)} · {game.rated ? 'rated' : 'casual'}</span>
          </div>
          <MoveList sans={moves.map((m) => m.san)} current={shownIndex - 1} onSelect={(i) => setViewIndex(i + 1 >= moves.length ? null : i + 1)} />
          <div className="mt-2 flex gap-1" role="group" aria-label="Move navigation">
            <button className="btn-secondary btn-sm" onClick={() => setViewIndex(0)} disabled={shownIndex === 0} aria-label="First position">⏮</button>
            <button className="btn-secondary btn-sm" onClick={() => setViewIndex(Math.max(0, shownIndex - 1))} disabled={shownIndex === 0} aria-label="Previous move">◀</button>
            <button className="btn-secondary btn-sm" onClick={() => setViewIndex(shownIndex + 1 >= moves.length ? null : shownIndex + 1)} disabled={live} aria-label="Next move">▶</button>
            <button className="btn-secondary btn-sm" onClick={() => setViewIndex(null)} disabled={live} aria-label="Latest position">⏭</button>
          </div>
          {!myColor && <p className="mt-2 text-xs font-medium text-gold-600 dark:text-gold-400">You are spectating this game.</p>}
        </div>

        {error && <p role="alert" className="card !border-red-500/40 text-sm font-medium text-red-500">{error}</p>}

        {offerFromOpponent && (
          <div className="card fade-up flex items-center justify-between gap-3 !p-4" role="alert">
            <p className="text-sm font-medium">Your opponent offers a draw.</p>
            <div className="flex gap-2">
              <button className="btn-primary !py-1.5" onClick={() => run(() => respondDraw(id, true))}>Accept</button>
              <button className="btn-secondary !py-1.5" onClick={() => run(() => respondDraw(id, false))}>Decline</button>
            </div>
          </div>
        )}

        {opponentGone && (
          <div className="card fade-up space-y-2 !p-4" role="alert">
            <p className="text-sm font-medium">Your opponent seems to have disconnected.</p>
            <button className="btn-primary w-full" onClick={() => run(() => claimAbandonment(id))}>
              {game.ply < 2 ? 'Abort the game' : 'Claim the win'}
            </button>
          </div>
        )}

        {active && myColor && (
          <div className="card compact-actions grid grid-cols-2 gap-1.5 !p-3">
            <button className="btn-secondary" onClick={() => setFlip((f) => !f)}>Flip board</button>
            <button className="btn-secondary" onClick={() => run(() => offerDraw(id))} disabled={Boolean(iOffered)}>
              {iOffered ? 'Draw offered' : 'Offer draw'}
            </button>
            {game.ply < 2 ? (
              <button className="btn-secondary col-span-2" onClick={() => run(async () => { await abortGame(id) })}>Abort game</button>
            ) : (
              <button className="btn-danger col-span-2" onClick={() => { if (window.confirm('Resign this game?')) void run(() => resign(id)) }}>Resign</button>
            )}
          </div>
        )}

        {game.status !== 'waiting' && (
          <EmotePanel gameId={id} canSend={Boolean(myColor) && (active || finished)} emotes={emotes} names={names} me={me} />
        )}

        {premove && (
          <p className="card !p-3 text-sm" role="status">
            Premove queued: {premove.from}→{premove.to}. Right-click or press Esc to cancel.
          </p>
        )}

        {finished && me && (
          <button className="btn-secondary w-full" onClick={toggleBookmark} aria-pressed={bookmarked}>
            {bookmarked ? '★ Bookmarked' : '☆ Bookmark this game'}
          </button>
        )}

        {outcome && !showResult && (
          <button className="btn-secondary w-full" onClick={() => setShowResult(true)}>Show result</button>
        )}

        {myColor && opponentId && (game.ply >= 2 || finished) && (
          <button className="btn-secondary w-full" onClick={() => setReporting(true)}>Report {names[opponentId] ?? 'opponent'}</button>
        )}
        {reportMsg && <p className="card !p-3 text-sm" role="status">{reportMsg}</p>}
        {reporting && opponentId && <ReportDialog userId={opponentId} username={names[opponentId] ?? 'opponent'} gameId={id} onClose={() => setReporting(false)} onDone={setReportMsg} />}
      </aside>
    </div>
  )
}
