import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Chess, type Square } from 'chess.js'
import { Board } from '../components/Board'
import { checkedKingSquare, tryMove, type PromotionPiece } from '../lib/chess/engine'
import { uciToParts } from '../lib/engine/uci'
import { useAuth } from '../lib/auth'
import { THEME_FILTERS, THEME_INFO, isSolverTurn, solverMoves, themeLabel, type Puzzle } from '../lib/puzzles'
import { playSound } from '../lib/sound'
import { backendConfigured, supabase } from '../lib/supabase'

type Status = 'loading' | 'empty' | 'playing' | 'solved' | 'failed' | 'error'
interface Result { before: number; after: number }

const BEST_KEY = 'chessmatey.puzzle.bestStreak'
const readBest = () => { try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 } }

export default function Puzzles() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const daily = params.get('daily') === '1'
  const [theme, setTheme] = useState<string>('')
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [fen, setFen] = useState('')
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null)
  const [hint, setHint] = useState<Square | null>(null)
  const [usedHint, setUsedHint] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [solution, setSolution] = useState<string[] | null>(null)
  const [streak, setStreak] = useState(0)
  const [best, setBest] = useState(readBest)
  const [busy, setBusy] = useState(false)
  const [practice, setPractice] = useState(false)

  const chessRef = useRef(new Chess())
  const idxRef = useRef(1)
  const playedRef = useRef<string[]>([])
  const failedRef = useRef(false)
  const submittedRef = useRef(false)
  const timers = useRef<number[]>([])
  const userColor = useRef<'w' | 'b'>('w')
  const [orientation, setOrientation] = useState<'w' | 'b'>('w')

  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)) }
  const clearTimers = () => { timers.current.forEach((t) => window.clearTimeout(t)); timers.current = [] }
  useEffect(() => clearTimers, [])

  const playUci = (uci: string) => {
    const p = uciToParts(uci)
    const m = chessRef.current.move({ from: p.from, to: p.to, promotion: p.promotion })
    setFen(chessRef.current.fen())
    setLastMove({ from: m.from, to: m.to })
    playSound(chessRef.current.inCheck() ? 'check' : m.isCapture() ? 'capture' : 'move')
    return m
  }

  const begin = useCallback((p: Puzzle, practiceMode = false) => {
    clearTimers()
    chessRef.current = new Chess(p.fen)
    idxRef.current = 1
    playedRef.current = []
    failedRef.current = practiceMode
    submittedRef.current = practiceMode
    userColor.current = chessRef.current.turn() === 'w' ? 'b' : 'w' // the solver is the side AFTER the opponent's first move
    setOrientation(userColor.current)
    setPuzzle(p); setPractice(practiceMode)
    setFen(p.fen); setLastMove(null); setHint(null); setUsedHint(false); setMessage(null); setResult(null); setSolution(null)
    setStatus('playing')
    later(() => { try { playUci(p.moves[0]) } catch { setStatus('error'); setMessage('This puzzle has invalid data.') } }, 500)
  }, [])

  const loadNext = useCallback(async () => {
    if (!supabase) return setStatus('empty')
    setStatus('loading'); setMessage(null)
    const { data, error } = daily ? await supabase.rpc('daily_puzzle') : await supabase.rpc('next_puzzle', { p_theme: theme || null })
    if (error) { setStatus('error'); setMessage(error.message); return }
    if (!data) return setStatus('empty')
    begin(data as Puzzle)
  }, [begin, daily, theme])

  useEffect(() => { void loadNext() }, [loadNext])

  const submit = async (solved: boolean) => {
    if (!supabase || !user || submittedRef.current || !puzzle) return
    submittedRef.current = true
    const { data, error } = await supabase.rpc('submit_puzzle', { p_puzzle: puzzle.id, p_moves: playedRef.current, p_used_hint: usedHint })
    if (error) return setMessage(error.message)
    const r = data as { counted: boolean; rating_before?: number; rating_after?: number; solved?: boolean }
    if (r.counted && r.rating_before != null && r.rating_after != null) setResult({ before: r.rating_before, after: r.rating_after })
    if (r.counted && r.solved !== solved) setMessage('The server did not accept that solution as correct.')
  }

  const fail = (why: string) => {
    failedRef.current = true
    setStatus('failed'); setMessage(why); setStreak(0)
    void submit(false)
  }

  const onMove = (from: Square, to: Square, promotion?: PromotionPiece) => {
    if (status !== 'playing' || !puzzle || busy || !isSolverTurn(idxRef.current)) return
    const uci = from + to + (promotion ?? '')
    const trial = new Chess(chessRef.current.fen())
    if (!tryMove(trial, from, to, promotion)) return
    setHint(null)
    if (uci !== puzzle.moves[idxRef.current]) {
      playSound('move')
      setMessage("That's not the move. Try another, or show the solution.")
      if (!failedRef.current) fail("That's not the move.")
      else setMessage("That's not the move. Try again.")
      return
    }
    playUci(uci)
    playedRef.current.push(uci)
    idxRef.current++
    if (idxRef.current >= puzzle.moves.length) {
      setStatus('solved'); setMessage(null)
      const clean = !failedRef.current && !usedHint
      if (clean) setStreak((s) => { const n = s + 1; if (n > best) { setBest(n); try { localStorage.setItem(BEST_KEY, String(n)) } catch { /* ignore */ } } return n })
      else if (!failedRef.current) setStreak(0)
      void submit(true)
      return
    }
    setBusy(true)
    later(() => { playUci(puzzle.moves[idxRef.current]); idxRef.current++; setBusy(false) }, 450)
  }

  const showHint = () => {
    if (!puzzle || status !== 'playing') return
    setHint(puzzle.moves[idxRef.current].slice(0, 2) as Square)
    setUsedHint(true)
  }

  const showSolution = () => {
    if (!puzzle) return
    const c = new Chess(puzzle.fen)
    const sans: string[] = []
    for (const [i, u] of puzzle.moves.entries()) {
      const p = uciToParts(u)
      sans.push((i === 0 ? '(opponent) ' : '') + c.move({ from: p.from, to: p.to, promotion: p.promotion }).san)
    }
    setSolution(sans)
    if (!failedRef.current) { failedRef.current = true; setStreak(0); void submit(false) }
  }

  if (!backendConfigured) {
    return (
      <div className="card mx-auto max-w-md text-center">
        <h1 className="font-display text-2xl font-bold">Puzzles</h1>
        <p className="mt-2 text-sm text-ink-500 dark:text-ink-300">Puzzles are served from the database. Connect a Supabase project and import a puzzle set (see the README).</p>
      </div>
    )
  }

  const total = puzzle ? solverMoves(puzzle.moves).length : 0
  const done = playedRef.current.length

  return (
    <div className="mx-auto grid max-w-5xl items-start gap-6 lg:grid-cols-[minmax(0,560px)_1fr]">
      <div className="mx-auto w-full max-w-[max(300px,min(560px,calc(100dvh-14rem)))]">
        {status === 'loading' ? (
          <div className="flex aspect-square items-center justify-center rounded-xl bg-ink-100 dark:bg-ink-800"><span className="spinner !h-8 !w-8" aria-label="Loading puzzle" /></div>
        ) : status === 'empty' ? (
          <div className="card aspect-square !p-8 text-center">
            <h2 className="font-display text-xl font-bold">No puzzles {theme ? 'for this theme' : 'available'}</h2>
            <p className="mt-2 text-sm text-ink-500 dark:text-ink-300">{theme ? 'Try another theme.' : 'The puzzle table is empty. Import a puzzle set with "npm run import-puzzles" (see the README).'}</p>
          </div>
        ) : (
          <Board fen={fen || new Chess().fen()} orientation={orientation} movableColor={status === 'playing' && !busy ? userColor.current : null}
            lastMove={hint ? { from: hint, to: hint } : lastMove} checkSquare={fen ? checkedKingSquare(new Chess(fen)) : null} onMove={onMove} />
        )}
      </div>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="font-display text-3xl font-bold">{daily ? 'Daily puzzle' : 'Puzzles'}</h1>
            {puzzle && <p className="text-sm text-ink-500 dark:text-ink-300">Puzzle Elo {puzzle.rating} · {userColor.current === 'w' ? 'White' : 'Black'} to move</p>}
          </div>
          <div className="text-right text-xs text-ink-400"><p>Streak <strong className="text-base text-ink-900 dark:text-white">{streak}</strong></p><p>Best {best}</p></div>
        </div>

        {!daily && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Theme">
            <button className={`${theme === '' ? 'btn-primary' : 'btn-secondary'} !px-3 !py-1.5`} onClick={() => setTheme('')}>Any</button>
            {THEME_FILTERS.map((t) => <button key={t} className={`${theme === t ? 'btn-primary' : 'btn-secondary'} !px-3 !py-1.5`} onClick={() => setTheme(t)}>{themeLabel(t)}</button>)}
          </div>
        )}

        {puzzle && status !== 'empty' && status !== 'loading' && (
          <div className="card space-y-3" aria-live="polite">
            {status === 'playing' && <p className="font-semibold">{done === 0 ? 'Find the best move.' : `Good. Move ${done + 1} of ${total}.`}</p>}
            {status === 'solved' && <p className="font-semibold text-mint-600">✓ Solved{usedHint ? ' (with a hint)' : failedRef.current ? ' (after a mistake)' : ''}!</p>}
            {status === 'failed' && <p className="font-semibold text-red-500">✗ Not solved</p>}
            {message && <p className={`text-sm font-medium ${status === 'error' ? 'text-red-500' : 'text-ink-600 dark:text-ink-300'}`}>{message}</p>}
            {result && <p className="text-sm">Puzzle Elo <strong>{Math.round(result.before)}</strong> → <strong className={result.after >= result.before ? 'text-mint-600' : 'text-red-500'}>{Math.round(result.after)}</strong> ({result.after >= result.before ? '+' : ''}{Math.round(result.after - result.before)})</p>}
            {!user && (status === 'solved' || status === 'failed') && <p className="text-xs text-ink-400"><Link to="/login" className="font-semibold text-gold-600">Sign in</Link> to earn a puzzle Elo and track progress.</p>}
            {practice && <p className="text-xs text-ink-400">Practice attempt: it does not change your Elo.</p>}
            {solution && <p className="font-mono text-sm">{solution.join(' ')}</p>}
            {(status === 'solved' || status === 'failed') && (
              <div className="space-y-2 border-t border-ink-200/70 pt-3 dark:border-white/[.07]">
                <h2 className="text-xs font-bold uppercase tracking-wide text-ink-400">What to look for</h2>
                <ul className="space-y-1 text-sm">
                  {puzzle.themes.filter((t) => THEME_INFO[t]).slice(0, 4).map((t) => <li key={t}><strong>{THEME_INFO[t].label}:</strong> {THEME_INFO[t].text}</li>)}
                </ul>
                {puzzle.explanation && <p className="text-sm">{puzzle.explanation}</p>}
                <p className="flex flex-wrap gap-1.5 text-xs">{puzzle.themes.map((t) => <span key={t} className="rounded-full bg-ink-100 px-2 py-0.5 dark:bg-ink-800">{themeLabel(t)}</span>)}</p>
              </div>
            )}
          </div>
        )}

        {puzzle && (status === 'playing' || status === 'failed' || status === 'solved') && (
          <div className="card grid grid-cols-2 gap-2">
            <button className="btn-secondary" onClick={showHint} disabled={status !== 'playing' || busy}>Hint</button>
            <button className="btn-secondary" onClick={showSolution} disabled={solution !== null}>Show solution</button>
            {status === 'failed' && <button className="btn-secondary" onClick={() => begin(puzzle, true)}>Try again</button>}
            {!daily && <button className={`btn-primary ${status === 'failed' ? '' : 'col-span-2'}`} onClick={() => void loadNext()}>Next puzzle</button>}
            {daily && <Link to="/puzzles" className="btn-primary col-span-2">More puzzles</Link>}
          </div>
        )}
      </section>
    </div>
  )
}
