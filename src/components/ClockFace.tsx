import { formatClock } from '../../shared/timeControl.ts'

interface Props {
  label: string
  ms: number | null
  active: boolean
  low?: boolean
  sub?: string
}

/** A player bar: avatar, name, optional Elo, and the clock. The player on move is highlighted. */
export function ClockFace({ label, ms, active, low = false, sub }: Props) {
  const urgent = low && active
  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-2xl border px-3 py-2 transition ${
        active
          ? 'border-gold-400/60 bg-white shadow-card ring-1 ring-gold-400/30 dark:border-gold-500/40 dark:bg-ink-900'
          : 'border-ink-200/60 bg-ink-50/70 dark:border-white/5 dark:bg-ink-900/50'
      }`}
    >
      <span className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-bold uppercase ${
            active ? 'bg-gradient-to-br from-gold-300 to-gold-500 text-ink-950' : 'bg-ink-200 text-ink-600 dark:bg-ink-800 dark:text-ink-200'
          }`}
        >
          {label.slice(0, 1)}
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-sm font-semibold">{label}</span>
          {sub && <span className="block text-xs text-ink-400">{sub}</span>}
        </span>
      </span>
      {ms !== null && (
        <span
          className={`rounded-xl px-3 py-1.5 font-mono text-xl font-bold tabular-nums transition ${
            urgent
              ? 'animate-pulse bg-red-500 text-white'
              : active
                ? 'bg-ink-950 text-white dark:bg-white dark:text-ink-950'
                : 'bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300'
          }`}
          aria-label={`${label} clock`}
        >
          {formatClock(ms)}
        </span>
      )}
    </div>
  )
}
