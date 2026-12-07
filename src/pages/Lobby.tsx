import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { cancelSeek, createGame, findMatch, friendlyError, joinGame, pollMatch } from '../lib/online'
import { backendConfigured, supabase } from '../lib/supabase'
import { PRESETS, classifyTimeControl, describeTimeControl, type TimeControl } from '../../shared/timeControl.ts'

interface LiveGame {
  id: string
  time_kind: string
  base_seconds: number
  increment_seconds: number
  ply: number
  white: { username: string } | null
  black: { username: string } | null
}

function TcPicker({ value, onChange }: { value: TimeControl; onChange: (tc: TimeControl) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Time control">
      {PRESETS.map((p) => {
        const on = p.tc.baseSeconds === value.baseSeconds && p.tc.incrementSeconds === value.incrementSeconds
        return (
          <button key={p.label} className={on ? 'btn-primary' : 'btn-secondary'} onClick={() => onChange(p.tc)} aria-pressed={on}>
            {p.label}
          </button>
        )
      })}
    </div>
  )
}

export default function Lobby() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [quickTc, setQuickTc] = useState<TimeControl>({ baseSeconds: 300, incrementSeconds: 0 })
  const [quickRated, setQuickRated] = useState(true)
  const [searching, setSearching] = useState(false)
  const [waited, setWaited] = useState(0)
  const [createTc, setCreateTc] = useState<TimeControl>({ baseSeconds: 600, incrementSeconds: 0 })
  const [color, setColor] = useState<'random' | 'white' | 'black'>('random')
  const [createRated, setCreateRated] = useState(false)
  const [isPublic, setIsPublic] = useState(false)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [live, setLive] = useState<LiveGame[]>([])
  const searchingRef = useRef(false)

  // stop searching if the player leaves the page
  useEffect(() => () => { if (searchingRef.current) void cancelSeek().catch(() => undefined) }, [])

  // keep the live-games list fresh
  useEffect(() => {
    if (!supabase) return
    let active = true
    const load = async () => {
      const { data } = await supabase!
        .from('games')
        .select('id,time_kind,base_seconds,increment_seconds,ply,white:profiles!games_white_id_fkey(username),black:profiles!games_black_id_fkey(username)')
        .eq('status', 'active').eq('is_public', true).order('started_at', { ascending: false }).limit(10)
      if (active && data) setLive(data as unknown as LiveGame[])
    }
    void load()
    const t = window.setInterval(load, 10_000)
    return () => { active = false; window.clearInterval(t) }
  }, [])

  // poll for a match while searching
  useEffect(() => {
    if (!searching) return
    const started = Date.now()
    const t = window.setInterval(async () => {
      setWaited(Math.floor((Date.now() - started) / 1000))
      try {
        const g = await pollMatch()
        if (g) { searchingRef.current = false; setSearching(false); navigate(`/game/${g.id}`) }
      } catch (e) {
        setError(friendlyError((e as Error).message))
      }
    }, 2000)
    return () => window.clearInterval(t)
  }, [searching, navigate])

  if (!backendConfigured) {
    return (
      <div className="card mx-auto max-w-md text-center">
        <h1 className="font-display text-2xl font-bold">Online play is off</h1>
        <p className="mt-2 text-sm text-ink-500 dark:text-ink-300">Connect a Supabase project (see the README) to play other people.</p>
        <Link to="/play" className="btn-primary mt-4">Play on this device</Link>
      </div>
    )
  }
  if (loading) return <div className="flex justify-center py-24"><span className="spinner !h-8 !w-8" /></div>
  if (!user) {
    return (
      <div className="card mx-auto max-w-md space-y-3 text-center">
        <h1 className="font-display text-2xl font-bold">Sign in to play online</h1>
        <p className="text-sm text-ink-500 dark:text-ink-300">Online games, ratings and friends need an account. You can still play on this device as a guest.</p>
        <div className="flex justify-center gap-2">
          <Link to="/login" className="btn-primary">Sign in</Link>
          <Link to="/play" className="btn-secondary">Play as guest</Link>
        </div>
      </div>
    )
  }

  const guard = async (fn: () => Promise<void>) => {
    setError(null)
    try { await fn() } catch (e) { setError(friendlyError((e as Error).message)) }
  }

  const startSearch = () => guard(async () => {
    const g = await findMatch(quickTc.baseSeconds, quickTc.incrementSeconds, quickRated)
    if (g) { navigate(`/game/${g.id}`); return }
    searchingRef.current = true
    setWaited(0)
    setSearching(true)
  })
  const stopSearch = () => guard(async () => { searchingRef.current = false; setSearching(false); await cancelSeek() })

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <h1 className="font-display text-3xl font-bold">Play online</h1>
      {error && <p role="alert" className="card !border-red-500/40 text-sm font-medium text-red-500">{error}</p>}

      <div className="grid gap-6 md:grid-cols-2">
        <section className="card space-y-4" aria-label="Quick match">
          <h2 className="font-display text-lg font-bold">Quick match</h2>
          {searching ? (
            <div className="space-y-3 text-center">
              <span className="spinner !h-8 !w-8" aria-label="Searching" />
              <p className="text-sm">Looking for a {describeTimeControl(quickTc)} {quickRated ? 'rated' : 'casual'} opponent… {waited}s</p>
              {quickRated && <p className="text-xs text-ink-400">The rating range widens the longer you wait.</p>}
              <button className="btn-secondary" onClick={stopSearch}>Cancel</button>
            </div>
          ) : (
            <>
              <TcPicker value={quickTc} onChange={setQuickTc} />
              <p className="text-xs text-ink-400">{classifyTimeControl(quickTc)} rating</p>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={quickRated} onChange={(e) => setQuickRated(e.target.checked)} /> Rated</label>
              <button className="btn-primary w-full" onClick={startSearch}>Find an opponent</button>
            </>
          )}
        </section>

        <section className="card space-y-4" aria-label="Private game">
          <h2 className="font-display text-lg font-bold">Play a friend</h2>
          <TcPicker value={createTc} onChange={setCreateTc} />
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <label className="flex items-center gap-2">Colour
              <select className="input !w-auto !py-1.5" value={color} onChange={(e) => setColor(e.target.value as typeof color)}>
                <option value="random">Random</option><option value="white">White</option><option value="black">Black</option>
              </select>
            </label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={createRated} onChange={(e) => setCreateRated(e.target.checked)} /> Rated</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} /> Let others watch</label>
          </div>
          <button className="btn-primary w-full" onClick={() => guard(async () => {
            const g = await createGame(createTc.baseSeconds, createTc.incrementSeconds, createRated, color, isPublic)
            navigate(`/game/${g.id}`)
          })}>Create game and get a code</button>

          <form className="flex gap-2 border-t border-ink-100 pt-4 dark:border-ink-800" onSubmit={(e) => {
            e.preventDefault()
            void guard(async () => { const g = await joinGame(code); navigate(`/game/${g.id}`) })
          }}>
            <label className="sr-only" htmlFor="cm-code">Room code</label>
            <input id="cm-code" className="input font-mono uppercase tracking-widest" placeholder="ROOM CODE" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <button className="btn-secondary" disabled={code.length !== 6}>Join</button>
          </form>
        </section>
      </div>

      <section className="card" aria-label="Live games">
        <h2 className="font-display text-lg font-bold">Watch live games</h2>
        {live.length === 0 ? (
          <p className="mt-2 text-sm text-ink-500 dark:text-ink-300">No public games right now. Quick-match games appear here.</p>
        ) : (
          <ul className="mt-2 divide-y divide-ink-100 dark:divide-ink-800">
            {live.map((g) => (
              <li key={g.id}>
                <Link to={`/game/${g.id}`} className="flex items-center justify-between py-2.5 text-sm hover:text-gold-600">
                  <span className="font-semibold">{g.white?.username ?? '?'} vs {g.black?.username ?? '?'}</span>
                  <span className="text-xs text-ink-400">{describeTimeControl({ baseSeconds: g.base_seconds, incrementSeconds: g.increment_seconds })} · move {Math.ceil(g.ply / 2)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
