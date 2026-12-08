import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Gate } from '../components/Gate'
import { useAuth } from '../lib/auth'
import { rpc } from '../lib/online'
import { supabase } from '../lib/supabase'

interface Stats {
  games: number; wins: number; losses: number; draws: number
  as_white: { games: number; wins: number; draws: number }
  as_black: { games: number; wins: number; draws: number }
  avg_moves: number | null
  best_win_streak: number
  by_kind: { kind: string; games: number; wins: number; draws: number; losses: number }[]
  win_reasons: Record<string, number>
  loss_reasons: Record<string, number>
  puzzles_attempted: number
  puzzles_solved: number
}
interface Point { rating: number; created_at: string }

const KINDS = ['bullet', 'blitz', 'rapid', 'classical', 'puzzle'] as const

const pct = (n: number, d: number) => (d === 0 ? '–' : `${Math.round((n / d) * 100)}%`)

function Bar({ w, d, l }: { w: number; d: number; l: number }) {
  const t = w + d + l || 1
  return (
    <div className="flex h-3 overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800" role="img" aria-label={`${w} wins, ${d} draws, ${l} losses`}>
      <div className="bg-mint-500" style={{ width: `${(w / t) * 100}%` }} />
      <div className="bg-ink-300" style={{ width: `${(d / t) * 100}%` }} />
      <div className="bg-red-500" style={{ width: `${(l / t) * 100}%` }} />
    </div>
  )
}

function History({ kind, userId }: { kind: (typeof KINDS)[number]; userId: string }) {
  const [points, setPoints] = useState<Point[] | null>(null)
  useEffect(() => {
    if (!supabase) return
    let alive = true
    setPoints(null)
    void supabase.from('rating_history').select('rating,created_at').eq('user_id', userId).eq('kind', kind)
      .order('created_at', { ascending: true }).limit(500)
      .then(({ data }: { data: unknown }) => { if (alive) setPoints((data ?? []) as Point[]) })
    return () => { alive = false }
  }, [kind, userId])

  const geo = useMemo(() => {
    if (!points || points.length < 2) return null
    const w = 600, h = 160, pad = 8
    const lo = Math.min(...points.map((p) => p.rating)), hi = Math.max(...points.map((p) => p.rating))
    const span = Math.max(1, hi - lo)
    const line = points.map((p, i) => `${(i / (points.length - 1)) * (w - 2 * pad) + pad},${h - pad - ((p.rating - lo) / span) * (h - 2 * pad)}`).join(' ')
    return { w, h, line, lo: Math.round(lo), hi: Math.round(hi) }
  }, [points])

  if (points === null) return <div className="flex justify-center py-6"><span className="spinner" aria-label="Loading rating history" /></div>
  if (!geo) return <p className="py-4 text-sm text-ink-400">Not enough rated results in {kind} yet. A line appears after your second rating change.</p>
  return (
    <div>
      <svg viewBox={`0 0 ${geo.w} ${geo.h}`} className="w-full rounded-lg bg-ink-900" role="img" aria-label={`${kind} rating history from ${geo.lo} to ${geo.hi}`}>
        <polyline points={geo.line} fill="none" stroke="#fbc54a" strokeWidth="2" />
      </svg>
      <p className="mt-1 text-xs text-ink-400">Lowest {geo.lo} · highest {geo.hi} · {points.length} rating changes</p>
    </div>
  )
}

function StatsInner() {
  const { user } = useAuth()
  const [stats, setStats] = useState<Stats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [kind, setKind] = useState<(typeof KINDS)[number]>('blitz')

  useEffect(() => {
    rpc<Stats>('player_stats').then(setStats, (e: Error) => setError(e.message))
  }, [])

  if (error) return <p role="alert" className="card text-sm text-red-500">{error}</p>
  if (!stats || !user) return <div className="flex justify-center py-16"><span className="spinner !h-8 !w-8" aria-label="Loading statistics" /></div>
  if (stats.games === 0) {
    return (
      <div className="card mx-auto max-w-md text-center">
        <h1 className="font-display text-2xl font-bold">Statistics</h1>
        <p className="mt-2 text-sm text-ink-500 dark:text-ink-300">Statistics appear after your first finished online game.</p>
        <Link to="/online" className="btn-primary mt-4">Play a game</Link>
      </div>
    )
  }
  const reasons = (r: Record<string, number>) => Object.entries(r).sort((a, b) => b[1] - a[1])
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <h1 className="font-display text-3xl font-bold">Statistics</h1>
      <p className="text-xs text-ink-400">Counts finished online games of at least two half-moves. Computer and local games are not included.</p>

      <div className="grid gap-3 sm:grid-cols-4">
        {[['Games', stats.games], ['Wins', `${stats.wins} (${pct(stats.wins, stats.games)})`], ['Draws', stats.draws], ['Losses', stats.losses]].map(([k, v]) => (
          <div key={k as string} className="card !p-4 text-center"><p className="text-xs uppercase tracking-wide text-ink-400">{k}</p><p className="font-display text-2xl font-bold">{v}</p></div>
        ))}
      </div>
      <div className="card"><Bar w={stats.wins} d={stats.draws} l={stats.losses} /></div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card space-y-2">
          <h2 className="font-display text-lg font-bold">By colour</h2>
          {([['White', stats.as_white], ['Black', stats.as_black]] as const).map(([name, c]) => (
            <div key={name}>
              <p className="flex justify-between text-sm"><span>{name}</span><span className="text-ink-400">{c.games} games · {pct(c.wins, c.games)} won</span></p>
              <Bar w={c.wins} d={c.draws} l={c.games - c.wins - c.draws} />
            </div>
          ))}
        </div>
        <div className="card space-y-2">
          <h2 className="font-display text-lg font-bold">By time control</h2>
          {stats.by_kind.map((k) => (
            <div key={k.kind}>
              <p className="flex justify-between text-sm"><span className="capitalize">{k.kind}</span><span className="text-ink-400">{k.games} games · {pct(k.wins, k.games)} won</span></p>
              <Bar w={k.wins} d={k.draws} l={k.losses} />
            </div>
          ))}
        </div>
        <div className="card text-sm">
          <h2 className="mb-2 font-display text-lg font-bold">How you win</h2>
          {reasons(stats.win_reasons).length === 0 ? <p className="text-ink-400">No wins yet.</p> : (
            <ul className="space-y-1">{reasons(stats.win_reasons).map(([r, n]) => <li key={r} className="flex justify-between capitalize"><span>{r.replace(/_/g, ' ')}</span><strong>{n}</strong></li>)}</ul>
          )}
        </div>
        <div className="card text-sm">
          <h2 className="mb-2 font-display text-lg font-bold">How you lose</h2>
          {reasons(stats.loss_reasons).length === 0 ? <p className="text-ink-400">No losses yet.</p> : (
            <ul className="space-y-1">{reasons(stats.loss_reasons).map(([r, n]) => <li key={r} className="flex justify-between capitalize"><span>{r.replace(/_/g, ' ')}</span><strong>{n}</strong></li>)}</ul>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 text-center">
        <div className="card !p-4"><p className="text-xs uppercase tracking-wide text-ink-400">Average game length</p><p className="font-display text-2xl font-bold">{stats.avg_moves ?? '–'} moves</p></div>
        <div className="card !p-4"><p className="text-xs uppercase tracking-wide text-ink-400">Best win streak</p><p className="font-display text-2xl font-bold">{stats.best_win_streak}</p></div>
        <div className="card !p-4"><p className="text-xs uppercase tracking-wide text-ink-400">Puzzles solved</p><p className="font-display text-2xl font-bold">{stats.puzzles_solved} / {stats.puzzles_attempted}</p></div>
      </div>

      <div className="card space-y-3">
        <h2 className="font-display text-lg font-bold">Rating history</h2>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Rating type">
          {KINDS.map((k) => <button key={k} className={`${kind === k ? 'btn-primary' : 'btn-secondary'} !px-3 !py-1.5 capitalize`} aria-pressed={kind === k} onClick={() => setKind(k)}>{k}</button>)}
        </div>
        <History kind={kind} userId={user.id} />
      </div>
    </div>
  )
}

export default function StatsPage() {
  return <Gate title="Statistics"><StatsInner /></Gate>
}
