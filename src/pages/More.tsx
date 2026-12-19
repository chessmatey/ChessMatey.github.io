import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { InstallButton } from '../components/InstallButton'
import { useAuth } from '../lib/auth'
import { useT } from '../lib/i18n'
import { supabase } from '../lib/supabase'

const ITEMS = [
  { to: '/clock', key: 'clock', icon: '⏱' },
  { to: '/missions', key: 'missions', icon: '✔' },
  { to: '/clubs', key: 'clubs', icon: '♜' },
  { to: '/tournaments', key: 'tournaments', icon: '♛' },
  { to: '/battle', key: 'battle', icon: '⚔' },
  { to: '/archive', key: 'archive', icon: '▤' },
  { to: '/stats', key: 'stats', icon: '▥' },
  { to: '/practice', key: 'practice', icon: '↻' },
  { to: '/editor', key: 'editor', icon: '✎' },
  { to: '/openings', key: 'openings', icon: '♘' },
  { to: '/trainer', key: 'trainer', icon: '↺' },
  { to: '/analysis', key: 'analysis', icon: '⌕' },
  { to: '/review/', key: 'review', icon: '✓', external: true },
]

export default function More() {
  const t = useT()
  const { user } = useAuth()
  const [admin, setAdmin] = useState(false)

  useEffect(() => {
    if (!supabase || !user) return setAdmin(false)
    void supabase.rpc('is_admin').then(({ data }: { data: unknown }) => setAdmin(data === true))
  }, [user])

  const items = admin ? [...ITEMS, { to: '/moderation', key: 'moderation', icon: '⚑' }] : ITEMS
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="font-display text-3xl font-bold">{t('more.title')}</h1>
        <p className="text-sm text-ink-500 dark:text-ink-300">{t('more.subtitle')}</p>
      </div>
      <InstallButton />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((i) => {
          const body = (
            <>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold-400/15 text-xl text-gold-600 ring-1 ring-gold-400/30 dark:text-gold-400" aria-hidden>{i.icon}</span>
              <span>
                <span className="block font-semibold">{t(`more.${i.key}`)}</span>
                <span className="block text-sm text-ink-500 dark:text-ink-300">{t(`more.${i.key}.d`)}</span>
              </span>
            </>
          )
          // The review app is a separate page, so it gets a plain link.
          return 'external' in i && i.external ? (
            <a key={i.to} href={i.to} className="card card-hover flex items-start gap-3">{body}</a>
          ) : (
            <Link key={i.to} to={i.to} className="card card-hover flex items-start gap-3">{body}</Link>
          )
        })}
      </div>
    </div>
  )
}
