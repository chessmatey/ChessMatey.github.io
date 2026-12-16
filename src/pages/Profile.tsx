import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { backendConfigured, supabase } from '../lib/supabase'
import { skillOption } from '../lib/skill'
import { ReportDialog } from '../components/ReportDialog'

interface P { id: string; username: string; skill_level?: string; avatar_url: string | null; bio: string; xp: number; level: number; streak_days: number; created_at: string; last_seen_at: string | null }
interface R { kind: string; rating: number; rd: number; peak: number; games: number; wins: number; losses: number; draws: number }
/** Elo is shown with a "?" until its uncertainty (Glicko-2 rating deviation) falls to this value. */
const PROVISIONAL_RD = 110
interface Ach { achievement_id: string; earned_at: string; achievements: { title: string; description: string } | null }
interface G { id: string; white_id: string | null; result: string | null; time_kind: string; ended_at: string | null; white: { username: string } | null; black: { username: string } | null }

export default function Profile() {
  const { username = '' } = useParams()
  const { user } = useAuth()
  const [state, setState] = useState<'loading' | 'missing' | 'ready'>('loading')
  const [p, setP] = useState<P | null>(null)
  const [ratings, setRatings] = useState<R[]>([])
  const [ach, setAch] = useState<Ach[]>([])
  const [games, setGames] = useState<G[]>([])
  const [msg, setMsg] = useState<string | null>(null)
  const [rel, setRel] = useState<'none' | 'friends' | 'pending'>('none')
  const [reporting, setReporting] = useState(false)

  useEffect(() => {
    if (!supabase) return
    let active = true
    ;(async () => {
      const c = supabase!
      const prof = await c.from('profiles').select('*').ilike('username', username).maybeSingle()
      if (!active) return
      if (!prof.data) return setState('missing')
      const pr = prof.data as P
      const [r, a, g] = await Promise.all([
        c.from('ratings').select('kind,rating,rd,peak,games,wins,losses,draws').eq('user_id', pr.id),
        c.from('user_achievements').select('achievement_id,earned_at,achievements(title,description)').eq('user_id', pr.id),
        c.from('games').select('id,white_id,result,time_kind,ended_at,white:profiles!games_white_id_fkey(username),black:profiles!games_black_id_fkey(username)')
          .eq('status', 'finished').eq('is_public', true).or(`white_id.eq.${pr.id},black_id.eq.${pr.id}`).order('ended_at', { ascending: false }).limit(10),
      ])
      if (user && user.id !== pr.id) {
        const f = await c.from('friendships').select('user_a').or(`user_a.eq.${user.id},user_b.eq.${user.id}`)
        const pair = await c.from('friendships').select('user_a').eq('user_a', user.id < pr.id ? user.id : pr.id).eq('user_b', user.id < pr.id ? pr.id : user.id)
        const pend = await c.from('friend_requests').select('id').eq('status', 'pending').or(`and(from_user.eq.${user.id},to_user.eq.${pr.id}),and(from_user.eq.${pr.id},to_user.eq.${user.id})`)
        void f
        if (active) setRel((pair.data?.length ?? 0) > 0 ? 'friends' : (pend.data?.length ?? 0) > 0 ? 'pending' : 'none')
      }
      if (!active) return
      setP(pr); setRatings((r.data ?? []) as R[]); setAch((a.data ?? []) as unknown as Ach[]); setGames((g.data ?? []) as unknown as G[]); setState('ready')
    })()
    return () => { active = false }
  }, [username, user])

  if (!backendConfigured) return <p className="card">Profiles need a Supabase connection.</p>
  if (state === 'loading') return <div className="flex justify-center py-24"><span className="spinner !h-8 !w-8" /></div>
  if (state === 'missing' || !p) {
    return (
      <div className="card mx-auto max-w-md text-center"><h1 className="font-display text-xl font-bold">Player not found</h1>
        <Link to="/leaderboard" className="btn-primary mt-4">Browse rankings</Link></div>
    )
  }

  const total = ratings.filter((r) => r.kind !== 'puzzle').reduce((a, r) => ({ g: a.g + r.games, w: a.w + r.wins, l: a.l + r.losses, d: a.d + r.draws }), { g: 0, w: 0, l: 0, d: 0 })
  const online = p.last_seen_at && Date.now() - Date.parse(p.last_seen_at) < 3 * 60_000
  const best = Math.max(0, ...ratings.filter((r) => r.kind !== 'puzzle' && r.games > 0).map((r) => r.peak))
  const mine = user?.id === p.id

  const addFriend = async () => {
    if (!supabase || !user) return
    const { error } = await supabase.from('friend_requests').insert({ from_user: user.id, to_user: p.id })
    setMsg(error ? (error.code === '23505' ? 'A request is already pending.' : error.message) : 'Friend request sent.')
    if (!error) setRel('pending')
  }
  const block = async () => {
    if (!supabase || !user || !window.confirm(`Block ${p.username}? They will no longer be able to message or challenge you.`)) return
    const { error } = await supabase.from('blocks').insert({ blocker_id: user.id, blocked_id: p.id })
    setMsg(error ? error.message : `${p.username} is blocked.`)
  }
  const report = () => setReporting(true)

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <section className="card flex flex-wrap items-center gap-4">
        {p.avatar_url ? <img src={p.avatar_url} alt="" className="h-20 w-20 rounded-2xl object-cover" referrerPolicy="no-referrer" />
          : <span className="flex h-20 w-20 items-center justify-center rounded-2xl bg-ink-900 font-display text-3xl font-bold text-gold-400" aria-hidden>{p.username[0]?.toUpperCase()}</span>}
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-bold">{p.username} {online && <span className="ml-1 inline-block h-2.5 w-2.5 rounded-full bg-mint-500" title="Online" aria-label="Online" />}</h1>
          <p className="mt-0.5 text-xs font-semibold text-gold-600 dark:text-gold-400" title="Chosen at sign-up; sets your starting Elo">{skillOption(p.skill_level).icon} {skillOption(p.skill_level).label}</p>
          <p className="text-sm text-ink-500 dark:text-ink-300">Level {p.level} · {p.xp} XP · {p.streak_days} day streak · joined {new Date(p.created_at).toLocaleDateString()}</p>
          {p.bio && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{p.bio}</p>}
        </div>
        {user && !mine && (
          <div className="flex flex-wrap gap-2">
            {rel === 'none' && <button className="btn-primary" onClick={addFriend}>Add friend</button>}
            {rel === 'pending' && <span className="btn-secondary pointer-events-none">Request pending</span>}
            {rel === 'friends' && <Link to="/friends" className="btn-secondary">Friends ✓</Link>}
            <button className="btn-secondary" onClick={report}>Report</button>
            <button className="btn-secondary" onClick={block}>Block</button>
          </div>
        )}
        {mine && <Link to="/settings" className="btn-secondary">Edit profile</Link>}
      </section>
      {msg && <p role="status" className="text-sm font-medium text-gold-600">{msg}</p>}
      {reporting && <ReportDialog userId={p.id} username={p.username} onClose={() => setReporting(false)} onDone={setMsg} />}

      <section className="card" aria-label="Elo">
        <h2 className="font-display text-lg font-bold">Elo</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {ratings.map((r) => (
            <div key={r.kind} className="rounded-xl bg-ink-50 p-3 dark:bg-ink-800">
              <p className="text-xs font-semibold capitalize text-ink-400">{r.kind}</p>
              <p className="font-display text-2xl font-bold">
                {Math.round(r.rating)}
                {r.games > 0 && r.rd > PROVISIONAL_RD && <span className="ml-0.5 cursor-help text-gold-500" title="Provisional: this Elo is still settling and moves faster while the system learns your level" aria-label="Provisional rating">?</span>}
              </p>
              <p className="text-xs text-ink-400">{r.games > 0 ? `peak ${Math.round(r.peak)}` : 'Unrated'}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm text-ink-500 dark:text-ink-300">
          {total.g} rated games · {total.w}W {total.l}L {total.d}D · {total.g ? Math.round((total.w / total.g) * 100) : 0}% wins{best ? ` · highest Elo ${Math.round(best)}` : ''}
        </p>
      </section>

      <section className="card" aria-label="Achievements">
        <h2 className="font-display text-lg font-bold">Achievements</h2>
        {ach.length === 0 ? <p className="mt-2 text-sm text-ink-500 dark:text-ink-300">No achievements yet.</p> : (
          <ul className="mt-3 flex flex-wrap gap-2">
            {ach.map((a) => <li key={a.achievement_id} title={a.achievements?.description} className="rounded-full bg-gold-300/30 px-3 py-1 text-sm font-semibold text-gold-600 dark:text-gold-400">{a.achievements?.title ?? a.achievement_id}</li>)}
          </ul>
        )}
      </section>

      <section className="card" aria-label="Recent games">
        <h2 className="font-display text-lg font-bold">Recent public games</h2>
        {games.length === 0 ? <p className="mt-2 text-sm text-ink-500 dark:text-ink-300">No public games yet.</p> : (
          <ul className="mt-2 divide-y divide-ink-100 dark:divide-ink-800">
            {games.map((g) => (
              <li key={g.id}><Link to={`/game/${g.id}`} className="flex justify-between py-2.5 text-sm hover:text-gold-600">
                <span className="font-semibold">{g.white?.username ?? '?'} vs {g.black?.username ?? '?'}</span>
                <span className="text-xs capitalize text-ink-400">{g.time_kind} · {g.result === 'draw' ? 'draw' : g.result ? `${g.result} won` : ''}</span></Link></li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
