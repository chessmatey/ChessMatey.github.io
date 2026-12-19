import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Board } from '../components/Board'
import { BotAvatar } from '../components/BotAvatar'
import { OperaDemo } from '../components/OperaDemo'
import { BOPPY, BOTS } from '../lib/bots/roster'
import { Icon, type IconName } from '../components/Icon'
import { SKILL_OPTIONS } from '../lib/skill'
import { useAuth } from '../lib/auth'
import { backendConfigured, supabase } from '../lib/supabase'
import { streakNotice } from '../lib/streak'

interface ProfileRow {
  username: string
  xp: number
  level: number
  streak_days: number
  best_streak: number
  last_active_on?: string | null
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
    supabase.from('profiles').select('username,xp,level,streak_days,best_streak,last_active_on,created_at').eq('id', userId).maybeSingle(),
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

const TIME_KINDS = ['Bullet', 'Blitz', 'Rapid', 'Classical']
const SHOWCASE_BOTS = BOTS.filter((_, i) => i % 2 === 0)

function Tile({ to, title, children, className = '', icon, tint }: { to: string; title: string; children: ReactNode; className?: string; icon: IconName; tint: string }) {
  return (
    <Link to={to} className={`group relative flex flex-col overflow-hidden rounded-2xl border border-ink-200/70 bg-white p-5 shadow-card transition duration-200 hover:border-grass-500/50 hover:shadow-lift dark:border-white/[.07] dark:bg-ink-900 ${className}`}>
      <div className="flex items-center gap-3">
        <span className={`grid h-10 w-10 place-items-center rounded-xl bg-ink-100 dark:bg-white/[.06] ${tint}`}>
          <Icon name={icon} size={21} />
        </span>
        <h3 className="font-display text-xl font-bold tracking-tight">{title}</h3>
        <Icon name="arrow" size={18} className="ml-auto text-ink-300 transition group-hover:translate-x-1 group-hover:text-grass-500" />
      </div>
      {children}
    </Link>
  )
}

function Guest() {
  return (
    <div className="space-y-20 pb-4">
      <section className="grid items-center gap-8 pt-2 md:grid-cols-[minmax(0,max(320px,min(600px,calc(100dvh-10rem))))_1fr] md:gap-14">
        <div className="mx-auto w-full max-w-[max(320px,min(600px,calc(100dvh-10rem)))]">
          <OperaDemo />
        </div>
        <div className="space-y-7 text-center max-md:order-first md:text-left">
          <h1 className="font-display text-5xl font-extrabold leading-[1.02] tracking-[-0.015em] sm:text-6xl lg:text-7xl">
            Play chess.
            <br />
            Get better.
          </h1>
          <p className="mx-auto max-w-md text-lg leading-relaxed text-ink-500 dark:text-ink-200 md:mx-0">
            Online games with an Elo the server keeps honest, 16 bots with their own habits, puzzles, lessons and a real engine to check your games. Free, nothing to install.
          </p>
          <div className="mx-auto grid max-w-md gap-3 md:mx-0">
            <Link to="/online" className="btn-primary !rounded-2xl !py-4 text-xl">
              Play now
            </Link>
            <Link to="/login?mode=signup" className="btn-secondary !rounded-2xl !py-3.5 text-base">
              Create a free account
            </Link>
          </div>
          <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm font-medium text-ink-500 dark:text-ink-300 md:justify-start">
            {['Stockfish engine', 'Server-verified Elo', 'No ads'].map((x) => (
              <li key={x} className="flex items-center gap-1.5">
                <Icon name="check" size={16} className="text-grass-500" /> {x}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-label="What you can do" className="space-y-6">
        <div className="max-w-2xl">
          <h2 className="section-title">Everything a chess player needs</h2>
          <p className="mt-2 text-ink-500 dark:text-ink-300">Learn how the pieces move, or chase a higher Elo. The same account follows you from phone to laptop.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-6">
          <Tile to="/computer" title="Play the computer" icon="cpu" tint="text-sky-400" className="md:col-span-4">
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-ink-500 dark:text-ink-300">
              Sixteen bots from Elo 250 to 2950, each with a face, a playing style and favourite openings. Runs privately in your browser.
            </p>
            <div className="mt-5 flex items-center">
              <div className="flex -space-x-3">
                {SHOWCASE_BOTS.map((b) => (
                  <BotAvatar key={b.id} spec={b.avatar} size={52} className="ring-4 ring-white dark:ring-ink-900" />
                ))}
              </div>
              <div className="ml-4 flex items-center gap-2 rounded-full bg-gold-300/25 py-1 pl-1 pr-3 text-sm font-semibold text-ink-800 dark:bg-gold-500/10 dark:text-gold-300">
                <BotAvatar spec={BOPPY.avatar} size={30} className="!rounded-full" />
                Boppy Fisher, Elo 3200
              </div>
            </div>
          </Tile>
          <Tile to="/online" title="Play online" icon="play" tint="text-amber-400" className="md:col-span-2">
            <p className="mt-3 text-sm leading-relaxed text-ink-500 dark:text-ink-300">A real clock, and results the server decides, never your browser.</p>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {TIME_KINDS.map((k) => (
                <span key={k} className="rounded-lg bg-ink-100 px-2.5 py-1 text-xs font-semibold text-ink-600 dark:bg-white/[.06] dark:text-ink-200">{k}</span>
              ))}
            </div>
          </Tile>
          <Tile to="/puzzles" title="Puzzles" icon="bulb" tint="text-orange-400" className="md:col-span-2">
            <div className="mt-4 flex items-center gap-4">
              <div className="pointer-events-none w-36 shrink-0" aria-hidden="true">
                <Board fen="6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1" orientation="w" movableColor={null} onMove={() => undefined} />
              </div>
              <p className="text-sm leading-relaxed text-ink-500 dark:text-ink-300">Verified puzzles with their own Elo, themes, hints and a daily challenge.</p>
            </div>
          </Tile>
          <Tile to="/learn" title="Lessons" icon="book" tint="text-emerald-400" className="md:col-span-2">
            <p className="mt-3 text-sm leading-relaxed text-ink-500 dark:text-ink-300">Step by step, from how the pieces move to checkmate patterns and endgames.</p>
          </Tile>
          <Tile to="/analysis" title="Analysis" icon="search" tint="text-violet-400" className="md:col-span-2">
            <p className="mt-3 text-sm leading-relaxed text-ink-500 dark:text-ink-300">Review any game with Stockfish. Best moves and evaluations come from the engine; nothing is invented.</p>
          </Tile>
          <Tile to="/clock" title="Chess clock" icon="clock" tint="text-rose-400" className="md:col-span-6">
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-500 dark:text-ink-300">Playing on a real board? A tap clock with increments, delay, handicap times and an upside-down mode for the player across the table.</p>
          </Tile>
        </div>
      </section>

      <section aria-label="Starting Elo" className="grid items-center gap-8 rounded-3xl border border-ink-200/70 bg-white p-6 shadow-card dark:border-white/[.07] dark:bg-ink-900 sm:p-10 md:grid-cols-[1fr_1.2fr]">
        <div>
          <h2 className="section-title">Start at your own level</h2>
          <p className="mt-3 text-ink-500 dark:text-ink-300">
            Tell us how experienced you are when you sign up and we set your starting Elo to match. It adjusts quickly over your first games, so you meet players of your own strength.
          </p>
          <Link to="/login?mode=signup" className="btn-primary mt-6">
            Create a free account
          </Link>
        </div>
        <ol className="space-y-2.5" aria-label="Starting Elo by experience">
          {[...SKILL_OPTIONS].sort((a, b) => a.rating - b.rating).map((o) => (
            <li key={o.id} className="grid grid-cols-[8.5rem_1fr_3rem] items-center gap-3 text-sm">
              <span className="font-semibold">{o.label}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-ink-100 dark:bg-white/[.06]" aria-hidden="true">
                <span className="block h-full rounded-full bg-gradient-to-r from-grass-600 to-grass-400" style={{ width: `${(o.rating / 1800) * 100}%` }} />
              </span>
              <span className="text-right font-display font-bold tabular-nums">{o.rating}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="relative overflow-hidden rounded-3xl bg-ink-950 px-6 py-14 text-center text-white shadow-lift ring-1 ring-white/10">
        <div aria-hidden className="hero-grid absolute inset-0 opacity-60" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-grass-600/30 to-transparent" />
        <div className="relative mx-auto max-w-xl">
          <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Your move.</h2>
          <p className="mt-2 font-medium text-white/75">Jump into a game in seconds. You do not need an account to play the computer or a friend on the same device.</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link to="/online" className="btn-primary !px-7 !py-3.5 text-base">
              Play now
            </Link>
            <Link to="/computer" className="btn !px-7 !py-3.5 border border-white/20 bg-white/10 text-base text-white hover:bg-white/20">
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
  const notice = streakNotice(data.profile?.streak_days ?? 0, data.profile?.last_active_on)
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

      {notice && (
        <div className="fade-up flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold-400/50 bg-gold-400/10 px-4 py-3" role="status" data-streak-notice>
          <p className="text-sm">
            <strong>Your {notice.days}-day streak ends in about {notice.hoursLeft} hour{notice.hoursLeft === 1 ? '' : 's'}</strong> ({notice.endsAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} your time).
            Play an online game or solve a puzzle to keep it.
          </p>
          <Link to="/puzzles" className="btn-primary btn-sm shrink-0">Solve a puzzle</Link>
        </div>
      )}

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
