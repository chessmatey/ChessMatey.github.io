/**
 * Crowns for beating a bot: 3 with no help, 2 when you used a hint or take-back one to three times, 1 with four or more.
 * Stored in this browser only (they are a personal scoreboard, not part of your Elo).
 */
const KEY = 'chessmatey.crowns.v1'

export function crownsForAssists(assists: number): 1 | 2 | 3 {
  return assists <= 0 ? 3 : assists <= 3 ? 2 : 1
}

export function readCrowns(): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown
    if (!raw || typeof raw !== 'object') return {}
    const out: Record<string, number> = {}
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'number' && v >= 1 && v <= 3) out[k] = Math.floor(v)
    }
    return out
  } catch {
    return {}
  }
}

/** Records a win; keeps the best result. Returns the crowns earned for this win. */
export function recordWin(botId: string, assists: number): number {
  const earned = crownsForAssists(assists)
  try {
    const all = readCrowns()
    if ((all[botId] ?? 0) < earned) {
      all[botId] = earned
      localStorage.setItem(KEY, JSON.stringify(all))
    }
  } catch { /* storage unavailable: the win still counts for this game */ }
  return earned
}

/** The bot ladder: the roster in order of strength, with the first one not yet beaten as the next challenge. */
export function ladderProgress<T extends { id: string; elo: number }>(bots: T[], crowns: Record<string, number>): { beaten: number; total: number; next: T | null; hardest: T | null } {
  const ordered = [...bots].sort((a, b) => a.elo - b.elo)
  const beatenList = ordered.filter((b) => (crowns[b.id] ?? 0) >= 1)
  return {
    beaten: beatenList.length,
    total: ordered.length,
    next: ordered.find((b) => !(crowns[b.id] >= 1)) ?? null,
    hardest: beatenList.length ? beatenList[beatenList.length - 1] : null,
  }
}
