import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Chess, type Color, type Move, type Square } from 'chess.js'
import { Board } from '../components/Board'
import { ClockFace } from '../components/ClockFace'
import { MoveList } from '../components/MoveList'
import { useGameClock } from '../hooks/useGameClock'
import {
  START_FEN, checkedKingSquare, describeOutcome, getOutcome, timeoutOutcome, tryMove, type Outcome, type PromotionPiece,
} from '../lib/chess/engine'
import { EngineUnavailableError, LEVELS, StockfishClient, type Level } from '../lib/engine/stockfish'
import { ANALYSIS_KEY } from '../lib/engine/analysis'
import { openReview } from '../lib/review'
import { uciToParts } from '../lib/engine/uci'
import { playSound } from '../lib/sound'
import { initialClock, type ClockState, type Side } from '../../shared/clock.ts'
import { PRESETS, describeTimeControl, type TimeControl } from '../../shared/timeControl.ts'
import { endBadges } from '../lib/chess/badges'

type Phase = 'setup' | 'playing' | 'over'

export default function Computer() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  // Optional custom start position (from the board editor): ignored unless it is a legal, unfinished position.
  const startFen = useMemo(() => {
    const f = params.get('fen')
    if (!f) return START_FEN
    try {
      const c = new Chess(f)
      return getOutcome(c) ? START_FEN : c.fen()
    } catch {
      return START_FEN
    }
  }, [params])
  const chessRef = useRef(new Chess())
  const engineRef = useRef<StockfishClient | null>(null)
  const tokenRef = useRef(0)
  const phaseRef = useRef<Phase>('setup')
  const snapshots = useRef<ClockState[]>([])

  const [phase, setPhase] = useState<Phase>('setup')
  const [level, setLevel] = useState<Level>(LEVELS[2])
  const [colorChoice, setColorChoice] = useState<'w' | 'b' | 'random'>('w')
  const [timed, setTimed] = useState(false)
  const [tc, setTc] = useState<TimeControl>({ baseSeconds: 600, incrementSeconds: 0 })
  const [userColor, setUserColor] = useState<Color>('w')
  const [moves, setMoves] = useState<Move[]>([])
  const [viewIndex, setViewIndex] = useState(0)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [showResult, setShowResult] = useState(true)
  const [thinking, setThinking] = useState(false)
  const [loadingEngine, setLoadingEngine] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [startToken, setStartToken] = useState(0)
  const handledToken = useRef(0)
  const pendingMove = useRef<{ from: Square; to: Square; promotion?: PromotionPiece } | null>(null)
  const onMoveRef = useRef<(from: Square, to: Square, promotion?: PromotionPiece) => void>(() => undefined)

  const activeTc = timed ? tc : null
  const setPhaseBoth = (p: Phase) => { phaseRef.current = p; setPhase(p) }

  useEffect(() => () => { tokenRef.current++; engineRef.current?.terminate(); engineRef.current = null }, [])

  const finish = useCallback((o: Outcome) => {
    tokenRef.current++ // ignore any engine reply still in flight
    engineRef.current?.stop()
    setThinking(false)
    setOutcome(o)
    setPhaseBoth('over')
    setShowResult(true)
    playSound('end')
  }, [])

  const handleFlag = useCallback((side: Side) => {
    if (phaseRef.current === 'playing') finish(timeoutOutcome(chessRef.current, side))
  }, [finish])
  const { clock, clockRef, reset, stop, moveMade, restore } = useGameClock(activeTc, handleFlag)
  useEffect(() => { if (phase === 'over') stop() }, [phase, stop])

  const sync = () => {
    const history = chessRef.current.history({ verbose: true })
    setMoves(history)
    setViewIndex(history.length)
  }

  const afterMove = useCallback((m: Move, mover: Color) => {
    const chess = chessRef.current
    moveMade(mover)
    snapshots.current.push({ ...clockRef.current })
    sync()
    const end = getOutcome(chess)
    if (end) finish(end)
    else playSound(chess.inCheck() ? 'check' : m.isCapture() || m.isEnPassant() ? 'capture' : 'move')
    return end
  }, [moveMade, clockRef, finish])

  const requestEngineMove = useCallback(async () => {
    const engine = engineRef.current
    const chess = chessRef.current
    if (!engine || phaseRef.current !== 'playing') return
    const token = ++tokenRef.current
    setThinking(true)
    try {
      const res = await engine.bestMove(chess.fen(), level)
      if (token !== tokenRef.current || phaseRef.current !== 'playing') return
      setThinking(false)
      if (!res.bestMove) return
      const p = uciToParts(res.bestMove)
      const mover = chess.turn()
      const m = tryMove(chess, p.from as Square, p.to as Square, p.promotion as PromotionPiece | undefined)
      if (!m) { setError('The engine returned an illegal move. Please restart the game.'); return }
      afterMove(m, mover)
    } catch (e) {
      if (token === tokenRef.current) { setThinking(false); setError((e as Error).message) }
    }
  }, [level, afterMove])

  // After a game starts (and the clock is reset), let the engine open if the player is Black.
  useEffect(() => {
    if (startToken === handledToken.current) return
    handledToken.current = startToken
    reset()
    if (chessRef.current.turn() !== userColor && phaseRef.current === 'playing') void requestEngineMove()
    // the person moved a piece on the setup board: that move starts the game, so play it now
    const queued = pendingMove.current
    pendingMove.current = null
    if (queued && phaseRef.current === 'playing') onMoveRef.current(queued.from, queued.to, queued.promotion)
  }, [startToken, reset, userColor, requestEngineMove])

  const start = async () => {
    setError(null)
    setLoadingEngine(true)
    try {
      engineRef.current ??= await StockfishClient.create()
    } catch (e) {
      setLoadingEngine(false)
      setError(e instanceof EngineUnavailableError ? e.message : `Could not start the engine: ${(e as Error).message}`)
      return
    }
    setLoadingEngine(false)
    tokenRef.current++
    const color: Color = colorChoice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : colorChoice
    chessRef.current = new Chess(startFen)
    snapshots.current = [initialClock(activeTc?.baseSeconds ?? 0)]
    setUserColor(color)
    setMoves([]); setViewIndex(0); setOutcome(null); setThinking(false); setShowResult(true)
    setPhaseBoth('playing')
    setStartToken((t) => t + 1)
  }

  const onMove = (from: Square, to: Square, promotion?: PromotionPiece) => {
    const chess = chessRef.current
    if (phaseRef.current === 'setup' && !loadingEngine) {
      pendingMove.current = { from, to, promotion }
      void start().then(() => { if (phaseRef.current === 'setup') pendingMove.current = null }) // engine failed to start
      return
    }
    if (phaseRef.current !== 'playing' || thinking || chess.turn() !== userColor) return
    const mover = chess.turn()
    const m = tryMove(chess, from, to, promotion)
    if (!m) return
    if (!afterMove(m, mover) && phaseRef.current === 'playing') void requestEngineMove()
  }

  onMoveRef.current = onMove

  const takeback = () => {
    const chess = chessRef.current
    if (phaseRef.current !== 'playing' || thinking || chess.history().length === 0) return
    do {
      chess.undo()
      snapshots.current.pop()
    } while (chess.turn() !== userColor && chess.history().length > 0)
    const history = chess.history({ verbose: true })
    restore(snapshots.current[snapshots.current.length - 1] ?? initialClock(activeTc?.baseSeconds ?? 0), history.length >= 1 ? chess.turn() : null)
    setMoves(history); setViewIndex(history.length)
    if (chess.turn() !== userColor) void requestEngineMove()
  }

  const resign = () => finish({ result: userColor === 'w' ? 'black' : 'white', reason: 'resignation' })

  const gamePgn = () => {
    const chess = new Chess(startFen)
    moves.forEach((m) => chess.move(m.san))
    chess.setHeader('Event', 'chessmatey vs computer')
    chess.setHeader('White', userColor === 'w' ? 'You' : `Stockfish (${level.label})`)
    chess.setHeader('Black', userColor === 'b' ? 'You' : `Stockfish (${level.label})`)
    if (outcome) chess.setHeader('Result', outcome.result === 'white' ? '1-0' : outcome.result === 'black' ? '0-1' : '1/2-1/2')
    return chess.pgn()
  }
  const analyse = () => {
    try { sessionStorage.setItem(ANALYSIS_KEY, gamePgn()) } catch { /* analysis page will ask for a PGN instead */ }
    navigate('/analysis')
  }
  const fullReview = () => openReview(gamePgn())

  const fens = useMemo(() => [startFen, ...moves.map((m) => m.after)], [startFen, moves])
  const live = viewIndex === moves.length
  const shownFen = fens[Math.min(viewIndex, fens.length - 1)]
  const shownMove = viewIndex > 0 ? moves[viewIndex - 1] : null
  const checkSquare = useMemo(() => checkedKingSquare(new Chess(shownFen)), [shownFen])
  const badges = useMemo(() => endBadges(shownFen), [shownFen])
  const turn = chessRef.current.turn()
  const top: Color = userColor === 'w' ? 'b' : 'w'
  const engineName = `Stockfish · ${level.label}`
  const canPlay = phase === 'playing' && live && !thinking && turn === userColor
  // Before the game starts the board is already playable (as White) so that a first move just starts it.
  const setupCanMove = phase === 'setup' && colorChoice === 'w' && !loadingEngine && new Chess(startFen).turn() === 'w'

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,max(320px,min(640px,calc(100dvh-8.5rem))))_minmax(0,22rem)] lg:justify-center">
      <section className="mx-auto w-full max-w-[max(320px,min(640px,calc(100dvh-8.5rem)))] space-y-2" aria-label="Game board">
        <ClockFace label={engineName} sub={thinking ? 'thinking…' : undefined} ms={activeTc ? clock[top] : null} active={phase === 'playing' && turn === top} low={clock[top] < 20_000} />
        <div className="relative">
          <Board fen={shownFen} orientation={userColor} movableColor={canPlay ? userColor : setupCanMove ? 'w' : null}
            lastMove={shownMove ? { from: shownMove.from, to: shownMove.to } : null} checkSquare={checkSquare} badges={badges} onMove={onMove} />
          {phase === 'over' && outcome && showResult && (
            <div className="absolute inset-0 z-50 flex items-center justify-center rounded-xl bg-ink-950/70 p-4 backdrop-blur-sm" role="dialog" aria-label="Game result">
              <div className="fade-up card w-full max-w-xs text-center">
                <p className="text-xs font-semibold uppercase tracking-widest text-ink-400">Game over</p>
                <h2 className="mt-1 font-display text-3xl font-bold">{outcome.result === 'draw' ? 'Draw' : (outcome.result === 'white') === (userColor === 'w') ? 'You win' : 'You lose'}</h2>
                <p className="mt-1 text-sm text-ink-500 dark:text-ink-300">{describeOutcome(outcome).detail}</p>
                <div className="mt-5 grid gap-2">
                  <button className="btn-primary" onClick={start}>Play again</button>
                  <button className="btn-secondary" onClick={fullReview}>Full game review</button>
                  <button className="btn-secondary" onClick={analyse}>Quick analysis</button>
                  <button className="btn-secondary" onClick={() => setShowResult(false)}>View board</button>
                  <button className="btn-secondary" onClick={() => setPhaseBoth('setup')}>Change settings</button>
                </div>
              </div>
            </div>
          )}
        </div>
        <ClockFace label="You" ms={activeTc ? clock[userColor] : null} active={phase === 'playing' && turn === userColor} low={clock[userColor] < 20_000} />
      </section>

      <aside className="space-y-3">
        {phase === 'setup' ? (
          <div className="card fade-up space-y-5">
            <div>
              <h1 className="font-display text-2xl font-bold">Play the computer</h1>
              <p className="mt-1 text-sm text-ink-500 dark:text-ink-300">Powered by the real Stockfish engine, running in your browser. Nothing is sent to a server.</p>
              {startFen !== START_FEN && <p className="mt-2 rounded-lg bg-gold-300/25 px-3 py-2 text-xs font-medium">Custom position from the board editor. <button className="underline" onClick={() => navigate('/computer')}>Use the normal start instead</button></p>}
            </div>
            <div>
              <span className="label">Difficulty</span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label="Difficulty">
                {LEVELS.map((l) => (
                  <button key={l.id} className={level.id === l.id ? 'btn-primary' : 'btn-secondary'} aria-pressed={level.id === l.id} onClick={() => setLevel(l)}>{l.label}</button>
                ))}
              </div>
              <p className="mt-2 text-xs text-ink-400">{level.blurb}</p>
            </div>
            <div>
              <span className="label">Play as</span>
              <div className="flex gap-2" role="group" aria-label="Colour">
                {([['w', 'White'], ['b', 'Black'], ['random', 'Random']] as const).map(([v, label]) => (
                  <button key={v} className={colorChoice === v ? 'btn-primary' : 'btn-secondary'} aria-pressed={colorChoice === v} onClick={() => setColorChoice(v)}>{label}</button>
                ))}
              </div>
            </div>
            <div>
              <span className="label">Clock</span>
              <div className="flex flex-wrap gap-2">
                <button className={!timed ? 'btn-primary' : 'btn-secondary'} onClick={() => setTimed(false)}>Untimed</button>
                {PRESETS.filter((p) => p.tc.baseSeconds >= 180).map((p) => (
                  <button key={p.label} className={timed && tc.baseSeconds === p.tc.baseSeconds && tc.incrementSeconds === p.tc.incrementSeconds ? 'btn-primary' : 'btn-secondary'}
                    onClick={() => { setTimed(true); setTc(p.tc) }}>{p.label}</button>
                ))}
              </div>
              {timed && <p className="mt-2 text-xs text-ink-400">{describeTimeControl(tc)}. The engine's thinking time comes off its clock.</p>}
            </div>
            {error && <p role="alert" className="text-sm font-medium text-red-500">{error}</p>}
            <p className="rounded-lg bg-gold-300/25 px-3 py-2 text-sm font-medium text-ink-800 dark:bg-gold-500/10 dark:text-gold-300">
              {colorChoice === 'w' ? 'Just move a piece on the board to start, or press Start game.' : 'Press Start game to begin.'}
            </p>
            <button className="btn-primary w-full" onClick={start} disabled={loadingEngine}>{loadingEngine ? <><span className="spinner" /> Loading engine…</> : 'Start game'}</button>
          </div>
        ) : (
          <>
            <div className="card !p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <h2 className="text-sm font-bold uppercase tracking-wide text-ink-500 dark:text-ink-300">Moves</h2>
                <div className="flex gap-1" role="group" aria-label="Move navigation">
                  <button className="btn-secondary btn-sm" onClick={() => setViewIndex(0)} disabled={viewIndex === 0} aria-label="First position">⏮</button>
                  <button className="btn-secondary btn-sm" onClick={() => setViewIndex((v) => Math.max(0, v - 1))} disabled={viewIndex === 0} aria-label="Previous move">◀</button>
                  <button className="btn-secondary btn-sm" onClick={() => setViewIndex((v) => Math.min(moves.length, v + 1))} disabled={live} aria-label="Next move">▶</button>
                  <button className="btn-secondary btn-sm" onClick={() => setViewIndex(moves.length)} disabled={live} aria-label="Latest position">⏭</button>
                </div>
              </div>
              <MoveList sans={moves.map((m) => m.san)} current={viewIndex - 1} onSelect={(i) => setViewIndex(i + 1)} />
            </div>
            {error && <p role="alert" className="card !border-red-500/40 text-sm font-medium text-red-500">{error}</p>}
            <div className="card compact-actions grid grid-cols-2 gap-1.5 !p-3">
              <button className="btn-secondary" onClick={takeback} disabled={phase !== 'playing' || thinking || moves.length === 0}>Take back</button>
              <button className="btn-danger" onClick={resign} disabled={phase !== 'playing'}>Resign</button>
              <button className="btn-secondary" onClick={start} disabled={loadingEngine}>Restart</button>
              <button className="btn-secondary" onClick={fullReview} disabled={moves.length < 2}>Review</button>
              <button className="btn-secondary col-span-2" onClick={() => { tokenRef.current++; engineRef.current?.stop(); setThinking(false); setPhaseBoth('setup') }}>Change settings</button>
            </div>
          </>
        )}
      </aside>
    </div>
  )
}
