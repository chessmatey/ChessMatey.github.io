import { useCallback, useEffect, useRef, useState } from 'react'
import { chargeTime, completeMove, initialClock, type ClockState, type Side } from '../../shared/clock.ts'
import type { TimeControl } from '../../shared/timeControl.ts'

/**
 * Local (display + hot-seat) chess clock. For online games the server owns the clock;
 * this hook is only a smooth visual countdown there.
 *
 * Convention: White's clock does not run until White has made the first move.
 */
export function useGameClock(tc: TimeControl | null, onFlag: (side: Side) => void) {
  const [clock, setClock] = useState<ClockState>(() => initialClock(tc?.baseSeconds ?? 0))
  const clockRef = useRef(clock)
  const runningRef = useRef<Side | null>(null)
  const lastRef = useRef(0)
  const onFlagRef = useRef(onFlag)
  onFlagRef.current = onFlag

  const commit = useCallback((c: ClockState) => {
    clockRef.current = c
    setClock(c)
  }, [])

  const baseSeconds = tc?.baseSeconds ?? 0
  const increment = tc?.incrementSeconds ?? 0

  const reset = useCallback(() => {
    runningRef.current = null
    commit(initialClock(baseSeconds))
  }, [baseSeconds, commit])

  /** Stop both clocks (game over). */
  const stop = useCallback(() => {
    const side = runningRef.current
    if (side) commit(chargeTime(clockRef.current, side, performance.now() - lastRef.current).clock)
    runningRef.current = null
  }, [commit])

  /** Call right after `mover` has made a legal move. */
  const moveMade = useCallback(
    (mover: Side) => {
      if (!tc) return
      const now = performance.now()
      if (runningRef.current === mover) {
        commit(completeMove(clockRef.current, mover, now - lastRef.current, increment).clock)
      }
      runningRef.current = mover === 'w' ? 'b' : 'w'
      lastRef.current = now
    },
    [tc, increment, commit],
  )

  /** Used by takebacks: put time back and hand the move to `side`. */
  const restore = useCallback(
    (next: ClockState, side: Side | null) => {
      commit(next)
      runningRef.current = side
      lastRef.current = performance.now()
    },
    [commit],
  )

  useEffect(() => {
    if (!tc) return
    const id = window.setInterval(() => {
      const side = runningRef.current
      if (!side) return
      const now = performance.now()
      const { clock: next, flagged } = chargeTime(clockRef.current, side, now - lastRef.current)
      lastRef.current = now
      commit(next)
      if (flagged) {
        runningRef.current = null
        onFlagRef.current(side)
      }
    }, 100)
    return () => window.clearInterval(id)
  }, [tc, commit])

  return { clock, clockRef, reset, stop, moveMade, restore }
}
