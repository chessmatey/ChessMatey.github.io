import { useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import { Board } from './Board'
import { Icon } from './Icon'
import { checkedKingSquare } from '../lib/chess/engine'
import { endBadges } from '../lib/chess/badges'
import { OPERA_GAME, demoFrames } from '../lib/demoGame'

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!mq) return
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}

/** A famous game that plays itself on the home page. It pauses when you hover over it or press pause, and stays on the final position for people who prefer reduced motion. */
export function OperaDemo() {
  const frames = useMemo(() => demoFrames(), [])
  const last = frames.length - 1
  const reduced = usePrefersReducedMotion()
  const [i, setI] = useState(reduced ? last : 0)
  const [paused, setPaused] = useState(false)
  const [hover, setHover] = useState(false)
  const running = !reduced && !paused && !hover

  useEffect(() => {
    if (reduced) setI(last)
  }, [reduced, last])

  useEffect(() => {
    if (!running) return
    const wait = i >= last ? 5000 : i === 0 ? 1400 : frames[i].note ? 1900 : 1050
    const id = window.setTimeout(() => setI((v) => (v >= last ? 0 : v + 1)), wait)
    return () => window.clearTimeout(id)
  }, [i, running, last, frames])

  const f = frames[i]
  const checkSquare = useMemo(() => checkedKingSquare(new Chess(f.fen)), [f.fen])
  const badges = useMemo(() => (i === last ? endBadges(f.fen) : []), [i, last, f.fen])

  return (
    <figure
      className="space-y-3"
      aria-label={`${OPERA_GAME.title}: a replay of Paul Morphy's famous 1858 game`}
      data-opera
      data-ply={i}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <Board fen={f.fen} orientation="w" movableColor={null} onMove={() => undefined} lastMove={f.last} checkSquare={checkSquare} badges={badges} />
      <figcaption className="flex items-start gap-3 rounded-xl bg-ink-100 px-3 py-2.5 dark:bg-white/[.04]">
        <button
          type="button"
          className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-ink-700 shadow-sm ring-1 ring-ink-200 transition hover:text-ink-900 dark:bg-white/10 dark:text-ink-100 dark:ring-white/10 dark:hover:bg-white/15"
          onClick={() => setPaused((p) => !p)}
          aria-label={paused ? 'Play the replay' : 'Pause the replay'}
          aria-pressed={paused}
          disabled={reduced}
        >
          <Icon name={running || !paused ? 'pause' : 'play'} size={16} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-display text-base font-bold tabular-nums" data-demo-move>{f.label ?? 'Start'}</span>
            <span className="truncate text-ink-500 dark:text-ink-300">{OPERA_GAME.title}, {OPERA_GAME.where}</span>
          </p>
          <p className="min-h-[1.25rem] text-sm font-medium text-grass-700 dark:text-grass-300">{f.note ?? (i === 0 ? OPERA_GAME.players : '')}</p>
        </div>
      </figcaption>
      <div className="h-1 overflow-hidden rounded-full bg-ink-200/70 dark:bg-white/10" aria-hidden="true">
        <div className="h-full rounded-full bg-grass-500 transition-[width] duration-500 ease-out" style={{ width: `${(i / last) * 100}%` }} />
      </div>
    </figure>
  )
}
