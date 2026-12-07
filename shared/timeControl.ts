export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'classical'

export interface TimeControl {
  baseSeconds: number
  incrementSeconds: number
}

export const TIME_CLASSES: TimeClass[] = ['bullet', 'blitz', 'rapid', 'classical']

export const PRESETS: { label: string; tc: TimeControl }[] = [
  { label: '1 min', tc: { baseSeconds: 60, incrementSeconds: 0 } },
  { label: '1 | 1', tc: { baseSeconds: 60, incrementSeconds: 1 } },
  { label: '3 min', tc: { baseSeconds: 180, incrementSeconds: 0 } },
  { label: '3 | 2', tc: { baseSeconds: 180, incrementSeconds: 2 } },
  { label: '5 min', tc: { baseSeconds: 300, incrementSeconds: 0 } },
  { label: '10 min', tc: { baseSeconds: 600, incrementSeconds: 0 } },
  { label: '15 | 10', tc: { baseSeconds: 900, incrementSeconds: 10 } },
  { label: '30 min', tc: { baseSeconds: 1800, incrementSeconds: 0 } },
]

/** Same convention as most chess sites: estimated duration = base + 40 * increment. */
export function classifyTimeControl(tc: TimeControl): TimeClass {
  const estimated = tc.baseSeconds + 40 * tc.incrementSeconds
  if (estimated < 180) return 'bullet'
  if (estimated < 480) return 'blitz'
  if (estimated < 1500) return 'rapid'
  return 'classical'
}

export const MIN_BASE_SECONDS = 10
export const MAX_BASE_SECONDS = 3 * 60 * 60
export const MAX_INCREMENT_SECONDS = 180

export function validateTimeControl(tc: TimeControl): string | null {
  if (!Number.isInteger(tc.baseSeconds) || !Number.isInteger(tc.incrementSeconds)) {
    return 'Time control must use whole seconds'
  }
  if (tc.baseSeconds < MIN_BASE_SECONDS || tc.baseSeconds > MAX_BASE_SECONDS) {
    return `Base time must be between ${MIN_BASE_SECONDS} seconds and 3 hours`
  }
  if (tc.incrementSeconds < 0 || tc.incrementSeconds > MAX_INCREMENT_SECONDS) {
    return `Increment must be between 0 and ${MAX_INCREMENT_SECONDS} seconds`
  }
  return null
}

export function formatClock(ms: number): string {
  const clamped = Math.max(0, ms)
  if (clamped < 10_000) {
    const tenths = Math.floor(clamped / 100)
    return `${Math.floor(tenths / 10)}.${tenths % 10}`
  }
  const totalSeconds = Math.ceil(clamped / 1000)
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = totalSeconds % 60
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export function describeTimeControl(tc: TimeControl): string {
  const mins = tc.baseSeconds / 60
  const base = Number.isInteger(mins) ? `${mins}` : `${tc.baseSeconds}s`
  return tc.incrementSeconds > 0 ? `${base} | ${tc.incrementSeconds}` : `${base} min`
}
