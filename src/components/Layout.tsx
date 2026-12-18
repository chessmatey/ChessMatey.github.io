import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { SuspensionNotice } from './SuspensionNotice'
import { useAuth } from '../lib/auth'
import { useT } from '../lib/i18n'
import { useSettings } from '../lib/settings'
import { backendConfigured, supabase } from '../lib/supabase'
import { Icon, type IconName } from './Icon'
import { Logo } from './Logo'
import { REVIEW_PATH } from '../lib/review'

const NAV: { to: string; key: string; icon: IconName; tint: string }[] = [
  { to: '/online', key: 'nav.play', icon: 'play', tint: 'text-amber-400' },
  { to: '/computer', key: 'nav.computer', icon: 'cpu', tint: 'text-sky-400' },
  { to: '/puzzles', key: 'nav.puzzles', icon: 'bulb', tint: 'text-orange-400' },
  { to: '/learn', key: 'nav.learn', icon: 'book', tint: 'text-emerald-400' },
  { to: '/leaderboard', key: 'nav.ranks', icon: 'trophy', tint: 'text-yellow-400' },
  { to: '/friends', key: 'nav.friends', icon: 'users', tint: 'text-rose-400' },
  { to: '/more', key: 'nav.more', icon: 'grid', tint: 'text-ink-300' },
]

// Icon (and optional label) are centred with flex, so the glyph sits in the middle of the button
// whatever its size, in the top bar and in the sidebar alike.
const SIDE_LINK_IDLE =
  'relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] font-semibold transition text-ink-600 hover:bg-ink-100/70 hover:text-ink-900 dark:text-ink-200 dark:hover:bg-white/5 dark:hover:text-white'

const SIDE_BTN =
  'flex h-10 items-center justify-center gap-2 rounded-lg px-2 leading-none transition hover:bg-ink-100 hover:text-ink-900 dark:hover:bg-white/10 dark:hover:text-white'

function ThemeToggle({ className = 'icon-btn', label = false }: { className?: string; label?: boolean }) {
  const { settings, update, isDark } = useSettings()
  return (
    <button
      type="button"
      className={className}
      aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
      onClick={() => update({ theme: isDark ? 'light' : 'dark' })}
      title={settings.theme === 'system' ? 'Following your system theme until you pick one' : undefined}
    >
      <Icon name={isDark ? 'sun' : 'moon'} size={18} className="block shrink-0" />
      {label && <span>{isDark ? 'Light' : 'Dark'}</span>}
    </button>
  )
}

export function Layout() {
  const { user, signOut, loading } = useAuth()
  const navigate = useNavigate()
  const [menu, setMenu] = useState<'up' | 'down' | null>(null)
  const upRef = useRef<HTMLDivElement>(null)
  const downRef = useRef<HTMLDivElement>(null)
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
      const ref = menu === 'up' ? upRef : downRef
      if (ref.current && !ref.current.contains(e.target as Node)) setMenu(null)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menu])

  const name = (user?.user_metadata?.username as string | undefined) ?? 'Account'

  const accountMenu = (placement: 'up' | 'down') => (
    <div className="relative" ref={placement === 'up' ? upRef : downRef}>
      <button
        className="flex w-full items-center gap-2.5 rounded-xl border border-ink-200 bg-white py-1.5 pl-1.5 pr-3 text-sm font-semibold transition hover:border-ink-300 dark:border-white/10 dark:bg-white/5 dark:hover:border-white/20"
        onClick={() => setMenu((m) => (m === placement ? null : placement))}
        aria-expanded={menu === placement}
        aria-haspopup="menu"
      >
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-gold-300 to-gold-500 text-sm font-bold uppercase text-ink-950">
          {name.slice(0, 1)}
        </span>
        <span className="min-w-0 flex-1 truncate text-left">{name}</span>
        <Icon name="chevron" size={14} className="shrink-0 text-ink-400" />
      </button>
      {menu === placement && (
        <div
          role="menu"
          className={`card fade-up absolute z-40 w-52 !rounded-xl !p-1.5 ${placement === 'up' ? 'bottom-full left-0 mb-2' : 'right-0 top-full mt-2'}`}
        >
          <Link role="menuitem" to={`/u/${name}`} onClick={() => setMenu(null)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium hover:bg-ink-100 dark:hover:bg-white/5">
            <Icon name="users" size={16} /> Profile
          </Link>
          <Link role="menuitem" to="/settings" onClick={() => setMenu(null)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium hover:bg-ink-100 dark:hover:bg-white/5">
            <Icon name="settings" size={16} /> Settings
          </Link>
          <button
            role="menuitem"
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium hover:bg-ink-100 dark:hover:bg-white/5"
            onClick={async () => {
              setMenu(null)
              await signOut()
              navigate('/')
            }}
          >
            <Icon name="logout" size={16} /> Sign out
          </button>
        </div>
      )}
    </div>
  )

  const sideLink = (n: (typeof NAV)[number]) => (
    <NavLink
      key={n.to}
      to={n.to}
      className={({ isActive }) =>
        isActive ? SIDE_LINK_IDLE.replace(/text-ink-600.*$/, 'bg-ink-100 text-ink-900 before:absolute before:inset-y-2 before:-left-3 before:w-[3px] before:rounded-r-full before:bg-grass-500 dark:bg-white/[.07] dark:text-white') : SIDE_LINK_IDLE
      }
    >
      <Icon name={n.icon} size={22} className={n.tint} />
      {t(n.key)}
    </NavLink>
  )

  return (
    <div className="flex min-h-screen flex-col">
      {/* desktop: chess-lobby style sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col border-r border-ink-200/70 bg-white dark:border-black/20 dark:bg-ink-900 lg:flex">
        <Link to="/" aria-label="chessmatey home" className="px-5 pb-4 pt-5">
          <Logo size={34} />
        </Link>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3" aria-label="Main">
          {NAV.slice(0, 4).map(sideLink)}
          {/* Game Review is its own page (/review/), so this is a normal link, not a router link */}
          <a href={REVIEW_PATH} className={SIDE_LINK_IDLE}>
            <Icon name="search" size={22} className="text-violet-400" />
            Review
          </a>
          {NAV.slice(4).map(sideLink)}
        </nav>
        <div className="space-y-2 p-3">
          {loading ? (
            <div className="grid h-12 place-items-center"><span className="spinner" aria-label="Loading account" /></div>
          ) : user ? (
            accountMenu('up')
          ) : (
            <>
              <Link to="/login?mode=signup" className="btn-primary w-full !py-3 text-[15px]">
                Sign Up
              </Link>
              <Link to="/login" className="btn-secondary w-full !py-3 text-[15px]">
                Log In
              </Link>
            </>
          )}
          <div className="grid grid-cols-2 gap-1.5 pt-1 text-sm font-semibold text-ink-500 dark:text-ink-300">
            <Link to="/settings" className={SIDE_BTN}>
              <Icon name="settings" size={18} className="block shrink-0" /> Settings
            </Link>
            <ThemeToggle label className={SIDE_BTN} />
          </div>
        </div>
      </aside>

      {/* phones and tablets: compact top bar */}
      <header className="sticky top-0 z-30 border-b border-ink-200/60 bg-white/85 backdrop-blur-xl dark:border-black/20 dark:bg-ink-900/90 lg:hidden">
        <div className="mx-auto flex h-14 items-center gap-3 px-4">
          <Link to="/" aria-label="chessmatey home" className="shrink-0">
            <Logo />
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            {loading ? (
              <span className="spinner" aria-label="Loading account" />
            ) : user ? (
              <div className="w-44">{accountMenu('down')}</div>
            ) : (
              <Link to="/login" className="btn-primary">
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:pl-56">
        {!backendConfigured && (
          <div className="bg-gold-300/30 px-4 py-2 text-center text-xs font-medium text-ink-800 dark:bg-gold-500/15 dark:text-gold-300">
            Accounts, rankings and online play are off: set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (see README).
            Local play works without them.
          </div>
        )}

        <SuspensionNotice />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 md:pb-12 lg:px-8">
          <Outlet />
        </main>

        <footer className="border-t border-ink-200/60 bg-white/50 pb-24 dark:border-black/20 dark:bg-ink-900/40 lg:pb-0">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-3 lg:px-8">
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
                      <Link to={to} className="text-ink-600 transition hover:text-grass-600 dark:text-ink-200 dark:hover:text-grass-400">
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="border-t border-ink-200/60 py-4 text-center text-xs text-ink-400 dark:border-black/20">© {new Date().getFullYear()} chessmatey</div>
        </footer>
      </div>

      <nav
        aria-label="Mobile"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-7 border-t border-ink-200/60 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-black/20 dark:bg-ink-900/95 lg:hidden"
      >
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 py-2 text-[10px] font-semibold transition ${isActive ? 'text-grass-600 dark:text-grass-400' : 'text-ink-500 dark:text-ink-300'}`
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
