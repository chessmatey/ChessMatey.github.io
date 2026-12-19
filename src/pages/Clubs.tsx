import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Gate } from '../components/Gate'
import { useAuth } from '../lib/auth'
import { friendlyError, rpc } from '../lib/online'
import { supabase } from '../lib/supabase'

export interface Club {
  id: string
  name: string
  description: string
  owner_id: string
  created_at: string
}

export default function Clubs() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [list, setList] = useState<(Club & { members: number })[] | null>(null)
  const [mine, setMine] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!supabase) return
    const [cl, mm] = await Promise.all([
      supabase.from('clubs').select('*, club_members(count)').order('created_at', { ascending: false }).limit(60),
      user ? supabase.from('club_members').select('club_id').eq('user_id', user.id) : Promise.resolve({ data: [] as { club_id: string }[], error: null }),
    ])
    if (cl.error) return setError(cl.error.message)
    const rows = ((cl.data ?? []) as (Club & { club_members: { count: number }[] })[]).map((c) => ({ ...c, members: c.club_members?.[0]?.count ?? 0 }))
    rows.sort((a, b) => b.members - a.members || a.name.localeCompare(b.name))
    setList(rows)
    setMine(new Set(((mm.data ?? []) as { club_id: string }[]).map((r) => r.club_id)))
  }, [user])
  useEffect(() => { void load() }, [load])

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      await load()
    } catch (e) {
      setError(friendlyError((e as Error).message))
    } finally {
      setBusy(false)
    }
  }
  const create = () => act(async () => {
    const id = await rpc<string>('create_club', { p_name: name.trim(), p_description: description.trim() })
    navigate(`/clubs/${id}`)
  })

  return (
    <Gate title="Clubs" needsUser={false}>
      <div className="mx-auto max-w-4xl space-y-5">
        <div>
          <h1 className="font-display text-3xl font-bold">Clubs</h1>
          <p className="text-sm text-ink-500 dark:text-ink-300">Open groups of players with their own member leaderboard, ranked by rapid Elo. Anyone can join; there is no club chat.</p>
        </div>
        {error && <p role="alert" className="card !border-red-500/40 text-sm font-medium text-red-500">{error}</p>}

        {user ? (
          <section className="card space-y-3" aria-label="Start a club">
            <h2 className="font-display text-lg font-bold">Start a club</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="club-name">Name (3 to 30 characters)</label>
                <input id="club-name" className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="Night Owls" />
              </div>
              <div>
                <label className="label" htmlFor="club-desc">What is it about? (optional)</label>
                <input id="club-desc" className="input" value={description} maxLength={280} onChange={(e) => setDescription(e.target.value)} placeholder="We play after midnight." />
              </div>
            </div>
            <button className="btn-primary" disabled={busy || name.trim().length < 3} onClick={create}>Create club</button>
            <p className="text-xs text-ink-400">You can run up to 3 clubs and be in up to 10. Names follow the same rules as usernames.</p>
          </section>
        ) : (
          <p className="card text-sm">Browse the clubs below. <Link to="/login" className="font-semibold text-grass-600 underline">Sign in</Link> to start or join one.</p>
        )}

        <section aria-label="All clubs" className="space-y-2">
          <h2 className="font-display text-lg font-bold">All clubs</h2>
          {list === null ? <div className="flex justify-center py-8"><span className="spinner" /></div> : list.length === 0 ? (
            <p className="card text-sm text-ink-500 dark:text-ink-300">No clubs yet. Start the first one.</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2" data-club-list>
              {list.map((c) => (
                <li key={c.id} className="card flex items-start justify-between gap-3 !p-4">
                  <div className="min-w-0">
                    <Link to={`/clubs/${c.id}`} className="block truncate font-display text-lg font-bold hover:text-gold-600">{c.name}</Link>
                    {c.description && <p className="mt-0.5 line-clamp-2 text-sm text-ink-500 dark:text-ink-300">{c.description}</p>}
                    <p className="mt-1 text-xs text-ink-400">{c.members} member{c.members === 1 ? '' : 's'}</p>
                  </div>
                  {user && (mine.has(c.id) ? <span className="shrink-0 rounded-full bg-grass-500/15 px-2 py-1 text-xs font-semibold text-grass-600 dark:text-grass-400">Joined</span>
                    : <button className="btn-secondary btn-sm shrink-0" disabled={busy} onClick={() => act(() => rpc('join_club', { p_club: c.id }))}>Join</button>)}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Gate>
  )
}
