import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useT } from '../lib/i18n'
import { useSettings } from '../lib/settings'
import { backendConfigured, supabase } from '../lib/supabase'
import { Logo } from './Logo'

const NAV = [
  { to: '/online', key: 'nav.play', icon: '♞' },
  { to: '/computer', key: 'nav.computer', icon: '⚙' },
  { to: '/puzzles', key: 'nav.puzzles', icon: '✦' },
  { to: '/learn', key: 'nav.learn', icon: '♗' },
  { to: '/leaderboard', key: 'nav.ranks', icon: '★' },
  { to: '/friends', key: 'nav.friends', icon: '☺' },
  { to: '/more', key: 'nav.more', icon: '☰' },
]

function ThemeToggle() {
  const { settings, update, isDark } = useSettings()
  return (
    <button
      className="btn-secondary !px-3"
      aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
      onClick={() => update({ theme: isDark ? 'light' : 'dark' })}
      title={settings.theme === 'system' ? 'Following your system theme until you pick one' : undefined}
    >
      {isDark ? '☀' : '☾'}
    </button>
  )
}

export function Layout() {
  const { user, signOut, loading } = useAuth()
  const navigate = useNavigate()
  const [menu, setMenu] = useState(false)
  const t = useT()

  // presence heartbeat for the "online" dot on friends lists
  const uid = user?.id
  useEffect(() => {
    if (!supabase || !uid) return
    const beat = () => void supabase!.rpc('touch_presence').then(() => undefined, () => undefined)
    beat()
    const t = window.setInterval(beat, 60_000)
    return () => window.clearInterval(t)
  }, [uid])

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-ink-100 bg-white/85 backdrop-blur dark:border-ink-800 dark:bg-ink-950/85">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4">
          <Link to="/" aria-label="chessmatey home">
            <Logo />
          </Link>
          <nav className="hidden flex-1 items-center gap-1 md:flex" aria-label="Main">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    isActive
                      ? 'bg-ink-100 text-ink-900 dark:bg-ink-800 dark:text-white'
                      : 'text-ink-500 hover:text-ink-900 dark:text-ink-300 dark:hover:text-white'
                  }`
                }
              >
                {t(n.key)}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 md:ml-0">
            <ThemeToggle />
            {loading ? (
              <span className="spinner" aria-label="Loading account" />
            ) : user ? (
              <div className="relative">
                <button className="btn-secondary" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-haspopup="menu">
                  {(user.user_metadata?.username as string | undefined) ?? 'Account'} ▾
                </button>
                {menu && (
                  <div role="menu" className="card absolute right-0 mt-2 w-44 !p-2">
                    <Link role="menuitem" to="/settings" onClick={() => setMenu(false)} className="block rounded-lg px-3 py-2 text-sm hover:bg-ink-100 dark:hover:bg-ink-800">
                      Settings
                    </Link>
                    <button
                      role="menuitem"
                      className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-ink-100 dark:hover:bg-ink-800"
                      onClick={async () => {
                        setMenu(false)
                        await signOut()
                        navigate('/')
                      }}
                    >
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link to="/settings" className="btn-secondary hidden sm:inline-flex">
                  Settings
                </Link>
                <Link to="/login" className="btn-primary">
                  Sign in
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {!backendConfigured && (
        <div className="bg-gold-300/30 px-4 py-2 text-center text-xs font-medium text-ink-800 dark:bg-gold-500/15 dark:text-gold-300">
          Accounts, rankings and online play are off: set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (see README).
          Local play works without them.
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:pb-10">
        <Outlet />
      </main>
      <footer className="px-4 pb-28 text-center text-xs text-ink-500 dark:text-ink-300 md:pb-6">
        <Link to="/privacy" className="underline">Privacy</Link> · <Link to="/terms" className="underline">Terms</Link>
      </footer>

      <nav
        aria-label="Mobile"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-7 border-t border-ink-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-ink-800 dark:bg-ink-950/95 md:hidden"
      >
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 py-2 text-[10px] font-semibold ${isActive ? 'text-gold-600 dark:text-gold-400' : 'text-ink-500 dark:text-ink-300'}`
            }
          >
            <span className="text-lg leading-none" aria-hidden>
              {n.icon}
            </span>
            {t(n.key)}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
