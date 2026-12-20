import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from '../components/Icon'
import { InstallButton } from '../components/InstallButton'
import { useAuth } from '../lib/auth'
import { useT } from '../lib/i18n'
import { supabase } from '../lib/supabase'

// Each tool gets a drawn icon and its own colour, matching the sidebar, instead of font symbols that look different on every device.
const TONES = {
  amber: 'bg-amber-400/15 text-amber-500 ring-amber-400/30',
  sky: 'bg-sky-400/15 text-sky-500 ring-sky-400/30',
  emerald: 'bg-emerald-400/15 text-emerald-500 ring-emerald-400/30',
  violet: 'bg-violet-400/15 text-violet-400 ring-violet-400/30',
  rose: 'bg-rose-400/15 text-rose-400 ring-rose-400/30',
  orange: 'bg-orange-400/15 text-orange-500 ring-orange-400/30',
} as const

const ITEMS: { to: string; key: string; icon: IconName; tone: keyof typeof TONES; external?: boolean }[] = [
  { to: '/clock', key: 'clock', icon: 'clock', tone: 'amber' },
  { to: '/missions', key: 'missions', icon: 'target', tone: 'emerald' },
  { to: '/clubs', key: 'clubs', icon: 'flag', tone: 'rose' },
  { to: '/tournaments', key: 'tournaments', icon: 'trophy', tone: 'amber' },
  { to: '/battle', key: 'battle', icon: 'swords', tone: 'orange' },
  { to: '/archive', key: 'archive', icon: 'archive', tone: 'sky' },
  { to: '/stats', key: 'stats', icon: 'chart', tone: 'violet' },
  { to: '/practice', key: 'practice', icon: 'repeat', tone: 'emerald' },
  { to: '/editor', key: 'editor', icon: 'edit', tone: 'sky' },
  { to: '/openings', key: 'openings', icon: 'compass', tone: 'orange' },
  { to: '/trainer', key: 'trainer', icon: 'zap', tone: 'amber' },
  { to: '/analysis', key: 'analysis', icon: 'search', tone: 'violet' },
  { to: '/review/', key: 'review', icon: 'badge', tone: 'rose', external: true },
]

export default function More() {
  const t = useT()
  const { user } = useAuth()
  const [admin, setAdmin] = useState(false)

  useEffect(() => {
    if (!supabase || !user) return setAdmin(false)
    void supabase.rpc('is_admin').then(({ data }: { data: unknown }) => setAdmin(data === true))
  }, [user])

  const items = admin ? [...ITEMS, { to: '/moderation', key: 'moderation', icon: 'shield' as IconName, tone: 'rose' as const }] : ITEMS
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
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ${TONES[i.tone]}`} aria-hidden><Icon name={i.icon} size={22} /></span>
              <span>
                <span className="block font-semibold">{t(`more.${i.key}`)}</span>
                <span className="block text-sm text-ink-500 dark:text-ink-300">{t(`more.${i.key}.d`)}</span>
              </span>
            </>
          )
          // The review app is a separate page, so it gets a plain link.
          return i.external ? (
            <a key={i.to} href={i.to} className="card card-hover flex items-start gap-3">{body}</a>
          ) : (
            <Link key={i.to} to={i.to} className="card card-hover flex items-start gap-3">{body}</Link>
          )
        })}
      </div>
    </div>
  )
}
