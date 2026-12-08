import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { friendlyError, rpc } from '../lib/online'
import { backendConfigured, supabase } from '../lib/supabase'
import { describeTimeControl } from '../../shared/timeControl.ts'
import type { Tournament } from './Tournaments'

interface Player { user_id: string; seed: number | null; joined_at: string }
interface Match {
  round: number; slot: number; p1: string | null; p2: string | null
  game_id: string | null; winner_id: string | null; decided: boolean; replays: number
}

export default function TournamentView() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [t, setT] = useState<Tournament | null>(null)
  const [players, setPlayers] = useState<Player[]>([])
  const [matches, setMatches] = useState<Match[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)

  const load = useCallback(async () => {
    if (!supabase) return
    const [tr, pl, mt] = await Promise.all([
      supabase.from('tournaments').select('*').eq('id', id).maybeSingle(),
      supabase.from('tournament_players').select('user_id,seed,joined_at').eq('tournament_id', id).order('seed', { nullsFirst: false }).order('joined_at'),
      supabase.from('tournament_matches').select('round,slot,p1,p2,game_id,winner_id,decided,replays').eq('tournament_id', id).order('round').order('slot'),
    ])
    if (!tr.data) return setMissing(true)
    setT(tr.data as Tournament)
    const ps = (pl.data ?? []) as Player[]
    setPlayers(ps)
    setMatches((mt.data ?? []) as Match[])
    const ids = [...new Set([...ps.map((p) => p.user_id), (tr.data as Tournament).winner_id].filter((x): x is string => Boolean(x)))]
    if (ids.length) {
      const prof = await supabase.from('profiles').select('id,username').in('id', ids)
      setNames(Object.fromEntries(((prof.data ?? []) as { id: string; username: string }[]).map((r) => [r.id, r.username])))
    }
  }, [id])

  useEffect(() => {
    if (!supabase) return
    void load()
    const channel = supabase.channel(`tournament:${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tournament_matches', filter: `tournament_id=eq.${id}` }, () => void load())
      .subscribe()
    const poll = window.setInterval(() => void load(), 10_000) // fallback if realtime drops
    return () => { window.clearInterval(poll); void supabase?.removeChannel(channel) }
  }, [id, load])

  const act = async (fn: string, after?: () => void) => {
    setError(null)
    try {
      await rpc(fn, { p_t: id })
      after?.()
    } catch (e) {
      setError(friendlyError((e as Error).message))
    }
    void load()
  }

  if (!backendConfigured) return <p className="card">Tournaments need a Supabase connection.</p>
  if (missing) return <div className="card mx-auto max-w-md text-center"><h1 className="font-display text-xl font-bold">Tournament not found</h1><Link to="/tournaments" className="btn-primary mt-4">All tournaments</Link></div>
  if (!t) return <div className="flex justify-center py-24"><span className="spinner !h-8 !w-8" aria-label="Loading" /></div>

  const me = user?.id
  const joined = players.some((p) => p.user_id === me)
  const isOwner = me && t.created_by === me
  const nm = (u: string | null) => (u ? names[u] ?? 'Player' : '—')
  const rounds = [...new Set(matches.map((m) => m.round))].sort((a, b) => a - b)
  const roundName = (r: number, total: number) => (r === total ? 'Final' : r === total - 1 ? 'Semi-finals' : r === total - 2 ? 'Quarter-finals' : `Round ${r}`)
  const myGame = matches.find((m) => !m.decided && m.game_id && (m.p1 === me || m.p2 === me))

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <Link to="/tournaments" className="text-sm text-ink-400 hover:underline">← All tournaments</Link>
          <h1 className="font-display text-3xl font-bold">{t.name}</h1>
          <p className="text-sm text-ink-500 dark:text-ink-300">{describeTimeControl({ baseSeconds: t.base_seconds, incrementSeconds: t.increment_seconds })} · {t.time_kind} · up to {t.max_players} players · unrated · <span className="capitalize">{t.status}</span></p>
        </div>
        {t.status === 'finished' && t.winner_id && <p className="rounded-xl bg-gold-300/40 px-4 py-2 font-display text-lg font-bold">Champion: {nm(t.winner_id)}</p>}
      </div>

      {error && <p role="alert" className="card !border-red-500/40 text-sm font-medium text-red-500">{error}</p>}

      {myGame && (
        <div className="card flex items-center justify-between gap-3 !border-gold-500" role="status">
          <p className="text-sm font-semibold">Your match is ready.</p>
          <button className="btn-primary" onClick={() => navigate(`/game/${myGame.game_id}`)}>Play now</button>
        </div>
      )}

      {t.status === 'open' && (
        <div className="card space-y-3">
          <h2 className="font-display text-lg font-bold">Players ({players.length}/{t.max_players})</h2>
          <ul className="grid gap-1 sm:grid-cols-2">{players.map((p) => <li key={p.user_id} className="text-sm"><Link to={`/u/${nm(p.user_id)}`} className="hover:underline">{nm(p.user_id)}</Link>{p.user_id === t.created_by && <span className="ml-1 text-xs text-ink-400">(organiser)</span>}</li>)}</ul>
          <div className="flex flex-wrap gap-2">
            {!user && <Link to="/login" className="btn-primary">Sign in to join</Link>}
            {user && !joined && <button className="btn-primary" disabled={players.length >= t.max_players} onClick={() => act('join_tournament')}>Join</button>}
            {user && joined && !isOwner && <button className="btn-secondary" onClick={() => act('leave_tournament')}>Leave</button>}
            {isOwner && <button className="btn-primary" disabled={players.length < 2} onClick={() => act('start_tournament')}>Start tournament</button>}
            {isOwner && <button className="btn-danger" onClick={() => { if (window.confirm('Cancel this tournament?')) void act('cancel_tournament') }}>Cancel</button>}
          </div>
          {isOwner && players.length < 2 && <p className="text-xs text-ink-400">Share this page's link. You need at least two players to start.</p>}
        </div>
      )}

      {rounds.length > 0 && (
        <div className="overflow-x-auto">
          <div className="flex min-w-max gap-6">
            {rounds.map((r) => (
              <div key={r} className="w-60 space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-400">{roundName(r, rounds.length)}</h2>
                {matches.filter((m) => m.round === r).map((m) => (
                  <div key={m.slot} className="card !p-3 text-sm">
                    {([m.p1, m.p2] as const).map((p, i) => (
                      <p key={i} className={`flex justify-between ${m.winner_id && m.winner_id === p ? 'font-bold' : m.decided && p ? 'text-ink-400 line-through' : ''}`}>
                        <span>{p ? nm(p) : r === 1 && m.decided ? 'bye' : 'to be decided'}</span>
                        {t.status !== 'open' && p && <span className="text-xs text-ink-400">#{players.find((x) => x.user_id === p)?.seed}</span>}
                      </p>
                    ))}
                    <p className="mt-1 text-xs text-ink-400">
                      {m.replays > 0 && !m.decided ? 'Replay (colours swapped). ' : ''}
                      {m.game_id && (<Link to={`/game/${m.game_id}`} className="font-semibold text-gold-600 hover:underline dark:text-gold-400">{m.decided ? 'View game' : 'Watch live'}</Link>)}
                    </p>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
