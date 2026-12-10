import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Board } from '../components/Board'
import { useAuth } from '../lib/auth'
import { backendConfigured, supabase } from '../lib/supabase'

interface ProfileRow {
  username: string
  xp: number
  level: number
  streak_days: number
  best_streak: number
  created_at: string
}
interface RatingRow {
  kind: 'bullet' | 'blitz' | 'rapid' | 'classical' | 'puzzle'
  rating: number
  games: number
  wins: number
  losses: number
  draws: number
}
interface GameRow {
  id: string
  white_id: string | null
  black_id: string | null
  result: 'white' | 'black' | 'draw' | null
  time_kind: string
  ended_at: string | null
  white: { username: string } | null
  black: { username: string } | null
}
interface DashboardData {
  profile: ProfileRow | null
  ratings: RatingRow[]
  games: GameRow[]
  friendGames: GameRow[]
  hasFriends: boolean
  daily: { id: string; rating: number; themes: string[] } | null
}

const GAME_SELECT =
  'id,white_id,black_id,result,time_kind,ended_at,white:profiles!games_white_id_fkey(username),black:profiles!games_black_id_fkey(username)'

async function loadDashboard(userId: string): Promise<DashboardData> {
  if (!supabase) throw new Error('Backend not configured')

  const [profile, ratings, games, friendships, daily] = await Promise.all([
    supabase.from('profiles').select('username,xp,level,streak_days,best_streak,created_at').eq('id', userId).maybeSingle(),
    supabase.from('ratings').select('kind,rating,games,wins,losses,draws').eq('user_id', userId),
    supabase
      .from('games')
      .select(GAME_SELECT)
      .eq('status', 'finished')
      .or(`white_id.eq.${userId},black_id.eq.${userId}`)
      .order('ended_at', { ascending: false })
      .limit(10),
    supabase.from('friendships').select('user_a,user_b').or(`user_a.eq.${userId},user_b.eq.${userId}`),
    supabase.rpc('daily_puzzle'),
  ])
  for (const r of [profile, ratings, games, friendships]) if (r.error) throw new Error(r.error.message)

  const friendIds = (friendships.data ?? []).map((f) => (f.user_a === userId ? f.user_b : f.user_a) as string)
  let friendGames: GameRow[] = []
  if (friendIds.length > 0) {
    const list = friendIds.join(',')
    const res = await supabase
      .from('games')
      .select(GAME_SELECT)
      .eq('status', 'finished')
      .eq('is_public', true)
      .or(`white_id.in.(${list}),black_id.in.(${list})`)
      .order('ended_at', { ascending: false })
      .limit(5)
    if (res.error) throw new Error(res.error.message)
    friendGames = res.data as unknown as GameRow[]
  }

  return {
    profile: profile.data as ProfileRow | null,
    ratings: (ratings.data ?? []) as RatingRow[],
    games: games.data as unknown as GameRow[],
    friendGames,
    hasFriends: friendIds.length > 0,
    daily: daily.error ? null : (daily.data as DashboardData['daily']),
  }
}

function resultFor(g: GameRow, me: string): 'Won' | 'Lost' | 'Draw' | '—' {
  if (g.result === 'draw') return 'Draw'
  if (!g.result) return '—'
  const iWasWhite = g.white_id === me
  return (g.result === 'white') === iWasWhite ? 'Won' : 'Lost'
}

function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-ink-200 px-4 py-6 text-center dark:border-ink-700">
      <p className="text-sm font-semibold">{title}</p>
      {children && <div className="mt-1 text-sm text-ink-500 dark:text-ink-300">{children}</div>}
    </div>
  )
}

function Guest() {
  return (
    <div className="space-y-10">
      <section className="fade-up grid items-center gap-8 pt-4 md:grid-cols-[1.2fr_1fr]">
        <div className="space-y-5">
          <span className="inline-flex items-center gap-2 rounded-full bg-gold-300/30 px-3 py-1 text-xs font-bold uppercase tracking-widest text-gold-600 dark:text-gold-400">
            Chess, done properly
          </span>
          <h1 className="font-display text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
            Play. Learn. <span className="text-gold-500">Checkmate.</span>
          </h1>
          <p className="max-w-lg text-lg text-ink-500 dark:text-ink-300">
            A chess platform with a full rules engine, real clocks, and server-verified results and ratings.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link to="/online" className="btn-primary !px-6 !py-3 text-base">
              Play now
            </Link>
            <Link to="/login" className="btn-secondary !px-6 !py-3 text-base">
              Create account
            </Link>
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium text-ink-500 dark:text-ink-300">
            <li>✓ Free to play</li>
            <li>✓ Real Stockfish engine</li>
            <li>✓ No account needed to start</li>
          </ul>
        </div>
        <div className="relative mx-auto w-full max-w-[420px]" aria-label="Example position from the Italian Game">
          <div aria-hidden className="absolute -inset-8 -z-10 rounded-full bg-gold-400/25 blur-3xl dark:bg-gold-500/15" />
          <Board
            fen="r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R b KQkq - 0 5"
            orientation="w"
            movableColor={null}
            onMove={() => undefined}
            lastMove={{ from: 'd2', to: 'd3' }}
          />
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3" aria-label="What you can do">
        <div className="card">
          <h2 className="font-display text-lg font-bold">Play on this device</h2>
          <p className="mt-1 text-sm text-ink-500 dark:text-ink-300">
            Full rules: castling, en passant, promotion, repetition and the fifty-move rule. Bullet to classical clocks, draw offers, takebacks.
          </p>
          <Link to="/play" className="mt-3 inline-block text-sm font-semibold text-gold-600 dark:text-gold-400">
            Start a game →
          </Link>
        </div>
        <div className="card">
          <h2 className="font-display text-lg font-bold">Online and ranked</h2>
          <p className="mt-1 text-sm text-ink-500 dark:text-ink-300">
            Accounts with Glicko-2 ratings per time control. Results and rating changes are decided by the server, never the browser.
          </p>
          <Link to="/login" className="mt-3 inline-block text-sm font-semibold text-gold-600 dark:text-gold-400">
            Sign up →
          </Link>
        </div>
        <div className="card">
          <h2 className="font-display text-lg font-bold">Your look, your board</h2>
          <p className="mt-1 text-sm text-ink-500 dark:text-ink-300">Light and dark mode, five board colour themes, piece styles, and toggleable sound effects.</p>
          <Link to="/settings" className="mt-3 inline-block text-sm font-semibold text-gold-600 dark:text-gold-400">
            Customise →
          </Link>
        </div>
      </section>
    </div>
  )
}

function Dashboard({ userId }: { userId: string }) {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    loadDashboard(userId)
      .then((d) => active && setData(d))
      .catch((e: Error) => active && setError(e.message))
    return () => {
      active = false
    }
  }, [userId])

  if (error) {
    return (
      <div className="card" role="alert">
        <h2 className="font-display text-lg font-bold">Couldn't load your dashboard</h2>
        <p className="mt-1 text-sm text-ink-500 dark:text-ink-300">{error}</p>
        <p className="mt-2 text-xs text-ink-400">If you just set up the project, make sure the database migration in supabase/migrations has been applied.</p>
      </div>
    )
  }
  if (!data) {
    return (
      <div className="flex justify-center py-24">
        <span className="spinner !h-8 !w-8" aria-label="Loading dashboard" />
      </div>
    )
  }

  const timeRatings = data.ratings.filter((r) => r.kind !== 'puzzle')
  const puzzle = data.ratings.find((r) => r.kind === 'puzzle')
  const totals = timeRatings.reduce(
    (a, r) => ({ games: a.games + r.games, wins: a.wins + r.wins, losses: a.losses + r.losses, draws: a.draws + r.draws }),
    { games: 0, wins: 0, losses: 0, draws: 0 },
  )
  const winPct = totals.games > 0 ? Math.round((totals.wins / totals.games) * 100) : null
  const opponents = [
    ...new Map(
      data.games
        .map((g) => (g.white_id === userId ? { id: g.black_id, name: g.black?.username } : { id: g.white_id, name: g.white?.username }))
        .filter((o): o is { id: string; name: string } => Boolean(o.id && o.name))
        .map((o) => [o.id, o]),
    ).values(),
  ].slice(0, 6)

  return (
    <div className="space-y-6">
      <div className="fade-up flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-ink-500 dark:text-ink-300">Welcome back</p>
          <h1 className="font-display text-3xl font-bold">{data.profile?.username ?? 'Player'}</h1>
        </div>
        <div className="flex gap-3 text-sm">
          <span className="rounded-xl bg-ink-100 px-3 py-2 font-semibold dark:bg-ink-800">Level {data.profile?.level ?? 1}</span>
          <span className="rounded-xl bg-ink-100 px-3 py-2 font-semibold dark:bg-ink-800">{data.profile?.xp ?? 0} XP</span>
          <span className="rounded-xl bg-gold-300/30 px-3 py-2 font-semibold text-gold-600 dark:text-gold-400">
            {data.profile?.streak_days ?? 0} day streak
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Link to="/online" className="btn-primary !flex-col !py-5 text-base">
          <span className="text-2xl">♞</span>Play chess
        </Link>
        <Link to="/computer" className="btn-secondary !flex-col !py-5 text-base">
          <span className="text-2xl">⚙</span>Play computer
        </Link>
        <Link to="/puzzles" className="btn-secondary !flex-col !py-5 text-base">
          <span className="text-2xl">✦</span>Puzzles
        </Link>
        <Link to="/learn" className="btn-secondary !flex-col !py-5 text-base">
          <span className="text-2xl">♗</span>Lessons
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card lg:col-span-2" aria-label="Ratings">
          <h2 className="font-display text-lg font-bold">Ratings</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[...timeRatings, ...(puzzle ? [puzzle] : [])].map((r) => (
              <div key={r.kind} className="rounded-xl bg-ink-50 p-3 dark:bg-ink-800">
                <p className="text-xs font-semibold capitalize text-ink-400">{r.kind}</p>
                <p className="font-display text-2xl font-bold">{r.games > 0 ? Math.round(r.rating) : '—'}</p>
                <p className="text-xs text-ink-400">{r.games > 0 ? `${r.games} games` : 'Unrated'}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-4 gap-3 text-center">
            {[
              ['Played', totals.games],
              ['Won', totals.wins],
              ['Lost', totals.losses],
              ['Drawn', totals.draws],
            ].map(([label, value]) => (
              <div key={label as string}>
                <p className="font-display text-xl font-bold">{value}</p>
                <p className="text-xs text-ink-400">{label}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-center text-xs text-ink-400">Win rate: {winPct === null ? 'no games yet' : `${winPct}%`}</p>
        </section>

        <section className="card" aria-label="Daily challenge">
          <h2 className="font-display text-lg font-bold">Daily challenge</h2>
          {data.daily ? (
            <div className="mt-3 space-y-2">
              <p className="text-sm">
                Today's puzzle is rated <strong>{data.daily.rating}</strong>.
              </p>
              <p className="text-xs text-ink-400">{data.daily.themes.slice(0, 3).join(' · ')}</p>
              <Link to="/puzzles?daily=1" className="btn-primary w-full">
                Solve it
              </Link>
            </div>
          ) : (
            <div className="mt-3">
              <Empty title="No daily puzzle yet">A puzzle appears here once the puzzle database has been imported.</Empty>
            </div>
          )}
        </section>

        <section className="card lg:col-span-2" aria-label="Game history">
          <h2 className="font-display text-lg font-bold">Recent games</h2>
          {data.games.length === 0 ? (
            <div className="mt-3">
              <Empty title="No finished games yet">
                <Link to="/online" className="font-semibold text-gold-600 dark:text-gold-400">
                  Play your first game
                </Link>
              </Empty>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-ink-100 dark:divide-ink-800">
              {data.games.map((g) => {
                const res = resultFor(g, userId)
                const opp = g.white_id === userId ? g.black?.username : g.white?.username
                return (
                  <li key={g.id} className="flex items-center justify-between py-2.5 text-sm">
                    <span>
                      <span className="font-semibold">vs {opp ?? 'Unknown'}</span>
                      <span className="ml-2 text-xs capitalize text-ink-400">{g.time_kind}</span>
                    </span>
                    <span className={`font-semibold ${res === 'Won' ? 'text-mint-600' : res === 'Lost' ? 'text-red-500' : 'text-ink-400'}`}>{res}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="card" aria-label="Recent opponents">
          <h2 className="font-display text-lg font-bold">Recent opponents</h2>
          {opponents.length === 0 ? (
            <div className="mt-3">
              <Empty title="Nobody yet">Opponents you play will show up here.</Empty>
            </div>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-2">
              {opponents.map((o) => (
                <li key={o.id} className="rounded-full bg-ink-100 px-3 py-1 text-sm font-medium dark:bg-ink-800">
                  {o.name}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card lg:col-span-2" aria-label="Friends activity">
          <h2 className="font-display text-lg font-bold">Friends activity</h2>
          {!data.hasFriends ? (
            <div className="mt-3">
              <Empty title="No friends added yet">
                <Link to="/friends" className="font-semibold text-gold-600 dark:text-gold-400">
                  Find friends
                </Link>
              </Empty>
            </div>
          ) : data.friendGames.length === 0 ? (
            <div className="mt-3">
              <Empty title="Quiet lately">Your friends' public games will appear here.</Empty>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-ink-100 text-sm dark:divide-ink-800">
              {data.friendGames.map((g) => (
                <li key={g.id} className="py-2.5">
                  <span className="font-semibold">{g.white?.username ?? '?'}</span> vs <span className="font-semibold">{g.black?.username ?? '?'}</span>
                  <span className="ml-2 text-xs capitalize text-ink-400">{g.time_kind}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" aria-label="Recommended">
          <h2 className="font-display text-lg font-bold">Recommended</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {totals.games === 0 && (
              <li>
                <Link to="/online" className="font-semibold text-gold-600 dark:text-gold-400">
                  Play your first game →
                </Link>
              </li>
            )}
            <li>
              <Link to="/puzzles" className="font-semibold text-gold-600 dark:text-gold-400">
                Sharpen tactics with puzzles →
              </Link>
            </li>
            <li>
              <Link to="/learn" className="font-semibold text-gold-600 dark:text-gold-400">
                Learn the opening principles →
              </Link>
            </li>
          </ul>
        </section>
      </div>
    </div>
  )
}

export default function Home() {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <span className="spinner !h-8 !w-8" aria-label="Loading" />
      </div>
    )
  }
  if (user && backendConfigured) return <Dashboard userId={user.id} />
  return <Guest />
}
