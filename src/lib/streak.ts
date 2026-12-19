/**
 * The account streak counts UTC days on which you played an online game, solved or failed a puzzle or finished a lesson
 * (the server records it). This works out whether it is about to run out. It is a message on your dashboard when
 * you open the site: the site does not send push notifications or emails.
 */
export interface StreakNotice {
  days: number
  /** whole hours left until the streak would break (at least 1) */
  hoursLeft: number
  /** the moment it breaks, for showing in the viewer's own time zone */
  endsAt: Date
}

export function streakNotice(streakDays: number, lastActiveOn: string | null | undefined, now: Date = new Date()): StreakNotice | null {
  if (!lastActiveOn || streakDays <= 0) return null
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const [y, m, d] = lastActiveOn.split('-').map(Number)
  if (!y || !m || !d) return null
  const last = new Date(Date.UTC(y, m - 1, d))
  const gap = Math.round((today.getTime() - last.getTime()) / 86_400_000)
  if (gap !== 1) return null // 0: already counted today; 2 or more: the streak has already ended
  const endsAt = new Date(today.getTime() + 86_400_000)
  return { days: streakDays, hoursLeft: Math.max(1, Math.ceil((endsAt.getTime() - now.getTime()) / 3_600_000)), endsAt }
}
