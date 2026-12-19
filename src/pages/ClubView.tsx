import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { friendlyError, rpc } from '../lib/online'
import { supabase } from '../lib/supabase'
import type { Club } from './Clubs'

interface Standing {
  user_id: string
  username: string
  rating: number
  games: number
  is_owner: boolean
  joined_at: string
}

export default function ClubView() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [club, setClub] = useState<Club | null | undefined>(undefined)
  const [rows, setRows] = useState<Standing[]>([])
  const [admin, setAdmin] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!supabase) return setClub(null)
    const [c, s] = await Promise.all([
      supabase.from('clubs').select('*').eq('id', id).maybeSingle(),
      supabase.rpc('club_standings', { p_club: id }),
    ])
    if (c.error) {
      setError(c.error.message)
      setClub(null)
      return
    }
    setClub((c.data as Club | null) ?? null)
    setRows((s.data ?? []) as Standing[])
  }, [id])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!supabase || !user) return setAdmin(false)
    void supabase.rpc('is_admin').then(({ data }: { data: unknown }) => setAdmin(data === true))
  }, [user])

  const act = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      if (after) after()
      else await load()
    } catch (e) {
      setError(friendlyError((e as Error).message))
    } finally {
      setBusy(false)
    }
  }

  if (club === undefined) return <div className="flex justify-center py-24"><span className="spinner !h-8 !w-8" /></div>
  if (club === null) return <div className="card mx-auto max-w-md space-y-3 text-center"><h1 className="font-display text-2xl font-bold">Club not found</h1><p className="text-sm">It may have been deleted.</p><Link to="/clubs" className="btn-primary">All clubs</Link></div>

  const isMember = rows.some((r) => r.user_id === user?.id)
  const isOwner = club.owner_id === user?.id
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to="/clubs" className="text-xs font-semibold text-ink-400 hover:text-gold-600">← All clubs</Link>
          <h1 className="font-display text-3xl font-bold" data-club-name>{club.name}</h1>
          {club.description && <p className="mt-1 text-sm text-ink-500 dark:text-ink-300">{club.description}</p>}
          <p className="mt-1 text-xs text-ink-400">{rows.length} member{rows.length === 1 ? '' : 's'} · created {new Date(club.created_at).toLocaleDateString()}</p>
        </div>
        <div className="flex gap-2">
          {user && !isMember && <button className="btn-primary" disabled={busy} onClick={() => act(() => rpc('join_club', { p_club: id }))}>Join club</button>}
          {user && isMember && !isOwner && <button className="btn-secondary" disabled={busy} onClick={() => act(() => rpc('leave_club', { p_club: id }))}>Leave club</button>}
          {(isOwner || admin) && (
            <button className="btn-danger" disabled={busy} onClick={() => { if (window.confirm(`Delete ${club.name}? This removes it for everyone.`)) void act(() => rpc('delete_club', { p_club: id }), () => navigate('/clubs')) }}>Delete club</button>
          )}
        </div>
      </div>
      {!user && <p className="card text-sm"><Link to="/login" className="font-semibold text-grass-600 underline">Sign in</Link> to join this club.</p>}
      {error && <p role="alert" className="card !border-red-500/40 text-sm font-medium text-red-500">{error}</p>}

      <section className="card !p-0 overflow-hidden" aria-label="Member leaderboard">
        <h2 className="px-4 pt-4 font-display text-lg font-bold">Member leaderboard</h2>
        <p className="px-4 pb-2 text-xs text-ink-400">Ranked by rapid Elo. Members with no rapid games show the starting value.</p>
        <table className="w-full text-sm">
          <thead className="bg-ink-100/70 text-left text-xs text-ink-500 dark:bg-white/5 dark:text-ink-300">
            <tr><th className="w-12 px-4 py-2">#</th><th className="py-2">Player</th><th className="py-2 text-right">Rapid Elo</th><th className="px-4 py-2 text-right">Games</th><th className="w-16 px-2" /></tr>
          </thead>
          <tbody data-club-members>
            {rows.map((r, i) => (
              <tr key={r.user_id} className="border-t border-ink-100 dark:border-white/10">
                <td className="px-4 py-2 tabular text-ink-400">{i + 1}</td>
                <td className="py-2 font-semibold"><Link to={`/u/${r.username}`} className="hover:text-gold-600">{r.username}</Link>{r.is_owner && <span className="ml-2 rounded-full bg-gold-400/20 px-2 py-0.5 text-[10px] font-bold text-gold-600 dark:text-gold-400">OWNER</span>}</td>
                <td className="py-2 text-right tabular">{Math.round(r.rating)}</td>
                <td className="px-4 py-2 text-right tabular text-ink-400">{r.games}</td>
                <td className="px-2 text-right">
                  {isOwner && !r.is_owner && (
                    <button className="text-xs font-semibold text-red-500 hover:underline" disabled={busy} onClick={() => { if (window.confirm(`Remove ${r.username} from the club?`)) void act(() => rpc('remove_club_member', { p_club: id, p_user: r.user_id })) }}>Remove</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
