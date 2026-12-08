import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Gate } from '../components/Gate'
import { friendlyError, rpc } from '../lib/online'

interface Mission {
  id: string
  title: string
  goal: number
  xp: number
  progress: number
  available: boolean
  complete: boolean
  claimed: boolean
}

const LINKS: Record<string, { to: string; label: string }> = {
  play_2: { to: '/online', label: 'Play' },
  win_1: { to: '/online', label: 'Play' },
  puzzles_3: { to: '/puzzles', label: 'Solve puzzles' },
  daily_puzzle: { to: '/puzzles?daily=1', label: 'Daily puzzle' },
}

function MissionsInner() {
  const [missions, setMissions] = useState<Mission[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setMissions(await rpc<Mission[]>('my_missions'))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => { void load() }, [load])

  const claim = async (id: string) => {
    setBusy(id)
    setError(null)
    try {
      await rpc('claim_mission', { p_mission: id })
    } catch (e) {
      setError(friendlyError((e as Error).message))
    } finally {
      setBusy(null)
      void load()
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="font-display text-3xl font-bold">Daily missions</h1>
        <p className="text-sm text-ink-500 dark:text-ink-300">
          Progress is counted from your real games and puzzles today (UTC) and resets at midnight UTC. Rewards are XP, claimed once per mission per day.
        </p>
      </div>
      {error && <p role="alert" className="card !border-red-500/40 text-sm font-medium text-red-500">{error}</p>}
      {missions === null && !error && <div className="flex justify-center py-10"><span className="spinner" aria-label="Loading missions" /></div>}
      {missions?.map((m) => (
        <div key={m.id} className="card flex flex-wrap items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{m.title}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800" role="progressbar" aria-valuemin={0} aria-valuemax={m.goal} aria-valuenow={m.progress} aria-label={m.title}>
              <div className="h-full bg-gold-500 transition-all" style={{ width: `${Math.min(100, (m.progress / m.goal) * 100)}%` }} />
            </div>
            <p className="mt-1 text-xs text-ink-400">
              {m.available ? `${m.progress} / ${m.goal}` : 'Unavailable until puzzles have been imported'} · +{m.xp} XP
            </p>
          </div>
          {m.claimed ? (
            <span className="text-sm font-semibold text-mint-600">Claimed ✓</span>
          ) : m.complete ? (
            <button className="btn-primary" disabled={busy === m.id} onClick={() => claim(m.id)}>Claim +{m.xp} XP</button>
          ) : m.available ? (
            <Link to={LINKS[m.id]?.to ?? '/'} className="btn-secondary">{LINKS[m.id]?.label ?? 'Go'}</Link>
          ) : null}
        </div>
      ))}
    </div>
  )
}

export default function Missions() {
  return <Gate title="Daily missions"><MissionsInner /></Gate>
}
