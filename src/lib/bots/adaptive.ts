/**
 * Adaptive coach: an opponent whose strength follows your results. Win and it gets stronger, lose and it eases off.
 * Kept in this browser only. The steps are this project's own choice.
 */
import { MAX_BOT_ELO, MIN_BOT_ELO } from './strength'

const KEY = 'chessmatey.adaptive.v1'
export const ADAPTIVE_START = 800
export const ADAPTIVE_MAX = 2800

export interface AdaptiveState { elo: number; games: number; wins: number; losses: number; draws: number }

const FRESH: AdaptiveState = { elo: ADAPTIVE_START, games: 0, wins: 0, losses: 0, draws: 0 }

export function nextAdaptiveElo(elo: number, result: 'win' | 'loss' | 'draw', assists: number): number {
  const step = result === 'win' ? (assists > 0 ? 50 : 100) : result === 'loss' ? -100 : 0
  return Math.max(MIN_BOT_ELO, Math.min(Math.min(ADAPTIVE_MAX, MAX_BOT_ELO), elo + step))
}

export function readAdaptive(): AdaptiveState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<AdaptiveState> | null
    if (!raw || typeof raw.elo !== 'number') return { ...FRESH }
    const n = (v: unknown) => (typeof v === 'number' && v >= 0 ? Math.floor(v) : 0)
    return { elo: Math.max(MIN_BOT_ELO, Math.min(ADAPTIVE_MAX, Math.round(raw.elo))), games: n(raw.games), wins: n(raw.wins), losses: n(raw.losses), draws: n(raw.draws) }
  } catch {
    return { ...FRESH }
  }
}

export function recordAdaptive(result: 'win' | 'loss' | 'draw', assists: number): AdaptiveState {
  const s = readAdaptive()
  const next: AdaptiveState = {
    elo: nextAdaptiveElo(s.elo, result, assists),
    games: s.games + 1,
    wins: s.wins + (result === 'win' ? 1 : 0),
    losses: s.losses + (result === 'loss' ? 1 : 0),
    draws: s.draws + (result === 'draw' ? 1 : 0),
  }
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* storage unavailable: the game still happened */ }
  return next
}

export function resetAdaptive(): void {
  try { localStorage.removeItem(KEY) } catch { /* nothing to reset */ }
}
