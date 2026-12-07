import { formatClock } from '../../shared/timeControl.ts'

interface Props {
  label: string
  ms: number | null
  active: boolean
  low?: boolean
  sub?: string
}

export function ClockFace({ label, ms, active, low = false, sub }: Props) {
  return (
    <div
      className={`flex items-center justify-between rounded-xl px-4 py-2.5 transition ${
        active ? 'bg-ink-900 text-white dark:bg-white dark:text-ink-950' : 'bg-ink-100 text-ink-700 dark:bg-ink-800 dark:text-ink-200'
      }`}
    >
      <span className="text-sm font-semibold">
        {label}
        {sub && <span className="ml-2 text-xs font-normal opacity-70">{sub}</span>}
      </span>
      {ms !== null && (
        <span className={`font-mono text-xl font-bold tabular-nums ${low && active ? 'text-red-500' : ''}`} aria-label={`${label} clock`}>
          {formatClock(ms)}
        </span>
      )}
    </div>
  )
}
