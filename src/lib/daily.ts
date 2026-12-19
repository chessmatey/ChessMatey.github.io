/**
 * Bot of the day: one bot per calendar day (in the player's own time zone), the same for everyone on the same date.
 * Beating it keeps a day streak. Everything is stored in this browser only, so it is a personal challenge,
 * not part of your Elo and not shown to other players.
 */
const KEY = 'chessmatey.daily.v1'
const KEEP_DAYS = 90

export interface DailyState {
  /** day (YYYY-MM-DD) -> id of the bot that was beaten that day */
  wins: Record<string, string>
}

export function dayKey(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Whole days since 1970-01-01 for a YYYY-MM-DD key (time zone free). */
export function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number)
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000)
}

export function previousDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d - 1))
  const p = (n: number) => String(n).padStart(2, '0')
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}`
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))

/**
 * Walks the roster in a fixed scrambled order, one bot per day, so every bot comes up once per cycle
 * (no repeats within a cycle) and two players on the same date always get the same bot.
 */
export function botOfTheDay<T extends { id: string }>(bots: readonly T[], day: string): T {
  if (bots.length === 0) throw new Error('no bots')
  const sorted = [...bots].sort((a, b) => a.id.localeCompare(b.id))
  let step = Math.max(1, Math.floor(sorted.length / 3) + 1)
  while (gcd(step, sorted.length) !== 1) step++
  const n = dayNumber(day)
  return sorted[(((n * step) % sorted.length) + sorted.length) % sorted.length]
}

export function readDaily(): DailyState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { wins?: unknown }
    const wins: Record<string, string> = {}
    if (raw.wins && typeof raw.wins === 'object') {
      for (const [k, v] of Object.entries(raw.wins as Record<string, unknown>)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'string') wins[k] = v
      }
    }
    return { wins }
  } catch {
    return { wins: {} }
  }
}

export function recordDailyWin(day: string, botId: string): DailyState {
  const state = readDaily()
  state.wins[day] = botId
  const keep = Object.keys(state.wins).sort().slice(-KEEP_DAYS)
  state.wins = Object.fromEntries(keep.map((k) => [k, state.wins[k]]))
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch { /* storage unavailable: the win still counts for this game */ }
  return state
}

/**
 * Consecutive days with a win. Today does not have to be done yet: the streak is still alive until the day ends,
 * so it is counted from yesterday in that case.
 */
export function dailyStreak(state: DailyState, today: string): number {
  let day = state.wins[today] ? today : previousDay(today)
  let n = 0
  while (state.wins[day]) {
    n++
    day = previousDay(day)
  }
  return n
}
