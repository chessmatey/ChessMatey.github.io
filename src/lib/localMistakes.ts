import type { SavableMistake } from './engine/analysis'

/**
 * Mistakes from games against the computer, kept in this browser (those games are not stored on the server).
 * Online games use the server table `practice_mistakes` instead.
 */
const KEY = 'chessmatey.mistakes.v1'
const MAX_ITEMS = 300

export interface LocalMistake extends SavableMistake {
  /** stable id: the position and the engine's better move identify it, so saving a game twice adds nothing */
  id: string
  attempts: number
  solved_at: string | null
  created_at: string
  /** short note on where it came from, e.g. "vs Rhea (2450)" */
  source: string
}

export function mistakeId(fen: string, bestUci: string): string {
  // the clocks at the end of a FEN do not change the position
  return `${fen.split(' ').slice(0, 4).join(' ')}|${bestUci}`
}

export function readLocalMistakes(): LocalMistake[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    if (!Array.isArray(raw)) return []
    return raw.filter((m): m is LocalMistake => !!m && typeof m === 'object' && typeof (m as LocalMistake).id === 'string' && typeof (m as LocalMistake).fen === 'string' && typeof (m as LocalMistake).best_uci === 'string')
  } catch {
    return []
  }
}

function write(items: LocalMistake[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(items.slice(0, MAX_ITEMS))) } catch { /* storage unavailable: nothing is kept */ }
}

/** Adds the mistakes that are not saved yet. Returns how many were new. */
export function saveLocalMistakes(found: SavableMistake[], source: string, now = new Date()): number {
  const have = readLocalMistakes()
  const ids = new Set(have.map((m) => m.id))
  const fresh: LocalMistake[] = []
  for (const m of found) {
    const id = mistakeId(m.fen, m.best_uci)
    if (ids.has(id)) continue
    ids.add(id)
    fresh.push({ ...m, id, attempts: 0, solved_at: null, created_at: now.toISOString(), source })
  }
  if (fresh.length) write([...fresh, ...have])
  return fresh.length
}

export function recordLocalAttempt(id: string, solved: boolean, now = new Date()): LocalMistake[] {
  const items = readLocalMistakes().map((m) => (m.id === id ? { ...m, attempts: m.attempts + 1, solved_at: solved ? now.toISOString() : m.solved_at } : m))
  write(items)
  return items
}

export function removeLocalMistake(id: string): LocalMistake[] {
  const items = readLocalMistakes().filter((m) => m.id !== id)
  write(items)
  return items
}
