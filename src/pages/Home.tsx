import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Board } from '../components/Board'
import { Icon, type IconName } from '../components/Icon'
import { SKILL_OPTIONS } from '../lib/skill'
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

const FEATURES: { to: string; icon: IconName; title: string; text: string }[] = [
  { to: '/online', icon: 'play', title: 'Play online', text: 'Bullet to classical with a real clock. Results and Elo changes are decided by the server, never your browser.' },
  { to: '/computer', icon: 'cpu', title: 'Play the computer', text: 'Six levels of the real Stockfish engine, running privately in your browser. From gentle to maximum strength.' },
  { to: '/puzzles', icon: 'bulb', title: 'Train with puzzles', text: 'Thousands of verified puzzles with their own Elo, themes, hints and a new daily challenge.' },
  { to: '/learn', icon: 'book', title: 'Learn the game', text: 'Step-by-step lessons from how the pieces move to checkmate patterns and endgames.' },
  { to: '/analysis', icon: 'search', title: 'Analyse your games', text: 'Review any game with the engine: best moves and evaluations straight from Stockfish, nothing invented.' },
  { to: '/clock', icon: 'clock', title: 'Over-the-board clock', text: 'A professional tap clock for real boards: increments, delay, handicap times, upside-down mode.' },
]

function Guest() {
  return (
    <div className="space-y-16 pb-4">
      <section className="fade-up relative overflow-hidden rounded-3xl bg-ink-950 ring-1 ring-white/10 px-6 py-10 text-white shadow-lift sm:px-10 md:py-14">
        <div aria-hidden className="hero-grid absolute inset-0" />
        <div aria-hidden className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-gold-500/25 blur-3xl" />
        <div aria-hidden className="absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-mint-500/15 blur-3xl" />
        <div className="relative grid items-center gap-10 md:grid-cols-[1.15fr_1fr]">
          <div className="space-y-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-gold-300">
              <span className="h-1.5 w-1.5 rounded-full bg-mint-400" /> Free to play · no account needed to start
            </span>
            <h1 className="font-display text-5xl font-bold leading-[1.05] tracking-tight sm:text-6xl">
              Play chess.
              <br />
              <span className="bg-gradient-to-r from-gold-300 via-gold-400 to-gold-500 bg-clip-text text-transparent">Get better.</span>
            </h1>
            <p className="max-w-lg text-lg leading-relaxed text-ink-200">
              Online games with fair Elo, six levels of Stockfish, puzzles, lessons and analysis. Everything you need to enjoy chess and improve at it.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link to="/online" className="btn-primary !px-7 !py-3.5 text-base">
                Play now <Icon name="arrow" size={18} />
              </Link>
              <Link
                to="/login?mode=signup"
                className="btn !px-7 !py-3.5 border border-white/15 bg-white/5 text-base text-white hover:bg-white/10"
              >
                Create account
              </Link>
            </div>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 pt-1 text-sm font-medium text-ink-200">
              {['Real Stockfish engine', 'Server-verified Elo', 'Light and dark mode'].map((x) => (
                <li key={x} className="flex items-center gap-1.5">
                  <Icon name="check" size={16} className="text-mint-400" /> {x}
                </li>
              ))}
            </ul>
          </div>
          <div className="relative mx-auto w-full max-w-[440px]" aria-label="Example position from the Italian Game">
            <div aria-hidden className="absolute -inset-3 rounded-[28px] bg-gradient-to-br from-gold-400/30 via-transparent to-mint-400/20 blur-xl" />
            <div className="relative rotate-1 transition duration-500 hover:rotate-0">
              <Board
                fen="r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R b KQkq - 0 5"
                orientation="w"
                movableColor={null}
                onMove={() => undefined}
                lastMove={{ from: 'd2', to: 'd3' }}
              />
            </div>
          </div>
        </div>
      </section>

      <section aria-label="What you can do" className="space-y-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="eyebrow">Everything in one place</p>
          <h2 className="section-title mt-2">Play, practise and improve</h2>
          <p className="mt-3 text-ink-500 dark:text-ink-300">Whether you are learning how the pieces move or chasing a higher Elo, there is something here for you.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <Link key={f.to} to={f.to} className="card card-hover group block">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-gold-400/15 text-gold-600 ring-1 ring-gold-400/30 dark:text-gold-400">
                <Icon name={f.icon} size={22} />
              </span>
              <h3 className="mt-4 font-display text-lg font-bold">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-500 dark:text-ink-300">{f.text}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-gold-600 transition group-hover:gap-2 dark:text-gold-400">
                Open <Icon name="arrow" size={16} />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section aria-label="Starting Elo" className="grid items-center gap-8 rounded-3xl border border-ink-200/70 bg-white p-6 shadow-card dark:border-white/[.07] dark:bg-ink-900 sm:p-10 md:grid-cols-[1fr_1.2fr]">
        <div>
          <p className="eyebrow">Fair from the first game</p>
          <h2 className="section-title mt-2">Start at your own level</h2>
          <p className="mt-3 text-ink-500 dark:text-ink-300">
            Tell us how experienced you are when you sign up and we set your starting Elo to match. It then adjusts quickly after your first games, so you are matched
            with players your own strength.
          </p>
          <Link to="/login?mode=signup" className="btn-primary mt-6">
            Create a free account
          </Link>
        </div>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {SKILL_OPTIONS.map((o) => (
            <li key={o.id} className="rounded-2xl border border-ink-200/70 bg-ink-50 p-4 dark:border-white/[.07] dark:bg-ink-800/60">
              <p className="text-xs font-semibold text-ink-500 dark:text-ink-300">{o.label}</p>
              <p className="mt-1 font-display text-2xl font-bold">{o.rating}</p>
              <p className="text-xs text-ink-400">starting Elo</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-gold-400 to-gold-600 px-6 py-12 text-center text-ink-950 shadow-lift">
        <div aria-hidden className="hero-grid absolute inset-0 opacity-30" />
        <div className="relative mx-auto max-w-xl">
          <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Your next move is waiting</h2>
          <p className="mt-2 font-medium text-ink-900/80">Jump into a game in seconds. No sign-up needed to play the computer or a friend on the same device.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/online" className="btn !px-7 !py-3.5 bg-ink-950 text-base text-white hover:bg-ink-800">
              Play now
            </Link>
            <Link to="/computer" className="btn !px-7 !py-3.5 border border-ink-950/20 bg-white/30 text-base hover:bg-white/50">
              Try the computer
            </Link>
          </div>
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
        <section className="card lg:col-span-2" aria-label="Elo">
          <h2 className="font-display text-lg font-bold">Your Elo</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[...timeRatings, ...(puzzle ? [puzzle] : [])].map((r) => (
              <div key={r.kind} className="rounded-xl bg-ink-50 p-3 dark:bg-ink-800">
                <p className="text-xs font-semibold capitalize text-ink-400">{r.kind}</p>
                <p className="font-display text-2xl font-bold">{Math.round(r.rating)}</p>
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
                Today's puzzle Elo is <strong>{data.daily.rating}</strong>.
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
