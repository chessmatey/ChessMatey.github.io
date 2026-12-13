import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Chess, type Square } from 'chess.js'
import { Board } from '../components/Board'
import { Gate } from '../components/Gate'
import { checkedKingSquare, tryMove, type PromotionPiece } from '../lib/chess/engine'
import { uciToParts } from '../lib/engine/uci'
import { friendlyError, rpc, serverTime } from '../lib/online'
import { isSolverTurn } from '../lib/puzzles'
import { playSound } from '../lib/sound'

interface BattleRun { user_id: string; finished: boolean; ends_at: string; correct: number | null; strikes: number | null }
interface BattleState {
  id: string; status: 'open' | 'active' | 'finished' | 'cancelled'; code: string | null; seconds: number
  winner_id: string | null; me: string; creator: string; creator_id: string; opponent: string | null; opponent_id: string | null
  runs: BattleRun[]
}
interface BattleSummary { id: string; status: string; code: string | null; created_at: string; creator: string; opponent: string | null; winner_id: string | null }
interface RunPuzzle { id: string; fen: string; moves: string[]; rating: number }
interface RunStart { ends_at: string; seconds: number; next_index: number; correct: number; strikes: number; puzzles: RunPuzzle[] }

/* ───────────── lobby ───────────── */
export function BattleLobby() {
  const navigate = useNavigate()
  const [mine, setMine] = useState<BattleSummary[] | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try { setMine(await rpc<BattleSummary[]>('my_battles')) } catch (e) { setError((e as Error).message) }
  }, [])
  useEffect(() => { void load() }, [load])

  const create = async () => {
    setBusy(true); setError(null)
    try {
      const r = await rpc<{ id: string }>('create_battle')
      navigate(`/battle/${r.id}`)
    } catch (e) { setError(friendlyError((e as Error).message)) } finally { setBusy(false) }
  }
  const join = async () => {
    setBusy(true); setError(null)
    try {
      const id = await rpc<string>('join_battle', { p_code: code.trim() })
      navigate(`/battle/${id}`)
    } catch (e) { setError(friendlyError((e as Error).message)) } finally { setBusy(false) }
  }

  return (
    <Gate title="Puzzle battle">
      <div className="mx-auto max-w-2xl space-y-5">
        <div>
          <h1 className="font-display text-3xl font-bold">Puzzle battle</h1>
          <p className="text-sm text-ink-500 dark:text-ink-300">
            You and a friend get the same puzzles in the same order. Each of you plays your own three-minute run, whenever suits you; three wrong answers end a run.
            The higher score wins. The server times every run and checks every answer. Battles do not change ratings or XP.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="card space-y-3">
            <h2 className="font-display text-lg font-bold">Start a battle</h2>
            <p className="text-sm text-ink-500 dark:text-ink-300">You get a code to send to your opponent.</p>
            <button className="btn-primary" disabled={busy} onClick={create}>Create battle</button>
          </div>
          <div className="card space-y-3">
            <h2 className="font-display text-lg font-bold">Join with a code</h2>
            <label className="sr-only" htmlFor="b-code">Battle code</label>
            <input id="b-code" className="input font-mono uppercase tracking-widest" maxLength={6} value={code} placeholder="ABC123" onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <button className="btn-primary" disabled={busy || code.trim().length !== 6} onClick={join}>Join</button>
          </div>
        </div>
        {error && <p role="alert" className="card !border-red-500/40 text-sm font-medium text-red-500">{error}</p>}
        <div className="card !p-0 overflow-hidden">
          <h2 className="px-4 pt-4 font-display text-lg font-bold">Your battles</h2>
          {mine === null ? <div className="flex justify-center py-8"><span className="spinner" aria-label="Loading" /></div>
            : mine.length === 0 ? <p className="p-6 text-sm text-ink-500 dark:text-ink-300">No battles yet.</p>
            : (
              <ul className="mt-2">
                {mine.map((b) => (
                  <li key={b.id} className="border-t border-ink-200/70 dark:border-white/[.07]">
                    <Link to={`/battle/${b.id}`} className="flex items-center justify-between px-4 py-3 text-sm hover:bg-ink-50 dark:hover:bg-ink-800">
                      <span>{b.creator} vs {b.opponent ?? '…waiting'}{b.code ? <span className="ml-2 font-mono text-xs text-ink-400">{b.code}</span> : null}</span>
                      <span className="capitalize text-ink-400">{b.status}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
        </div>
      </div>
    </Gate>
  )
}

/* ───────────── a run ───────────── */
function Run({ start, battleId, offset, onDone }: { start: RunStart; battleId: string; offset: number; onDone: () => void }) {
  const chessRef = useRef(new Chess())
  const idxRef = useRef(1)
  const playedRef = useRef<string[]>([])
  const doneRef = useRef(false)
  const [pIndex, setPIndex] = useState(start.next_index)
  const [fen, setFen] = useState('')
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null)
  const [correct, setCorrect] = useState(start.correct)
  const [strikes, setStrikes] = useState(start.strikes)
  const [left, setLeft] = useState(() => Math.max(0, Date.parse(start.ends_at) - (Date.now() + offset)))
  const [busy, setBusy] = useState(false)
  const [orientation, setOrientation] = useState<'w' | 'b'>('w')
  const [error, setError] = useState<string | null>(null)

  const finish = useCallback(async () => {
    if (doneRef.current) return
    doneRef.current = true
    try { await rpc('battle_finish_run', { p_battle: battleId }) } catch { /* the server settles stale runs itself */ }
    onDone()
  }, [battleId, onDone])

  // countdown on the server's clock
  useEffect(() => {
    const t = window.setInterval(() => {
      const ms = Math.max(0, Date.parse(start.ends_at) - (Date.now() + offset))
      setLeft(ms)
      if (ms <= 0) void finish()
    }, 200)
    return () => window.clearInterval(t)
  }, [start.ends_at, offset, finish])

  const puzzle = start.puzzles[pIndex]

  // set up the current puzzle: opponent's first move is played automatically
  useEffect(() => {
    if (!puzzle) return
    chessRef.current = new Chess(puzzle.fen)
    idxRef.current = 1
    playedRef.current = []
    setOrientation(chessRef.current.turn() === 'w' ? 'b' : 'w')
    setFen(puzzle.fen)
    setLastMove(null)
    const timer = window.setTimeout(() => {
      try {
        const p = uciToParts(puzzle.moves[0])
        const m = chessRef.current.move({ from: p.from, to: p.to, promotion: p.promotion })
        setFen(chessRef.current.fen()); setLastMove({ from: m.from, to: m.to })
      } catch { setError('This puzzle has invalid data.') }
    }, 350)
    return () => window.clearTimeout(timer)
  }, [puzzle])

  const submit = async (moves: string[]) => {
    setBusy(true); setError(null)
    try {
      const r = await rpc<{ ok?: boolean; correct: number; strikes: number; finished: boolean }>('battle_answer', { p_battle: battleId, p_index: pIndex, p_moves: moves })
      setCorrect(r.correct); setStrikes(r.strikes)
      playSound(r.ok ? 'move' : 'check')
      if (r.finished) { doneRef.current = true; onDone() } else setPIndex((i) => i + 1)
    } catch (e) {
      setError(friendlyError((e as Error).message))
    } finally { setBusy(false) }
  }

  const onMove = (from: Square, to: Square, promotion?: PromotionPiece) => {
    if (busy || !puzzle || doneRef.current || !isSolverTurn(idxRef.current)) return
    const trial = new Chess(chessRef.current.fen())
    const mv = tryMove(trial, from, to, promotion)
    if (!mv) return
    const uci = from + to + (promotion ?? '')
    const expected = puzzle.moves[idxRef.current]
    if (uci !== expected) { void submit([...playedRef.current, uci]); return } // a wrong answer is a strike
    chessRef.current = trial
    playedRef.current.push(uci)
    idxRef.current++
    setFen(trial.fen()); setLastMove({ from: mv.from, to: mv.to })
    if (idxRef.current >= puzzle.moves.length) { void submit(playedRef.current); return }
    // opponent's reply
    window.setTimeout(() => {
      try {
        const p = uciToParts(puzzle.moves[idxRef.current])
        const m = chessRef.current.move({ from: p.from, to: p.to, promotion: p.promotion })
        idxRef.current++
        setFen(chessRef.current.fen()); setLastMove({ from: m.from, to: m.to })
      } catch { setError('This puzzle has invalid data.') }
    }, 300)
  }

  const secs = Math.ceil(left / 1000)
  return (
    <div className="mx-auto grid max-w-4xl items-start gap-6 lg:grid-cols-[minmax(0,520px)_1fr]">
      <div>
        {puzzle ? (
          <Board fen={fen || puzzle.fen} orientation={orientation} movableColor={busy ? null : orientation} lastMove={lastMove}
            checkSquare={fen ? checkedKingSquare(new Chess(fen)) : null} onMove={onMove} />
        ) : (
          <div className="card text-center"><p className="font-semibold">You solved the whole set.</p><button className="btn-primary mt-3" onClick={() => void finish()}>Finish run</button></div>
        )}
      </div>
      <div className="space-y-3">
        <div className="card text-center">
          <p className={`font-mono text-5xl font-bold tabular-nums ${secs <= 10 ? 'text-red-500' : ''}`} role="timer" aria-live="off">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</p>
          <p className="mt-2 text-sm">Score <strong>{correct}</strong> · Strikes <strong>{strikes}</strong>/3</p>
          <p className="mt-1 text-xs text-ink-400">Find the best move for {orientation === 'w' ? 'White' : 'Black'}. A wrong move is a strike.</p>
        </div>
        {error && <p role="alert" className="card !border-red-500/40 text-sm text-red-500">{error}</p>}
        <button className="btn-secondary w-full" onClick={() => { if (window.confirm('End your run now?')) void finish() }}>End my run</button>
      </div>
    </div>
  )
}

/* ───────────── battle page ───────────── */
export default function PuzzleBattle() {
  const { id = '' } = useParams()
  const [state, setState] = useState<BattleState | null>(null)
  const [run, setRun] = useState<RunStart | null>(null)
  const [offset, setOffset] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const load = useCallback(async () => {
    try { setState(await rpc<BattleState>('battle_state', { p_battle: id })) } catch (e) { setError(friendlyError((e as Error).message)) }
  }, [id])
  useEffect(() => {
    void load()
    const t = window.setInterval(() => void load(), 5000)
    return () => window.clearInterval(t)
  }, [load])

  const begin = async () => {
    setError(null)
    try {
      const [r, ts] = await Promise.all([rpc<RunStart>('battle_start_run', { p_battle: id }), serverTime().catch(() => null)])
      if (ts) setOffset(Date.parse(ts) - Date.now())
      setRun(r)
    } catch (e) { setError(friendlyError((e as Error).message)); void load() }
  }

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1500) } catch { window.prompt('Copy this:', text) }
  }

  return (
    <Gate title="Puzzle battle">
      {run ? (
        <Run start={run} battleId={id} offset={offset} onDone={() => { setRun(null); void load() }} />
      ) : !state ? (
        error ? <div className="card mx-auto max-w-md text-center" role="alert"><p className="text-sm text-red-500">{error}</p><Link to="/battle" className="btn-primary mt-4">Back</Link></div>
          : <div className="flex justify-center py-24"><span className="spinner !h-8 !w-8" aria-label="Loading" /></div>
      ) : (
        <BattleSummaryView state={state} error={error} copied={copied} onCopy={copy} onStart={begin} />
      )}
    </Gate>
  )
}

function BattleSummaryView({ state, error, copied, onCopy, onStart }: { state: BattleState; error: string | null; copied: boolean; onCopy: (t: string) => void; onStart: () => void }) {
  const myRun = state.runs.find((r) => r.user_id === state.me)
  const theirRun = state.runs.find((r) => r.user_id !== state.me)
  const opponentName = state.me === state.creator_id ? state.opponent : state.creator
  const iWon = state.winner_id === state.me
  return (
    <div className="card mx-auto max-w-md space-y-4 text-center">
      <h1 className="font-display text-2xl font-bold">{state.creator} vs {state.opponent ?? '…'}</h1>
      {state.status === 'open' && (
        <>
          <p className="text-sm text-ink-500 dark:text-ink-300">Send this code to your opponent. The battle starts when they join.</p>
          <p className="font-mono text-4xl font-bold tracking-[0.3em]">{state.code}</p>
          <button className="btn-secondary" onClick={() => onCopy(state.code ?? '')}>{copied ? 'Copied' : 'Copy code'}</button>
        </>
      )}
      {state.status === 'active' && (
        <>
          {!myRun ? (
            <>
              <p className="text-sm text-ink-500 dark:text-ink-300">You have {Math.round(state.seconds / 60)} minutes and three strikes. The clock starts the moment you press the button, and you only get one run.</p>
              <button className="btn-primary" onClick={onStart}>Start my run</button>
            </>
          ) : myRun.finished ? (
            <p className="text-sm">Your run is done: <strong>{myRun.correct}</strong> correct, {myRun.strikes} strikes. {theirRun?.finished ? 'Waiting for the result…' : `Waiting for ${opponentName ?? 'your opponent'} to play their run. Their score stays hidden until they finish.`}</p>
          ) : (
            <>
              <p className="text-sm">Your run is still in progress.</p>
              <button className="btn-primary" onClick={onStart}>Resume my run</button>
            </>
          )}
        </>
      )}
      {state.status === 'finished' && (
        <>
          <p className="font-display text-3xl font-bold">{state.winner_id === null ? 'Draw' : iWon ? 'You won' : `${opponentName ?? 'Opponent'} won`}</p>
          <table className="mx-auto text-sm">
            <tbody>
              {state.runs.map((r) => (
                <tr key={r.user_id}><td className="pr-4 text-left">{r.user_id === state.creator_id ? state.creator : state.opponent}</td><td className="font-bold">{r.correct ?? 0}</td><td className="pl-3 text-ink-400">({r.strikes ?? 0} strikes)</td></tr>
              ))}
              {state.runs.length < 2 && <tr><td colSpan={3} className="text-xs text-ink-400">One player never played, so the other won by forfeit.</td></tr>}
            </tbody>
          </table>
        </>
      )}
      {state.status === 'cancelled' && <p className="text-sm text-ink-500">This battle was cancelled.</p>}
      {error && <p role="alert" className="text-sm font-medium text-red-500">{error}</p>}
      <Link to="/battle" className="btn-secondary">All battles</Link>
    </div>
  )
}
