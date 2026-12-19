import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Chess, type Square } from 'chess.js'
import { Board } from '../components/Board'
import { checkedKingSquare, tryMove, type PromotionPiece } from '../lib/chess/engine'
import { saveLocalMistakes } from '../lib/localMistakes'
import {
  ANALYSIS_KEY, analysePositions, parsePgn, parseUciMoves, pvToSan, reportMoves, savableMistakes, summarise, terminalEval,
  type ParsedGame, type PositionEval,
} from '../lib/engine/analysis'
import { EngineUnavailableError, StockfishClient } from '../lib/engine/stockfish'
import { formatScore, winPercent, scoreToCp, type Judgement } from '../lib/engine/uci'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { endBadges, moveBadge } from '../lib/chess/badges'

const BADGE: Record<Judgement, { label: string; cls: string }> = {
  best: { label: '', cls: '' },
  good: { label: '', cls: '' },
  inaccuracy: { label: '?!', cls: 'text-yellow-600 dark:text-yellow-400' },
  mistake: { label: '?', cls: 'text-orange-600 dark:text-orange-400' },
  blunder: { label: '??', cls: 'text-red-600 dark:text-red-400' },
}

interface Variation { fromIndex: number; fen: string; sans: string[] }

export default function Analysis() {
  const [params] = useSearchParams()
  const gameId = params.get('game')
  const [game, setGame] = useState<ParsedGame | null>(null)
  const [title, setTitle] = useState('')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [pgnText, setPgnText] = useState('')
  const [evals, setEvals] = useState<PositionEval[] | null>(null)
  const [depth, setDepth] = useState(12)
  const [progress, setProgress] = useState<[number, number] | null>(null)
  const [engineError, setEngineError] = useState<string | null>(null)
  const [index, setIndex] = useState(0)
  const [variation, setVariation] = useState<Variation | null>(null)
  const [varEval, setVarEval] = useState<{ text: string; line: string } | null>(null)
  const [flipped, setFlipped] = useState(false)
  const { user } = useAuth()
  const [myColor, setMyColor] = useState<'w' | 'b' | null>(null)
  const [saveNote, setSaveNote] = useState<string | null>(null)
  const engineRef = useRef<StockfishClient | null>(null)
  const cancelRef = useRef(false)

  useEffect(() => () => { cancelRef.current = true; engineRef.current?.terminate() }, [])

  const load = (g: ParsedGame, name: string) => {
    cancelRef.current = true
    setGame(g); setTitle(name); setEvals(null); setProgress(null); setIndex(g.sans.length); setVariation(null); setVarEval(null); setLoadError(null)
  }
  const loadPgn = (pgn: string) => {
    try {
      const g = parsePgn(pgn)
      if (g.sans.length === 0) throw new Error('That PGN contains no moves.')
      load(g, [g.headers.White, g.headers.Black].filter(Boolean).join(' vs '))
      // games from the computer page name the player "You": those mistakes can be saved on this device
      setMyColor(g.headers.White === 'You' ? 'w' : g.headers.Black === 'You' ? 'b' : null)
    } catch (e) {
      setLoadError(`Could not read that PGN: ${(e as Error).message}`)
    }
  }

  // initial source: a saved game (?game=ID) or the last local game
  useEffect(() => {
    if (gameId && supabase) {
      void (async () => {
        const g = await supabase!.from('games').select('white_id,black_id,white:profiles!games_white_id_fkey(username),black:profiles!games_black_id_fkey(username)').eq('id', gameId).maybeSingle()
        if (g.data && user) {
          const ids = g.data as unknown as { white_id: string | null; black_id: string | null }
          setMyColor(ids.white_id === user.id ? 'w' : ids.black_id === user.id ? 'b' : null)
        }
        const m = await supabase!.from('moves').select('ply,uci').eq('game_id', gameId).order('ply')
        if (!g.data || !m.data?.length) return setLoadError('That game was not found, has no moves, or is private.')
        try {
          const row = g.data as unknown as { white: { username: string } | null; black: { username: string } | null }
          load(parseUciMoves((m.data as { uci: string }[]).map((r) => r.uci)), `${row.white?.username ?? '?'} vs ${row.black?.username ?? '?'}`)
        } catch (e) {
          setLoadError((e as Error).message)
        }
      })()
      return
    }
    try {
      const saved = sessionStorage.getItem(ANALYSIS_KEY)
      if (saved) loadPgn(saved)
    } catch { /* storage unavailable: the paste box is shown */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId])

  const ensureEngine = async () => {
    engineRef.current ??= await StockfishClient.create()
    return engineRef.current
  }

  const runAnalysis = async () => {
    if (!game) return
    setEngineError(null)
    cancelRef.current = false
    setProgress([0, game.fens.length])
    try {
      const engine = await ensureEngine()
      const result = await analysePositions(engine, game.fens, depth, (d, t) => setProgress([d, t]), () => cancelRef.current)
      setEvals(result)
    } catch (e) {
      if ((e as Error).message !== 'cancelled') setEngineError(e instanceof EngineUnavailableError ? e.message : (e as Error).message)
    } finally {
      setProgress(null)
    }
  }

  const reports = useMemo(() => (game && evals ? reportMoves(game, evals) : []), [game, evals])
  const summary = useMemo(() => summarise(reports), [reports])
  const mine = useMemo(
    () => (game && evals && myColor ? savableMistakes(game, evals, reports, myColor) : []),
    [game, evals, reports, myColor],
  )

  const saveMistakes = async () => {
    if (!supabase || !user || !gameId || mine.length === 0) return
    setSaveNote(null)
    const rows = mine.map((m) => ({ ...m, user_id: user.id, game_id: gameId }))
    // ignoreDuplicates: saving the same game twice must not create copies
    const { error } = await supabase.from('practice_mistakes').upsert(rows, { onConflict: 'user_id,game_id,ply', ignoreDuplicates: true })
    setSaveNote(error ? `Could not save: ${error.message}` : `Saved ${rows.length} position${rows.length === 1 ? '' : 's'}. Practise them any time.`)
  }

  const saveMistakesHere = () => {
    if (mine.length === 0) return
    const opp = (myColor === 'w' ? game?.headers.Black : game?.headers.White) ?? 'the computer'
    const added = saveLocalMistakes(mine, `vs ${opp}`)
    setSaveNote(added === 0 ? 'Those positions are already saved.' : `Saved ${added} position${added === 1 ? '' : 's'} on this device.`)
  }

  const mainFen = game ? game.fens[Math.min(index, game.fens.length - 1)] : new Chess().fen()
  const shownFen = variation?.fen ?? mainFen
  const lastUci = !variation && game && index > 0 ? game.ucis[index - 1] : null
  const lastMove = lastUci ? { from: lastUci.slice(0, 2) as Square, to: lastUci.slice(2, 4) as Square } : null
  const checkSquare = useMemo(() => checkedKingSquare(new Chess(shownFen)), [shownFen])
  const current = !variation && index > 0 ? reports[index - 1] : undefined
  const badges = useMemo(() => (variation ? [] : [...endBadges(shownFen), ...moveBadge(current, lastMove?.to)]), [variation, shownFen, current, lastMove?.to])
  const currentEval = !variation && evals ? evals[Math.min(index, evals.length - 1)] : null

  const onMove = (from: Square, to: Square, promotion?: PromotionPiece) => {
    const chess = new Chess(shownFen)
    const m = tryMove(chess, from, to, promotion)
    if (!m) return
    setVarEval(null)
    setVariation({ fromIndex: variation?.fromIndex ?? index, fen: chess.fen(), sans: [...(variation?.sans ?? []), m.san] })
  }

  const evaluateHere = async () => {
    setEngineError(null)
    const done = terminalEval(shownFen)
    if (done) return setVarEval({ text: formatScore(done.score), line: 'The game is over in this position.' })
    try {
      const engine = await ensureEngine()
      const r = await engine.analyse(shownFen, 14)
      if (!r.score) throw new Error('No evaluation returned.')
      setVarEval({ text: `${formatScore(r.score)} (depth ${r.depth})`, line: pvToSan(shownFen, r.pv, 8).join(' ') })
    } catch (e) {
      setEngineError(e instanceof EngineUnavailableError ? e.message : (e as Error).message)
    }
  }

  const graph = useMemo(() => {
    if (!evals) return null
    const w = 600, h = 120
    const pts = evals.map((e, i) => [evals.length === 1 ? 0 : (i / (evals.length - 1)) * w, h - (winPercent(scoreToCp(e.score)) / 100) * h] as const)
    return { w, h, line: pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ') }
  }, [evals])

  const sans = game?.sans ?? []
  const rows: number[] = []
  for (let i = 0; i < sans.length; i += 2) rows.push(i)
  const cell = (i: number) => {
    const r = reports[i]
    return (
      <button onClick={() => { setVariation(null); setVarEval(null); setIndex(i + 1) }}
        className={`rounded-md px-2 py-1 text-left font-mono text-sm ${!variation && index === i + 1 ? 'bg-gold-500 font-bold text-ink-950' : 'hover:bg-ink-100 dark:hover:bg-ink-800'}`}>
        {sans[i]}<span className={`ml-0.5 font-bold ${r ? BADGE[r.judgement].cls : ''}`}>{r ? BADGE[r.judgement].label : ''}</span>
      </button>
    )
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="font-display text-3xl font-bold">Game analysis</h1>
        {title && <p className="text-sm text-ink-500 dark:text-ink-300">{title}</p>}
      </div>

      {!game ? (
        <section className="card space-y-3">
          <p className="text-sm text-ink-500 dark:text-ink-300">Paste a game in PGN format, or finish a game against the computer and choose "Analyse".</p>
          <label className="sr-only" htmlFor="cm-pgn">PGN</label>
          <textarea id="cm-pgn" className="input min-h-40 font-mono" placeholder="1. e4 e5 2. Nf3 Nc6 ..." value={pgnText} onChange={(e) => setPgnText(e.target.value)} />
          {loadError && <p role="alert" className="text-sm font-medium text-red-500">{loadError}</p>}
          <div className="flex gap-2">
            <button className="btn-primary" onClick={() => loadPgn(pgnText)} disabled={!pgnText.trim()}>Load game</button>
            <Link to="/computer" className="btn-secondary">Play the computer</Link>
          </div>
        </section>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,560px)_1fr]">
          <section className="space-y-3">
            <Board fen={shownFen} orientation={flipped ? 'b' : 'w'} movableColor="both" lastMove={lastMove} checkSquare={checkSquare} badges={badges} onMove={onMove} />
            <div className="flex flex-wrap gap-1" role="group" aria-label="Move navigation">
              <button className="btn-secondary !px-3 !py-1.5" onClick={() => { setVariation(null); setIndex(0) }} aria-label="First position">⏮</button>
              <button className="btn-secondary !px-3 !py-1.5" onClick={() => { setVariation(null); setIndex((i) => Math.max(0, i - 1)) }} aria-label="Previous move">◀</button>
              <button className="btn-secondary !px-3 !py-1.5" onClick={() => { setVariation(null); setIndex((i) => Math.min(sans.length, i + 1)) }} aria-label="Next move">▶</button>
              <button className="btn-secondary !px-3 !py-1.5" onClick={() => { setVariation(null); setIndex(sans.length) }} aria-label="Last position">⏭</button>
              <button className="btn-secondary !px-3 !py-1.5" onClick={() => setFlipped((f) => !f)}>Flip</button>
            </div>
            {variation ? (
              <div className="card space-y-2 !p-4">
                <p className="text-sm"><strong>Variation</strong> from move {Math.ceil(variation.fromIndex / 2) || 1}: <span className="font-mono">{variation.sans.join(' ')}</span></p>
                {varEval && <p className="text-sm"><strong>{varEval.text}</strong> <span className="font-mono text-ink-500">{varEval.line}</span></p>}
                <div className="flex gap-2">
                  <button className="btn-primary !py-1.5" onClick={evaluateHere}>Evaluate position</button>
                  <button className="btn-secondary !py-1.5" onClick={() => { setIndex(variation.fromIndex); setVariation(null); setVarEval(null) }}>Back to the game</button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-ink-400">Move any piece on the board to explore a different line from this position.</p>
            )}
          </section>

          <section className="space-y-4">
            {!evals ? (
              <div className="card space-y-3">
                <h2 className="font-display text-lg font-bold">Stockfish analysis</h2>
                <p className="text-sm text-ink-500 dark:text-ink-300">Evaluates every position with the real engine in your browser. Nothing is estimated: the scores below only exist once the engine has produced them.</p>
                <label className="flex items-center gap-2 text-sm">Depth
                  <select className="input !w-auto !py-1.5" value={depth} onChange={(e) => setDepth(Number(e.target.value))} disabled={progress !== null}>
                    <option value={10}>10 (fast)</option><option value={12}>12</option><option value={14}>14</option><option value={16}>16 (slow)</option>
                  </select>
                </label>
                {progress ? (
                  <div>
                    <div className="h-2 overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800"><div className="h-full bg-gold-500 transition-all" style={{ width: `${(progress[0] / progress[1]) * 100}%` }} /></div>
                    <p className="mt-1 text-xs text-ink-400">Position {progress[0]} of {progress[1]}</p>
                    <button className="btn-secondary mt-2 !py-1.5" onClick={() => { cancelRef.current = true; engineRef.current?.stop() }}>Cancel</button>
                  </div>
                ) : (
                  <button className="btn-primary" onClick={runAnalysis}>Analyse game</button>
                )}
                {engineError && <p role="alert" className="text-sm font-medium text-red-500">{engineError}</p>}
              </div>
            ) : (
              <>
                {graph && (
                  <div className="card !p-3">
                    <p className="label !mb-1">Evaluation (White's winning chances)</p>
                    <svg viewBox={`0 0 ${graph.w} ${graph.h}`} className="w-full cursor-pointer rounded-lg bg-ink-900" role="img" aria-label="Evaluation graph. Click to jump to a move."
                      onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setVariation(null); setIndex(Math.round(((e.clientX - r.left) / r.width) * (evals.length - 1))) }}>
                      <line x1="0" x2={graph.w} y1={graph.h / 2} y2={graph.h / 2} stroke="#4a5878" strokeDasharray="4 4" />
                      <polyline points={graph.line} fill="none" stroke="#fbc54a" strokeWidth="2" />
                      <line x1={(index / Math.max(1, evals.length - 1)) * graph.w} x2={(index / Math.max(1, evals.length - 1)) * graph.w} y1="0" y2={graph.h} stroke="#ffffff" strokeOpacity=".6" />
                    </svg>
                  </div>
                )}
                {current && (
                  <div className="card !p-4 text-sm" aria-live="polite">
                    <p><strong className="font-mono">{Math.ceil(current.index / 2 + 0.5)}{current.mover === 'w' ? '.' : '...'} {current.san}</strong>{' '}
                      {current.brilliant && <span className="mr-1 font-bold text-teal-500">Brilliant move!</span>}
                      {current.judgement === 'best' || current.judgement === 'good' ? <span className="text-mint-600">{current.judgement === 'best' ? 'Best or near-best' : 'Good'}</span>
                        : <span className={`font-semibold capitalize ${BADGE[current.judgement].cls}`}>{current.judgement}</span>}
                      {currentEval && <span className="ml-2 text-ink-400">Eval {formatScore(currentEval.score)}</span>}</p>
                    {current.betterSan && <p className="mt-1">Engine preferred <strong className="font-mono">{current.betterSan}</strong> (gave away about {Math.round(current.loss)}% winning chances).</p>}
                    {current.missedWin && <p className="mt-1 font-medium text-orange-600 dark:text-orange-400">A winning advantage was missed here.</p>}
                  </div>
                )}
                <div className="card !p-4">
                  <h2 className="mb-2 font-display text-lg font-bold">Summary</h2>
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs uppercase text-ink-400"><th /><th>White</th><th>Black</th></tr></thead>
                    <tbody>
                      {(['brilliant', 'inaccuracy', 'mistake', 'blunder', 'missedWin'] as const).map((k) => (
                        <tr key={k}><td className="py-1 capitalize">{k === 'missedWin' ? 'Missed wins' : k === 'brilliant' ? 'Brilliant moves' : `${k}s`}</td><td className="font-bold">{summary.w[k]}</td><td className="font-bold">{summary.b[k]}</td></tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-xs text-ink-400">Judged by change in winning chances at depth {evals.find((e) => e.depth)?.depth ?? depth}. Deeper analysis can change verdicts.</p>
                </div>
              </>
            )}

            {evals && !gameId && myColor && (
              <div className="card !p-4 text-sm">
                <h2 className="mb-1 font-display text-lg font-bold">Practise your mistakes</h2>
                {mine.length === 0 ? (
                  <p className="text-ink-500 dark:text-ink-300">No mistakes, blunders or missed wins by you to practise in this game.</p>
                ) : (
                  <>
                    <p className="text-ink-500 dark:text-ink-300">{mine.length} position{mine.length === 1 ? '' : 's'} where the engine had a better move. They are saved in this browser, so you do not need an account.</p>
                    <button className="btn-primary mt-2" onClick={saveMistakesHere}>Save to practice</button>
                  </>
                )}
                {saveNote && <p role="status" className="mt-2">{saveNote} <Link to="/practice" className="underline">Open practice</Link></p>}
              </div>
            )}

            {evals && gameId && myColor && (
              <div className="card !p-4 text-sm">
                <h2 className="mb-1 font-display text-lg font-bold">Practise your mistakes</h2>
                {mine.length === 0 ? (
                  <p className="text-ink-500 dark:text-ink-300">No mistakes, blunders or missed wins by you to practise in this game.</p>
                ) : (
                  <>
                    <p className="text-ink-500 dark:text-ink-300">{mine.length} position{mine.length === 1 ? '' : 's'} where the engine had a better move.</p>
                    <button className="btn-primary mt-2" onClick={saveMistakes}>Save to practice</button>
                  </>
                )}
                {saveNote && <p role="status" className="mt-2">{saveNote} <Link to="/practice" className="underline">Open practice</Link></p>}
              </div>
            )}

            <div className="card !p-4">
              <h2 className="mb-2 font-display text-lg font-bold">Moves</h2>
              <ol className="max-h-72 overflow-y-auto" aria-label="Move list">
                {rows.map((i) => (
                  <li key={i} className="grid grid-cols-[2rem_1fr_1fr] items-center gap-1 text-ink-700 dark:text-ink-200">
                    <span className="text-xs text-ink-400">{i / 2 + 1}.</span>{cell(i)}{i + 1 < sans.length ? cell(i + 1) : <span />}
                  </li>
                ))}
              </ol>
            </div>
            <button className="btn-secondary w-full" onClick={() => { cancelRef.current = true; setGame(null); setEvals(null); setProgress(null) }}>Load a different game</button>
          </section>
        </div>
      )}
    </div>
  )
}
