/**
 * Spaced repetition for the opening trainer (a Leitner box system). Every line is practised from one side: pass it perfectly and it comes back
 * later, make a mistake and it comes back tomorrow. The intervals are this project's own choice. Kept in this browser only.
 */
export type Side = 'w' | 'b'
export interface CardState { box: number; due: number; runs: number; perfect: number }

const KEY = 'chessmatey.trainer.v1'
const DAY = 86_400_000
/** days until the next review for each box (box 1 is "just failed") */
export const INTERVAL_DAYS = [0, 1, 3, 7, 14, 30] as const
export const MAX_BOX = 5

export const cardKey = (lineId: string, side: Side) => `${lineId}:${side}`

export function nextState(prev: CardState | undefined, perfect: boolean, now: number): CardState {
  const box = perfect ? Math.min(MAX_BOX, (prev?.box ?? 0) + 1) : 1
  return { box, due: now + INTERVAL_DAYS[box] * DAY, runs: (prev?.runs ?? 0) + 1, perfect: (prev?.perfect ?? 0) + (perfect ? 1 : 0) }
}

export type Status = { kind: 'new' } | { kind: 'due' } | { kind: 'later'; days: number }

export function statusOf(state: CardState | undefined, now: number): Status {
  if (!state) return { kind: 'new' }
  if (state.due <= now) return { kind: 'due' }
  return { kind: 'later', days: Math.ceil((state.due - now) / DAY) }
}

export function readTrainer(): Record<string, CardState> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown
    if (!raw || typeof raw !== 'object') return {}
    const out: Record<string, CardState> = {}
    for (const [k, v] of Object.entries(raw as Record<string, Partial<CardState>>)) {
      if (v && typeof v.box === 'number' && typeof v.due === 'number' && v.box >= 1 && v.box <= MAX_BOX) out[k] = { box: Math.floor(v.box), due: v.due, runs: Math.max(0, Math.floor(v.runs ?? 0)), perfect: Math.max(0, Math.floor(v.perfect ?? 0)) }
    }
    return out
  } catch {
    return {}
  }
}

export function recordRun(lineId: string, side: Side, perfect: boolean, now = Date.now()): Record<string, CardState> {
  const all = readTrainer()
  const k = cardKey(lineId, side)
  all[k] = nextState(all[k], perfect, now)
  try { localStorage.setItem(KEY, JSON.stringify(all)) } catch { /* storage unavailable: this run is not remembered */ }
  return all
}

/** Cards that are due, oldest first. */
export function dueCount(all: Record<string, CardState>, now: number): number {
  return Object.values(all).filter((c) => c.due <= now).length
}
