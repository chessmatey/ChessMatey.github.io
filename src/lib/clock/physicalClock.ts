/**
 * Pure logic for the over-the-board chess clock. Every function takes the current time as an argument and
 * returns a new state, so behaviour is deterministic and unit-tested; the page only supplies `performance.now()`.
 */
export type Side = 'w' | 'b'
export type ClockMode = 'none' | 'fischer' | 'delay'
export type ClockStatus = 'idle' | 'running' | 'paused' | 'over'

export interface ClockConfig {
  baseMs: Record<Side, number>
  mode: ClockMode
  /** Increment (fischer) or delay length (delay), in milliseconds. Ignored when mode is 'none'. */
  extraMs: number
}

export interface ClockState {
  cfg: ClockConfig
  remaining: Record<Side, number>
  moves: Record<Side, number>
  /** The side whose clock is (or will be) running. */
  active: Side
  status: ClockStatus
  /** Simple delay still to burn before the active side's time starts to drop. */
  delayLeft: number
  lastTs: number
  /** The side that ran out of time. */
  loser: Side | null
}

export const other = (s: Side): Side => (s === 'w' ? 'b' : 'w')

export function createClock(cfg: ClockConfig): ClockState {
  return {
    cfg,
    remaining: { ...cfg.baseMs },
    moves: { w: 0, b: 0 },
    active: 'w',
    status: 'idle',
    delayLeft: cfg.mode === 'delay' ? cfg.extraMs : 0,
    lastTs: 0,
    loser: null,
  }
}

/** Starts the clock with `first` to move. Only valid from the idle state. */
export function startClock(s: ClockState, now: number, first: Side = 'w'): ClockState {
  if (s.status !== 'idle') return s
  return { ...s, status: 'running', active: first, lastTs: now, delayLeft: s.cfg.mode === 'delay' ? s.cfg.extraMs : 0 }
}

/** Advances the running clock to `now`. Burns any delay first, then the active side's time. */
export function tick(s: ClockState, now: number): ClockState {
  if (s.status !== 'running') return s
  let spend = Math.max(0, now - s.lastTs)
  let delayLeft = s.delayLeft
  if (delayLeft > 0) {
    const used = Math.min(delayLeft, spend)
    delayLeft -= used
    spend -= used
  }
  const left = s.remaining[s.active] - spend
  if (left <= 0) {
    return { ...s, remaining: { ...s.remaining, [s.active]: 0 }, delayLeft, lastTs: now, status: 'over', loser: s.active }
  }
  return { ...s, remaining: { ...s.remaining, [s.active]: left }, delayLeft, lastTs: now }
}

/**
 * The side to move taps its button: its turn ends, it receives the increment (if any), and the opponent's
 * clock starts. Ignored unless the clock is running.
 */
export function press(s: ClockState, now: number): ClockState {
  const t = tick(s, now)
  if (t.status !== 'running') return t
  const mover = t.active
  const bonus = t.cfg.mode === 'fischer' ? t.cfg.extraMs : 0
  return {
    ...t,
    remaining: { ...t.remaining, [mover]: t.remaining[mover] + bonus },
    moves: { ...t.moves, [mover]: t.moves[mover] + 1 },
    active: other(mover),
    delayLeft: t.cfg.mode === 'delay' ? t.cfg.extraMs : 0,
    lastTs: now,
  }
}

export function pause(s: ClockState, now: number): ClockState {
  const t = tick(s, now)
  return t.status === 'running' ? { ...t, status: 'paused' } : t
}

export function resume(s: ClockState, now: number): ClockState {
  return s.status === 'paused' ? { ...s, status: 'running', lastTs: now } : s
}

export function reset(s: ClockState): ClockState {
  return createClock(s.cfg)
}

/**
 * Formats milliseconds for display. Time is rounded UP, so the display only reads 0:00 once the flag has
 * really fallen. Under `tenthsBelowMs` it shows tenths of a second.
 */
export function formatClock(ms: number, tenthsBelowMs = 20_000): string {
  const safe = Math.max(0, ms)
  if (safe > 0 && safe < tenthsBelowMs) {
    const tenths = Math.ceil(safe / 100)
    return `${Math.floor(tenths / 10)}.${tenths % 10}`
  }
  const total = Math.ceil(safe / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = total % 60
  const ss = String(sec).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** "Low time" for styling: under 10% of the starting time, but never less than 10 s nor more than 60 s. */
export function isLow(remainingMs: number, baseMs: number): boolean {
  return remainingMs <= Math.min(60_000, Math.max(10_000, baseMs * 0.1))
}

export function describeConfig(cfg: ClockConfig): string {
  const fmt = (ms: number) => (ms % 60_000 === 0 ? `${ms / 60_000} min` : `${Math.round(ms / 1000)} s`)
  const base = cfg.baseMs.w === cfg.baseMs.b ? fmt(cfg.baseMs.w) : `White ${fmt(cfg.baseMs.w)} · Black ${fmt(cfg.baseMs.b)}`
  if (cfg.mode === 'fischer' && cfg.extraMs > 0) return `${base} + ${Math.round(cfg.extraMs / 1000)} s increment`
  if (cfg.mode === 'delay' && cfg.extraMs > 0) return `${base}, ${Math.round(cfg.extraMs / 1000)} s delay`
  return base
}
