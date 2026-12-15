import type { ReactNode } from 'react'
import { formatClock } from '../../shared/timeControl.ts'

interface Props {
  label: string
  ms: number | null
  active: boolean
  low?: boolean
  sub?: string
  /** replaces the initial-letter tile (e.g. a bot's picture) */
  avatar?: ReactNode
}

/** A player bar: avatar, name, optional Elo, and the clock. The player on move is highlighted. */
export function ClockFace({ label, ms, active, low = false, sub, avatar }: Props) {
  const urgent = low && active
  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-xl border px-2.5 py-1.5 transition ${
        active
          ? 'border-gold-400/60 bg-white shadow-card ring-1 ring-gold-400/30 dark:border-gold-500/40 dark:bg-ink-900'
          : 'border-ink-200/60 bg-ink-50/70 dark:border-white/5 dark:bg-ink-900/50'
      }`}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        {avatar ?? (
        <span
            aria-hidden
            className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm font-bold uppercase ${
              active ? 'bg-gradient-to-br from-gold-300 to-gold-500 text-ink-950' : 'bg-ink-200 text-ink-600 dark:bg-ink-800 dark:text-ink-200'
            }`}
          >
            {label.slice(0, 1)}
          </span>
        )}
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-sm font-semibold">{label}</span>
          {sub && <span className="block text-xs text-ink-400">{sub}</span>}
        </span>
      </span>
      {ms !== null && (
        <span
          className={`rounded-lg px-2.5 py-0.5 font-mono text-lg font-bold tabular-nums transition ${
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
