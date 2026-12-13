import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Gate } from '../components/Gate'
import { useAuth } from '../lib/auth'
import { friendlyError, rpc } from '../lib/online'
import { supabase } from '../lib/supabase'
import { PRESETS, describeTimeControl, type TimeControl } from '../../shared/timeControl.ts'

export interface Tournament {
  id: string
  name: string
  created_by: string | null
  base_seconds: number
  increment_seconds: number
  time_kind: string
  max_players: number
  status: 'open' | 'active' | 'finished' | 'cancelled'
  winner_id: string | null
  created_at: string
}

export default function Tournaments() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [list, setList] = useState<(Tournament & { players: number })[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [tc, setTc] = useState<TimeControl>({ baseSeconds: 300, incrementSeconds: 0 })
  const [size, setSize] = useState(8)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!supabase) return
    const { data, error: err } = await supabase.from('tournaments')
      .select('*, tournament_players(count)').in('status', ['open', 'active', 'finished'])
      .order('created_at', { ascending: false }).limit(30)
    if (err) return setError(err.message)
    setList(((data ?? []) as (Tournament & { tournament_players: { count: number }[] })[]).map((t) => ({ ...t, players: t.tournament_players?.[0]?.count ?? 0 })))
  }, [])
  useEffect(() => {
    void load()
    const t = window.setInterval(() => void load(), 15_000)
    return () => window.clearInterval(t)
  }, [load])

  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      const id = await rpc<string>('create_tournament', { p_name: name.trim(), p_base: tc.baseSeconds, p_inc: tc.incrementSeconds, p_max: size })
      navigate(`/tournaments/${id}`)
    } catch (e) {
      setError(friendlyError((e as Error).message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Gate title="Tournaments" needsUser={false}>
      <div className="mx-auto max-w-3xl space-y-5">
        <div>
          <h1 className="font-display text-3xl font-bold">Tournaments</h1>
          <p className="text-sm text-ink-500 dark:text-ink-300">
            Single-elimination knockouts for 4, 8 or 16 players. The organiser starts it once enough people have joined. Seeds follow each player's Elo in the tournament's time control, and games are unrated.
            A drawn or aborted game is replayed once with colours swapped; if that also has no winner, the higher seed goes through.
          </p>
        </div>

        {user ? (
          <div className="card space-y-3">
            <h2 className="font-display text-lg font-bold">Organise one</h2>
            <label className="block text-sm font-semibold" htmlFor="t-name">Name</label>
            <input id="t-name" className="input" value={name} maxLength={40} placeholder="Friday night blitz" onChange={(e) => setName(e.target.value)} />
            <div className="flex flex-wrap gap-2" role="group" aria-label="Time control">
              {PRESETS.map((p) => {
                const on = p.tc.baseSeconds === tc.baseSeconds && p.tc.incrementSeconds === tc.incrementSeconds
                return <button key={p.label} className={on ? 'btn-primary' : 'btn-secondary'} aria-pressed={on} onClick={() => setTc(p.tc)}>{p.label}</button>
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Players">
              <span className="text-sm font-semibold">Players</span>
              {[4, 8, 16].map((n) => <button key={n} className={size === n ? 'btn-primary' : 'btn-secondary'} aria-pressed={size === n} onClick={() => setSize(n)}>{n}</button>)}
            </div>
            <button className="btn-primary" disabled={busy || name.trim().length < 3} onClick={create}>Create tournament</button>
          </div>
        ) : (
          <p className="card text-sm"><Link to="/login" className="font-semibold underline">Sign in</Link> to join or organise a tournament.</p>
        )}

        {error && <p role="alert" className="card !border-red-500/40 text-sm font-medium text-red-500">{error}</p>}

        <div className="card !p-0 overflow-hidden">
          {list === null ? (
            <div className="flex justify-center py-10"><span className="spinner" aria-label="Loading tournaments" /></div>
          ) : list.length === 0 ? (
            <p className="p-8 text-center text-sm text-ink-500 dark:text-ink-300">No tournaments yet. Organise the first one.</p>
          ) : (
            <ul>
              {list.map((t) => (
                <li key={t.id} className="border-b border-ink-200/70 last:border-0 dark:border-white/[.07]">
                  <Link to={`/tournaments/${t.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-ink-50 dark:hover:bg-ink-800">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{t.name}</p>
                      <p className="text-xs text-ink-400">{describeTimeControl({ baseSeconds: t.base_seconds, incrementSeconds: t.increment_seconds })} · {t.time_kind} · {t.players}/{t.max_players} players</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${t.status === 'open' ? 'bg-mint-500/20 text-mint-600' : t.status === 'active' ? 'bg-gold-300/40' : 'bg-ink-100 dark:bg-ink-800'}`}>{t.status}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Gate>
  )
}
