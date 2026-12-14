import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chess, type Color, type Move, type Square } from 'chess.js'
import { Board } from '../components/Board'
import { ClockFace } from '../components/ClockFace'
import { MoveList } from '../components/MoveList'
import { useGameClock } from '../hooks/useGameClock'
import {
  START_FEN,
  checkedKingSquare,
  describeOutcome,
  getOutcome,
  timeoutOutcome,
  tryMove,
  type Outcome,
  type PromotionPiece,
} from '../lib/chess/engine'
import { playSound } from '../lib/sound'
import type { ClockState, Side } from '../../shared/clock.ts'
import { initialClock } from '../../shared/clock.ts'
import {
  PRESETS,
  classifyTimeControl,
  describeTimeControl,
  validateTimeControl,
  type TimeControl,
} from '../../shared/timeControl.ts'
import { endBadges } from '../lib/chess/badges'
import { openReview } from '../lib/review'

type Phase = 'setup' | 'playing' | 'over'

export default function Play() {
  const chessRef = useRef(new Chess())
  const snapshots = useRef<ClockState[]>([])
  const [moves, setMoves] = useState<Move[]>([])
  const [viewIndex, setViewIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>('setup')
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [showResult, setShowResult] = useState(true)
  const [orientation, setOrientation] = useState<Color>('w')
  const [autoFlip, setAutoFlip] = useState(false)
  const [drawOffer, setDrawOffer] = useState<Side | null>(null)
  const [copied, setCopied] = useState(false)

  // setup state
  const [timed, setTimed] = useState(true)
  const [tc, setTc] = useState<TimeControl>({ baseSeconds: 600, incrementSeconds: 0 })
  const [customMin, setCustomMin] = useState('10')
  const [customInc, setCustomInc] = useState('0')
  const [setupError, setSetupError] = useState<string | null>(null)

  const activeTc = timed ? tc : null

  const finish = useCallback((o: Outcome) => {
    setOutcome(o)
    setPhase('over')
    setShowResult(true)
    setDrawOffer(null)
    playSound('end')
  }, [])

  const handleFlag = useCallback(
    (side: Side) => {
      if (phase !== 'playing') return
      finish(timeoutOutcome(chessRef.current, side))
    },
    [finish, phase],
  )

  const { clock, clockRef, reset, stop, moveMade, restore } = useGameClock(activeTc, handleFlag)

  useEffect(() => {
    if (phase === 'over') stop()
  }, [phase, stop])

  const fens = useMemo(() => [START_FEN, ...moves.map((m) => m.after)], [moves])
  const shownFen = fens[Math.min(viewIndex, fens.length - 1)]
  const live = viewIndex === moves.length
  const shownMove = viewIndex > 0 ? moves[viewIndex - 1] : null
  const checkSquare = useMemo(() => checkedKingSquare(new Chess(shownFen)), [shownFen])
  const badges = useMemo(() => endBadges(shownFen), [shownFen])
  const turn = chessRef.current.turn()

  const startGame = useCallback(
    (nextTc: TimeControl | null) => {
      chessRef.current = new Chess()
      snapshots.current = [initialClock(nextTc?.baseSeconds ?? 0)]
      setMoves([])
      setViewIndex(0)
      setOutcome(null)
      setDrawOffer(null)
      setPhase('playing')
      setShowResult(true)
      setOrientation('w')
    },
    [],
  )

  // Reset the clock whenever a new game starts with a (possibly different) time control.
  const startedRef = useRef(0)
  const [startToken, setStartToken] = useState(0)
  useEffect(() => {
    if (startToken !== startedRef.current) {
      startedRef.current = startToken
      reset()
    }
  }, [startToken, reset])

  const begin = (): boolean => {
    if (timed) {
      const next = { baseSeconds: Math.round(Number(customMin) * 60), incrementSeconds: Math.round(Number(customInc)) }
      const chosen = tcFromInputs(next)
      if (typeof chosen === 'string') {
        setSetupError(chosen)
        return false
      }
      setTc(chosen)
      setSetupError(null)
      startGame(chosen)
    } else {
      setSetupError(null)
      startGame(null)
    }
    setStartToken((t) => t + 1)
    return true
  }

  const rematch = () => {
    startGame(activeTc)
    setStartToken((t) => t + 1)
  }

  const makeMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece) => {
      const chess = chessRef.current
      if (phase !== 'playing' || viewIndex !== moves.length) return
      const mover = chess.turn()
      const m = tryMove(chess, from, to, promotion)
      if (!m) return // illegal: the board only offers legal moves, but never trust the UI
      moveMade(mover)
      snapshots.current.push({ ...clockRef.current })
      const history = chess.history({ verbose: true })
      setMoves(history)
      setViewIndex(history.length)
      setDrawOffer(null)
      if (autoFlip) setOrientation(chess.turn())

      const end = getOutcome(chess)
      if (end) {
        finish(end)
      } else if (chess.inCheck()) {
        playSound('check')
      } else {
        playSound(m.isCapture() || m.isEnPassant() ? 'capture' : 'move')
      }
    },
    [phase, viewIndex, moves.length, moveMade, clockRef, autoFlip, finish],
  )

  // The board is playable straight away: the first move on the setup screen starts the game, then is played.
  const pendingMove = useRef<{ from: Square; to: Square; promotion?: PromotionPiece } | null>(null)
  useEffect(() => {
    if (phase === 'playing' && pendingMove.current) {
      const m = pendingMove.current
      pendingMove.current = null
      makeMove(m.from, m.to, m.promotion)
    }
  }, [phase, makeMove])
  const onBoardMove = (from: Square, to: Square, promotion?: PromotionPiece) => {
    if (phase === 'setup') {
      pendingMove.current = { from, to, promotion }
      if (!begin()) pendingMove.current = null
      return
    }
    makeMove(from, to, promotion)
  }

  const takeback = () => {
    const chess = chessRef.current
    if (phase !== 'playing' || !chess.undo()) return
    snapshots.current.pop()
    const history = chess.history({ verbose: true })
    const before = snapshots.current[snapshots.current.length - 1] ?? initialClock(activeTc?.baseSeconds ?? 0)
    restore(before, history.length >= 1 ? chess.turn() : null)
    setMoves(history)
    setViewIndex(history.length)
    setDrawOffer(null)
    if (autoFlip) setOrientation(chess.turn())
  }

  const resign = (side: Side) => finish({ result: side === 'w' ? 'black' : 'white', reason: 'resignation' })

  const gamePgn = () => {
    const chess = new Chess()
    moves.forEach((m) => chess.move(m.san))
    chess.setHeader('Event', 'chessmatey local game')
    chess.setHeader('Date', new Date().toISOString().slice(0, 10).replace(/-/g, '.'))
    if (outcome) chess.setHeader('Result', outcome.result === 'white' ? '1-0' : outcome.result === 'black' ? '0-1' : '1/2-1/2')
    return chess.pgn()
  }
  const copyPgn = async () => {
    const pgn = gamePgn()
    try {
      await navigator.clipboard.writeText(pgn)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      window.prompt('Copy the PGN:', pgn)
    }
  }

  // Arrow-key navigation through the move history.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phase === 'setup' || (e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.key === 'ArrowLeft') setViewIndex((v) => Math.max(0, v - 1))
      else if (e.key === 'ArrowRight') setViewIndex((v) => Math.min(moves.length, v + 1))
      else if (e.key === 'Home') setViewIndex(0)
      else if (e.key === 'End') setViewIndex(moves.length)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, moves.length])

  const top: Color = orientation === 'w' ? 'b' : 'w'
  const bottom: Color = orientation
  const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black')
  const lowMs = 20_000
  const canAct = phase === 'playing'

  const board = (
    <div className="relative">
      <Board
        fen={shownFen}
        orientation={orientation}
        movableColor={(canAct && live) || phase === 'setup' ? 'both' : null}
        lastMove={shownMove ? { from: shownMove.from, to: shownMove.to } : null}
        checkSquare={checkSquare} badges={badges}
        onMove={onBoardMove}
      />
      {phase === 'over' && outcome && showResult && (
        <div className="absolute inset-0 z-50 flex items-center justify-center rounded-xl bg-ink-950/70 p-4 backdrop-blur-sm" role="dialog" aria-label="Game result">
          <div className="fade-up card w-full max-w-xs text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-ink-400">Game over</p>
            <h2 className="mt-1 font-display text-3xl font-bold">{describeOutcome(outcome).headline}</h2>
            <p className="mt-1 text-sm text-ink-500 dark:text-ink-300">{describeOutcome(outcome).detail}</p>
            <p className="mt-3 text-xs text-ink-400">
              {moves.length} half-moves{activeTc ? ` · ${describeTimeControl(activeTc)} ${classifyTimeControl(activeTc)}` : ' · untimed'}
            </p>
            <div className="mt-5 grid gap-2">
              <button className="btn-primary" onClick={rematch}>
                Rematch
              </button>
              <button className="btn-secondary" onClick={() => openReview(gamePgn())}>
                Full game review
              </button>
              <button className="btn-secondary" onClick={copyPgn}>
                {copied ? 'PGN copied' : 'Copy PGN'}
              </button>
              <button className="btn-secondary" onClick={() => setShowResult(false)}>
                View board
              </button>
              <button className="btn-secondary" onClick={() => setPhase('setup')}>
                New game setup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,max(320px,min(640px,calc(100dvh-8.5rem))))_minmax(0,22rem)] lg:justify-center">
      <section className="mx-auto w-full max-w-[max(320px,min(640px,calc(100dvh-8.5rem)))] space-y-2" aria-label="Game board">
        <ClockFace
          label={sideName(top)}
          ms={activeTc ? clock[top] : null}
          active={phase === 'playing' && turn === top}
          low={clock[top] < lowMs}
        />
        {board}
        <ClockFace
          label={sideName(bottom)}
          ms={activeTc ? clock[bottom] : null}
          active={phase === 'playing' && turn === bottom}
          low={clock[bottom] < lowMs}
        />
      </section>

      <aside className="space-y-3">
        {phase === 'setup' ? (
          <div className="card fade-up space-y-5">
            <div>
              <h1 className="font-display text-2xl font-bold">Play on this device</h1>
              <p className="mt-1 text-sm text-ink-500 dark:text-ink-300">
                Two players, one screen. Every move is checked by a full chess rules engine. For online games and ratings, sign in.
              </p>
              <p className="mt-2 rounded-lg bg-gold-300/25 px-3 py-2 text-sm font-medium text-ink-800 dark:bg-gold-500/10 dark:text-gold-300">
                Just move a piece on the board to start, or pick a clock and press Start game.
              </p>
            </div>

            <div>
              <span className="label">Clock</span>
              <div className="flex flex-wrap gap-2">
                <button className={timed ? 'btn-secondary' : 'btn-primary'} onClick={() => setTimed(false)}>
                  Untimed
                </button>
                {PRESETS.map((p) => {
                  const selected = timed && p.tc.baseSeconds === Math.round(Number(customMin) * 60) && p.tc.incrementSeconds === Number(customInc)
                  return (
                    <button
                      key={p.label}
                      className={selected ? 'btn-primary' : 'btn-secondary'}
                      onClick={() => {
                        setTimed(true)
                        setCustomMin(String(p.tc.baseSeconds / 60))
                        setCustomInc(String(p.tc.incrementSeconds))
                      }}
                    >
                      {p.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {timed && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="cm-min">
                    Minutes per side
                  </label>
                  <input id="cm-min" className="input" inputMode="decimal" value={customMin} onChange={(e) => setCustomMin(e.target.value)} />
                </div>
                <div>
                  <label className="label" htmlFor="cm-inc">
                    Increment (sec)
                  </label>
                  <input id="cm-inc" className="input" inputMode="numeric" value={customInc} onChange={(e) => setCustomInc(e.target.value)} />
                </div>
                <p className="col-span-2 text-xs text-ink-400">
                  Counts as <strong>{classifyTimeControl({ baseSeconds: Math.round(Number(customMin) * 60) || 0, incrementSeconds: Math.round(Number(customInc)) || 0 })}</strong>.
                  White's clock starts after White's first move.
                </p>
              </div>
            )}
            {setupError && (
              <p role="alert" className="text-sm font-medium text-red-500">
                {setupError}
              </p>
            )}
            <button className="btn-primary w-full" onClick={() => begin()}>
              Start game
            </button>
          </div>
        ) : (
          <>
            <div className="card !p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <h2 className="text-sm font-bold uppercase tracking-wide text-ink-500 dark:text-ink-300">Moves</h2>
                <div className="flex gap-1" role="group" aria-label="Move navigation">
                  <button className="btn-secondary btn-sm" onClick={() => setViewIndex(0)} aria-label="First position" disabled={viewIndex === 0}>
                    ⏮
                  </button>
                  <button className="btn-secondary btn-sm" onClick={() => setViewIndex((v) => Math.max(0, v - 1))} aria-label="Previous move" disabled={viewIndex === 0}>
                    ◀
                  </button>
                  <button className="btn-secondary btn-sm" onClick={() => setViewIndex((v) => Math.min(moves.length, v + 1))} aria-label="Next move" disabled={live}>
                    ▶
                  </button>
                  <button className="btn-secondary btn-sm" onClick={() => setViewIndex(moves.length)} aria-label="Latest position" disabled={live}>
                    ⏭
                  </button>
                </div>
              </div>
              <MoveList sans={moves.map((m) => m.san)} current={viewIndex - 1} onSelect={(i) => setViewIndex(i + 1)} />
              {!live && phase === 'playing' && (
                <p className="mt-2 text-xs font-medium text-gold-600 dark:text-gold-400">Viewing history. Go to the latest move to continue playing.</p>
              )}
            </div>

            {drawOffer && canAct && (
              <div className="card fade-up flex items-center justify-between gap-3 !p-4" role="alert">
                <p className="text-sm font-medium">{sideName(drawOffer)} offers a draw. {sideName(drawOffer === 'w' ? 'b' : 'w')}, do you accept?</p>
                <div className="flex gap-2">
                  <button className="btn-primary !py-1.5" onClick={() => finish({ result: 'draw', reason: 'agreement' })}>
                    Accept
                  </button>
                  <button className="btn-secondary !py-1.5" onClick={() => setDrawOffer(null)}>
                    Decline
                  </button>
                </div>
              </div>
            )}

            <div className="card compact-actions space-y-2 !p-3">
              <div className="compact-actions grid grid-cols-2 gap-1.5">
                <button className="btn-secondary" onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}>
                  Flip board
                </button>
                <button className="btn-secondary" onClick={takeback} disabled={!canAct || moves.length === 0}>
                  Take back
                </button>
                <button className="btn-secondary" onClick={() => setDrawOffer(turn)} disabled={!canAct || drawOffer !== null}>
                  Offer draw ({sideName(turn)})
                </button>
                <button className="btn-danger" onClick={() => resign(turn)} disabled={!canAct}>
                  Resign ({sideName(turn)})
                </button>
              </div>
              <label className="flex items-center gap-2 text-sm text-ink-600 dark:text-ink-300">
                <input type="checkbox" checked={autoFlip} onChange={(e) => setAutoFlip(e.target.checked)} />
                Flip the board after every move
              </label>
              <button className="btn-secondary w-full" onClick={() => setPhase('setup')} style={{ padding: '0.4rem 0.75rem', fontSize: '0.8125rem' }}>
                {phase === 'over' ? 'New game' : 'Abandon and set up a new game'}
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  )
}

function tcFromInputs(tc: TimeControl): TimeControl | string {
  const err = validateTimeControl(tc)
  return err ?? tc
}
