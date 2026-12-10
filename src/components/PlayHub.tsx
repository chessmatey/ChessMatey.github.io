import { Link } from 'react-router-dom'
import { Board } from './Board'

const MODES = [
  { to: '/computer', icon: '🤖', title: 'Play the computer', body: 'Six levels of the real Stockfish engine, from Beginner to Maximum. No account needed.', primary: true },
  { to: '/play', icon: '👥', title: 'Play on this device', body: 'Two players, one screen, with clocks, takebacks and draw offers.' },
  { to: '/puzzles', icon: '🧩', title: 'Solve puzzles', body: 'Real puzzles from the Lichess open database, with a daily puzzle.' },
  { to: '/clock', icon: '⏱️', title: 'Chess clock', body: 'Playing with a real board? Use your phone as a professional chess clock.' },
  { to: '/learn', icon: '🎓', title: 'Learn', body: 'Short interactive lessons, from how the pieces move to real tactics.' },
] as const

/**
 * What a signed-out visitor sees on "Play": every mode that works without an account, with the online
 * option explained instead of a dead end.
 */
export function PlayHub({ reason }: { reason: 'signin' | 'offline' }) {
  return (
    <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,520px)_1fr]">
      <div className="order-2 mx-auto w-full max-w-[520px] lg:order-1">
        <Board
          fen="rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2"
          orientation="w"
          movableColor={null}
          lastMove={{ from: 'g1', to: 'f3' }}
          onMove={() => undefined}
        />
      </div>
      <div className="order-1 space-y-4 lg:order-2">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">Play chess</h1>
          <p className="mt-1 text-ink-500 dark:text-ink-300">Pick how you want to play. Everything below works right now, with no sign-up.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {MODES.map((m) => (
            <Link
              key={m.to}
              to={m.to}
              className={`group rounded-2xl border p-4 transition hover:-translate-y-0.5 hover:shadow-card ${
                'primary' in m && m.primary
                  ? 'border-gold-400 bg-gold-300/20 dark:border-gold-500/60 dark:bg-gold-500/10'
                  : 'border-ink-100 bg-white dark:border-ink-800 dark:bg-ink-900'
              }`}
            >
              <span aria-hidden className="text-2xl">{m.icon}</span>
              <span className="mt-1 block font-display text-lg font-bold">{m.title}</span>
              <span className="mt-0.5 block text-sm text-ink-500 dark:text-ink-300">{m.body}</span>
            </Link>
          ))}
        </div>
        {reason === 'signin' ? (
          <div className="rounded-2xl border border-ink-100 bg-white p-4 dark:border-ink-800 dark:bg-ink-900">
            <p className="font-display text-lg font-bold">Play other people online</p>
            <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-300">
              Create a free account to play rated games against real opponents, challenge friends and climb the leaderboards. You choose your starting level when you sign up.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to="/login?mode=signup" className="btn-primary">Create account</Link>
              <Link to="/login" className="btn-secondary">Sign in</Link>
            </div>
          </div>
        ) : (
          <p className="text-sm text-ink-500 dark:text-ink-300">Online games need a Supabase connection, which this copy of the site does not have.</p>
        )}
      </div>
    </div>
  )
}
