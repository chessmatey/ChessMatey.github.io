import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useT } from '../lib/i18n'
import { useSettings } from '../lib/settings'
import { backendConfigured, supabase } from '../lib/supabase'
import { Icon, type IconName } from './Icon'
import { Logo } from './Logo'

const NAV: { to: string; key: string; icon: IconName }[] = [
  { to: '/online', key: 'nav.play', icon: 'play' },
  { to: '/computer', key: 'nav.computer', icon: 'cpu' },
  { to: '/puzzles', key: 'nav.puzzles', icon: 'bulb' },
  { to: '/learn', key: 'nav.learn', icon: 'book' },
  { to: '/leaderboard', key: 'nav.ranks', icon: 'trophy' },
  { to: '/friends', key: 'nav.friends', icon: 'users' },
  { to: '/more', key: 'nav.more', icon: 'grid' },
]

function ThemeToggle() {
  const { settings, update, isDark } = useSettings()
  return (
    <button
      className="icon-btn"
      aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
      onClick={() => update({ theme: isDark ? 'light' : 'dark' })}
      title={settings.theme === 'system' ? 'Following your system theme until you pick one' : undefined}
    >
      <Icon name={isDark ? 'sun' : 'moon'} size={18} />
    </button>
  )
}

export function Layout() {
  const { user, signOut, loading } = useAuth()
  const navigate = useNavigate()
  const [menu, setMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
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

  // close the account menu on an outside click or Escape
  useEffect(() => {
    if (!menu) return
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menu])

  const name = (user?.user_metadata?.username as string | undefined) ?? 'Account'

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-ink-200/60 bg-white/80 backdrop-blur-xl dark:border-white/5 dark:bg-ink-950/75">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 lg:gap-8">
          <Link to="/" aria-label="chessmatey home" className="shrink-0">
            <Logo />
          </Link>
          <nav className="hidden flex-1 items-center gap-0.5 md:flex" aria-label="Main">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                className={({ isActive }) =>
                  `relative rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    isActive
                      ? 'text-ink-900 after:absolute after:inset-x-3 after:-bottom-[13px] after:h-0.5 after:rounded-full after:bg-gold-500 dark:text-white'
                      : 'text-ink-500 hover:bg-ink-100/70 hover:text-ink-900 dark:text-ink-300 dark:hover:bg-white/5 dark:hover:text-white'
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
              <div className="relative" ref={menuRef}>
                <button
                  className="flex items-center gap-2 rounded-full border border-ink-200 bg-white py-1 pl-1 pr-3 text-sm font-semibold transition hover:border-ink-300 dark:border-white/10 dark:bg-ink-900 dark:hover:border-white/20"
                  onClick={() => setMenu((m) => !m)}
                  aria-expanded={menu}
                  aria-haspopup="menu"
                >
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-gold-300 to-gold-500 text-xs font-bold uppercase text-ink-950">
                    {name.slice(0, 1)}
                  </span>
                  <span className="max-w-[8rem] truncate">{name}</span>
                  <Icon name="chevron" size={14} className="text-ink-400" />
                </button>
                {menu && (
                  <div role="menu" className="card fade-up absolute right-0 mt-2 w-52 !rounded-xl !p-1.5">
                    <Link
                      role="menuitem"
                      to={`/u/${name}`}
                      onClick={() => setMenu(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium hover:bg-ink-100 dark:hover:bg-white/5"
                    >
                      <Icon name="users" size={16} /> Profile
                    </Link>
                    <Link
                      role="menuitem"
                      to="/settings"
                      onClick={() => setMenu(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium hover:bg-ink-100 dark:hover:bg-white/5"
                    >
                      <Icon name="settings" size={16} /> Settings
                    </Link>
                    <button
                      role="menuitem"
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium hover:bg-ink-100 dark:hover:bg-white/5"
                      onClick={async () => {
                        setMenu(false)
                        await signOut()
                        navigate('/')
                      }}
                    >
                      <Icon name="logout" size={16} /> Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link to="/settings" className="icon-btn hidden sm:inline-flex" aria-label="Settings" title="Settings">
                  <Icon name="settings" size={18} />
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

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:pb-12">
        <Outlet />
      </main>

      <footer className="border-t border-ink-200/60 bg-white/50 pb-24 dark:border-white/5 dark:bg-ink-950/50 md:pb-0">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div className="space-y-3">
            <Logo />
            <p className="max-w-xs text-sm text-ink-500 dark:text-ink-300">
              Free chess for everyone: play online, train against Stockfish, solve puzzles and learn.
            </p>
          </div>
          {[
            { title: 'Play', links: [['/online', 'Play online'], ['/computer', 'Vs computer'], ['/play', 'Two players'], ['/clock', 'Chess clock']] },
            { title: 'Improve', links: [['/puzzles', 'Puzzles'], ['/learn', 'Lessons'], ['/openings', 'Openings'], ['/analysis', 'Analysis']] },
            { title: 'About', links: [['/leaderboard', 'Leaderboard'], ['/privacy', 'Privacy'], ['/terms', 'Terms'], ['/settings', 'Settings']] },
          ].map((col) => (
            <div key={col.title}>
              <h2 className="text-xs font-bold uppercase tracking-widest text-ink-400">{col.title}</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {col.links.map(([to, label]) => (
                  <li key={to}>
                    <Link to={to} className="text-ink-600 transition hover:text-gold-600 dark:text-ink-200 dark:hover:text-gold-400">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="border-t border-ink-200/60 py-4 text-center text-xs text-ink-400 dark:border-white/5">© {new Date().getFullYear()} chessmatey</div>
      </footer>

      <nav
        aria-label="Mobile"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-7 border-t border-ink-200/60 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-white/5 dark:bg-ink-950/90 md:hidden"
      >
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 py-2 text-[10px] font-semibold transition ${isActive ? 'text-gold-600 dark:text-gold-400' : 'text-ink-500 dark:text-ink-300'}`
            }
          >
            <Icon name={n.icon} size={21} />
            {t(n.key)}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
