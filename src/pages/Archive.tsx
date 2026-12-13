import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Gate } from '../components/Gate'
import { friendlyError, rpc } from '../lib/online'
import { supabase } from '../lib/supabase'
import { describeTimeControl } from '../../shared/timeControl.ts'

interface Row {
  id: string
  ended_at: string
  time_kind: string
  base_seconds: number
  increment_seconds: number
  rated: boolean
  ply: number
  end_reason: string
  my_color: 'white' | 'black'
  outcome: 'win' | 'loss' | 'draw'
  opponent: string | null
  bookmarked: boolean
  note: string | null
}

const PAGE = 25
const OUTCOME_STYLE = { win: 'text-mint-600', loss: 'text-red-500', draw: 'text-ink-400' } as const

function ArchiveInner() {
  const [outcome, setOutcome] = useState('')
  const [color, setColor] = useState('')
  const [kind, setKind] = useState('')
  const [opponent, setOpponent] = useState('')
  const [bookmarked, setBookmarked] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const data = await rpc<Row[]>('search_my_games', {
        p_outcome: outcome || null, p_color: color || null, p_kind: kind || null, p_opponent: opponent.trim() || null,
        p_bookmarked: bookmarked, p_from: from || null, p_to: to || null, p_limit: PAGE + 1, p_offset: page * PAGE,
      })
      setRows(data)
    } catch (e) {
      setError(friendlyError((e as Error).message))
      setRows([])
    }
  }, [outcome, color, kind, opponent, bookmarked, from, to, page])

  // debounce typing in the opponent box; other filters apply immediately
  useEffect(() => {
    const t = window.setTimeout(() => void load(), 250)
    return () => window.clearTimeout(t)
  }, [load])

  const toggle = async (r: Row) => {
    if (!supabase) return
    const { data: u } = await supabase.auth.getUser()
    const uid = u.user?.id
    if (!uid) return
    const res = r.bookmarked
      ? await supabase.from('game_bookmarks').delete().eq('game_id', r.id).eq('user_id', uid)
      : await supabase.from('game_bookmarks').insert({ game_id: r.id, user_id: uid })
    if (res.error) setError(friendlyError(res.error.message))
    void load()
  }

  const visible = rows?.slice(0, PAGE) ?? []
  const hasMore = (rows?.length ?? 0) > PAGE
  const sel = 'input !w-auto !py-1.5'

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="font-display text-3xl font-bold">Game archive</h1>
      <div className="card flex flex-wrap items-end gap-3">
        <label className="text-xs font-semibold">Result
          <select className={`${sel} mt-1 block`} value={outcome} onChange={(e) => { setOutcome(e.target.value); setPage(0) }}>
            <option value="">Any</option><option value="win">Wins</option><option value="loss">Losses</option><option value="draw">Draws</option>
          </select>
        </label>
        <label className="text-xs font-semibold">Colour
          <select className={`${sel} mt-1 block`} value={color} onChange={(e) => { setColor(e.target.value); setPage(0) }}>
            <option value="">Any</option><option value="white">White</option><option value="black">Black</option>
          </select>
        </label>
        <label className="text-xs font-semibold">Time control
          <select className={`${sel} mt-1 block`} value={kind} onChange={(e) => { setKind(e.target.value); setPage(0) }}>
            <option value="">Any</option><option value="bullet">Bullet</option><option value="blitz">Blitz</option><option value="rapid">Rapid</option><option value="classical">Classical</option>
          </select>
        </label>
        <label className="text-xs font-semibold">Opponent
          <input className={`${sel} mt-1 block`} value={opponent} placeholder="username" maxLength={20} onChange={(e) => { setOpponent(e.target.value); setPage(0) }} />
        </label>
        <label className="text-xs font-semibold">From
          <input type="date" className={`${sel} mt-1 block`} value={from} onChange={(e) => { setFrom(e.target.value); setPage(0) }} />
        </label>
        <label className="text-xs font-semibold">To
          <input type="date" className={`${sel} mt-1 block`} value={to} onChange={(e) => { setTo(e.target.value); setPage(0) }} />
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm font-semibold">
          <input type="checkbox" className="h-4 w-4 accent-[#f2ad1c]" checked={bookmarked} onChange={(e) => { setBookmarked(e.target.checked); setPage(0) }} /> Bookmarked only
        </label>
      </div>

      {error && <p role="alert" className="card !border-red-500/40 text-sm font-medium text-red-500">{error}</p>}
      <div className="card !p-0 overflow-hidden">
        {rows === null ? (
          <div className="flex justify-center py-10"><span className="spinner" aria-label="Loading games" /></div>
        ) : visible.length === 0 ? (
          <p className="p-8 text-center text-sm text-ink-500 dark:text-ink-300">No finished games match these filters.</p>
        ) : (
          <ul>
            {visible.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 border-b border-ink-200/70 px-4 py-3 last:border-0 dark:border-white/[.07]">
                <span className={`w-12 text-sm font-bold uppercase ${OUTCOME_STYLE[r.outcome]}`}>{r.outcome}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">
                    vs {r.opponent ?? 'a deleted account'} <span className="font-normal text-ink-400">as {r.my_color}</span>
                  </p>
                  <p className="text-xs text-ink-400">
                    {new Date(r.ended_at).toLocaleDateString()} · {describeTimeControl({ baseSeconds: r.base_seconds, incrementSeconds: r.increment_seconds })} · {r.time_kind} · {r.rated ? 'rated' : 'casual'} · {Math.ceil(r.ply / 2)} moves · {r.end_reason.replace(/_/g, ' ')}
                  </p>
                </div>
                <button className="btn-secondary !px-2.5 !py-1" onClick={() => toggle(r)} aria-pressed={r.bookmarked} aria-label={r.bookmarked ? 'Remove bookmark' : 'Bookmark'}>
                  {r.bookmarked ? '★' : '☆'}
                </button>
                <Link to={`/game/${r.id}`} className="btn-secondary !px-3 !py-1">View</Link>
                <Link to={`/analysis?game=${r.id}`} className="btn-secondary !px-3 !py-1">Analyse</Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex justify-between">
        <button className="btn-secondary" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>Newer</button>
        <button className="btn-secondary" disabled={!hasMore} onClick={() => setPage((p) => p + 1)}>Older</button>
      </div>
    </div>
  )
}

export default function Archive() {
  return <Gate title="Game archive"><ArchiveInner /></Gate>
}
