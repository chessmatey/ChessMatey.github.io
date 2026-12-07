import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { backendConfigured, supabase } from '../lib/supabase'

type Kind = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'puzzle'
type Period = 'all' | 'week' | 'month'
type Scope = 'global' | 'friends'

interface Row {
  rank: number
  user_id: string
  username: string
  avatar_url: string | null
  value: number
  games: number
}

const KINDS: Kind[] = ['bullet', 'blitz', 'rapid', 'classical', 'puzzle']

export default function Leaderboard() {
  const { user } = useAuth()
  const [kind, setKind] = useState<Kind>('blitz')
  const [period, setPeriod] = useState<Period>('all')
  const [scope, setScope] = useState<Scope>('global')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase) return
    let active = true
    setRows(null)
    setError(null)
    ;(async () => {
      const client = supabase!
      const { data, error: err } = await client.rpc('leaderboard', { p_kind: kind, p_period: period, p_limit: 100 })
      if (!active) return
      if (err) return setError(err.message)
      let list = (data ?? []) as Row[]
      if (scope === 'friends' && user) {
        const f = await client.from('friendships').select('user_a,user_b').or(`user_a.eq.${user.id},user_b.eq.${user.id}`)
        const ids = new Set((f.data ?? []).map((r: { user_a: string; user_b: string }) => (r.user_a === user.id ? r.user_b : r.user_a)))
        ids.add(user.id)
        list = list.filter((r) => ids.has(r.user_id)).map((r, i) => ({ ...r, rank: i + 1 }))
      }
      if (active) setRows(list)
    })()
    return () => { active = false }
  }, [kind, period, scope, user])

  if (!backendConfigured) {
    return (
      <div className="card mx-auto max-w-md text-center">
        <h1 className="font-display text-2xl font-bold">Leaderboards</h1>
        <p className="mt-2 text-sm text-ink-500 dark:text-ink-300">Rankings come from verified ratings stored in Supabase. Connect a project to see them.</p>
      </div>
    )
  }

  const seg = <T extends string>(items: readonly T[], value: T, set: (v: T) => void, label: string) => (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {items.map((i) => (
        <button key={i} className={`${value === i ? 'btn-primary' : 'btn-secondary'} !px-3 !py-1.5 capitalize`} aria-pressed={value === i} onClick={() => set(i)}>
          {i}
        </button>
      ))}
    </div>
  )

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="font-display text-3xl font-bold">Leaderboards</h1>
      <div className="card space-y-3">
        {seg(KINDS, kind, setKind, 'Rating type')}
        <div className="flex flex-wrap gap-4">
          {seg(['all', 'week', 'month'] as const, period, setPeriod, 'Period')}
          {user && seg(['global', 'friends'] as const, scope, setScope, 'Scope')}
        </div>
        <p className="text-xs text-ink-400">
          {period === 'all'
            ? 'Ranked by current rating. Players need at least 5 rated games and a settled rating (RD ≤ 110) to appear.'
            : `Ranked by rating points gained in the last ${period === 'week' ? '7' : '30'} days.`}
        </p>
      </div>

      <div className="card !p-0 overflow-hidden">
        {error ? (
          <p role="alert" className="p-5 text-sm text-red-500">{error}</p>
        ) : rows === null ? (
          <div className="flex justify-center py-12"><span className="spinner" aria-label="Loading rankings" /></div>
        ) : rows.length === 0 ? (
          <div className="p-8 text-center">
            <p className="font-semibold">Nobody on this board yet</p>
            <p className="mt-1 text-sm text-ink-500 dark:text-ink-300">Rankings fill up as players finish rated games.</p>
            <Link to="/online" className="btn-primary mt-4">Play a rated game</Link>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-ink-50 text-left text-xs uppercase tracking-wide text-ink-400 dark:bg-ink-800">
              <tr><th className="px-4 py-2">#</th><th className="px-4 py-2">Player</th><th className="px-4 py-2 text-right">{period === 'all' ? 'Rating' : 'Gained'}</th><th className="hidden px-4 py-2 text-right sm:table-cell">Games</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.user_id} className={`border-t border-ink-100 dark:border-ink-800 ${r.user_id === user?.id ? 'bg-gold-300/20' : ''}`}>
                  <td className="px-4 py-2.5 font-bold tabular-nums">{r.rank}</td>
                  <td className="px-4 py-2.5">
                    <Link to={`/u/${r.username}`} className="flex items-center gap-2 font-semibold hover:text-gold-600">
                      {r.avatar_url ? (
                        <img src={r.avatar_url} alt="" className="h-7 w-7 rounded-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink-200 text-xs font-bold dark:bg-ink-700" aria-hidden>{r.username[0]?.toUpperCase()}</span>
                      )}
                      {r.username}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 text-right font-bold tabular-nums">{period === 'all' ? Math.round(r.value) : `${r.value >= 0 ? '+' : ''}${Math.round(r.value)}`}</td>
                  <td className="hidden px-4 py-2.5 text-right tabular-nums text-ink-400 sm:table-cell">{r.games}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
