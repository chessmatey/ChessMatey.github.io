export type Side = 'w' | 'b'

export interface ClockState {
  w: number
  b: number
}

export function initialClock(baseSeconds: number): ClockState {
  return { w: baseSeconds * 1000, b: baseSeconds * 1000 }
}

/**
 * Charge `elapsedMs` to the side that is on move. Never goes below zero.
 * `flagged` is true when that side has run out of time.
 */
export function chargeTime(clock: ClockState, side: Side, elapsedMs: number): { clock: ClockState; flagged: boolean } {
  const remaining = Math.max(0, clock[side] - Math.max(0, elapsedMs))
  return { clock: { ...clock, [side]: remaining }, flagged: remaining === 0 }
}

/**
 * Apply a completed move: charge the time used, then add the increment.
 * If the mover flagged, no increment is added and `flagged` is true.
 */
export function completeMove(
  clock: ClockState,
  mover: Side,
  elapsedMs: number,
  incrementSeconds: number,
): { clock: ClockState; flagged: boolean } {
  const charged = chargeTime(clock, mover, elapsedMs)
  if (charged.flagged) return charged
  return {
    clock: { ...charged.clock, [mover]: charged.clock[mover] + incrementSeconds * 1000 },
    flagged: false,
  }
}
