import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Chess, type Color, type Move, type Square } from 'chess.js'
import { EvalBar } from '../components/EvalBar'
import { Board } from '../components/Board'
import { ClockFace } from '../components/ClockFace'
import { MoveList } from '../components/MoveList'
import { useGameClock } from '../hooks/useGameClock'
import {
  START_FEN, checkedKingSquare, describeOutcome, getOutcome, timeoutOutcome, tryMove, type Outcome, type PromotionPiece,
} from '../lib/chess/engine'
import { EngineUnavailableError, StockfishClient } from '../lib/engine/stockfish'
import { BotAvatar } from '../components/BotAvatar'
import { EditStage } from '../components/BoppyEdit'
import { BOPPY, BOTS, CATEGORY_INFO, adaptiveBot, botById, botsIn, engineBot, type Bot, type BotCategory } from '../lib/bots/roster'
import { humanDelayMs, MAX_BOT_ELO, MIN_BOT_ELO } from '../lib/bots/strength'
import { reactionFor } from '../lib/bots/chat'
import { adviceFor, calloutFor, classifyUserMove, hasCallouts, maybeMistake, shouldAdvise } from '../lib/bots/callout'
import { STYLES } from '../lib/bots/style'
import { crownsForAssists, ladderProgress, readCrowns, recordWin } from '../lib/bots/crowns'
import { feedbackFor, type Feedback } from '../lib/bots/feedback'
import { bookMove, repertoireFor } from '../lib/bots/openings'
import { readAdaptive, recordAdaptive, resetAdaptive, type AdaptiveState } from '../lib/bots/adaptive'
import { ANALYSIS_KEY } from '../lib/engine/analysis'
import { openReview } from '../lib/review'
import { scoreToCp, uciToParts, type Score } from '../lib/engine/uci'
import { playSound } from '../lib/sound'
import { initialClock, type ClockState, type Side } from '../../shared/clock.ts'
import { PRESETS, describeTimeControl, type TimeControl } from '../../shared/timeControl.ts'
import { endBadges } from '../lib/chess/badges'
import { botOfTheDay, dailyStreak, dayKey, readDaily, recordDailyWin } from '../lib/daily'
import { useSettings } from '../lib/settings'
import { Icon } from '../components/Icon'

type Phase = 'setup' | 'playing' | 'over'
type Tab = BotCategory | 'engine' | 'adaptive'
const TABS: { id: Tab; label: string }[] = [
  ...(Object.keys(CATEGORY_INFO) as BotCategory[]).map((id) => ({ id, label: CATEGORY_INFO[id].label })),
  { id: 'adaptive', label: 'Coach' },
  { id: 'engine', label: 'Engine' },
]

function Crowns({ n, className = '' }: { n: number; className?: string }) {
  if (n <= 0) return null
  return <span className={`text-gold-400 ${className}`} aria-label={`${n} crown${n === 1 ? '' : 's'}`}>{'♛'.repeat(n)}</span>
}

export default function Computer() {
  const { settings } = useSettings()
  const [daily, setDaily] = useState(() => readDaily())
  const [dailyBeaten, setDailyBeaten] = useState(false)
  const [shareState, setShareState] = useState<'idle' | 'busy' | 'downloaded' | 'shared' | 'failed'>('idle')
  const todayKey = dayKey()
  const dailyBot = useMemo(() => botOfTheDay(BOTS, todayKey), [todayKey])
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
  const userColorRef = useRef<Color>('w')
  const snapshots = useRef<ClockState[]>([])

  const [phase, setPhase] = useState<Phase>('setup')
  const [botId, setBotId] = useState<string>('idris')
  const [tab, setTab] = useState<Tab>('intermediate')
  const [engineElo, setEngineElo] = useState(1500)
  const [hintsOn, setHintsOn] = useState(true)
  const [takebacksOn, setTakebacksOn] = useState(true)
  const [chatOn, setChatOn] = useState(true)
  const [evalBarOn, setEvalBarOn] = useState(false)
  const [feedbackOn, setFeedbackOn] = useState(false)
  const [adaptive, setAdaptive] = useState<AdaptiveState>(() => readAdaptive())
  const [evalScore, setEvalScore] = useState<Score | null>(null)
  const [feedback, setFeedback] = useState<(Feedback & { san: string; best: string | null }) | null>(null)
  const lastEval = useRef<{ score: Score; best: string | null } | null>(null)
  /** the evaluation of the current position while it is still being computed (a quick move must wait for it, not skip the label) */
  const pendingEval = useRef<Promise<{ score: Score; best: string | null } | null> | null>(null)
  const evalOnRef = useRef(false)
  const [assists, setAssists] = useState(0)
  const [hint, setHint] = useState<{ from: Square; to: Square } | null>(null)
  const [hinting, setHinting] = useState(false)
  const [botSay, setBotSay] = useState<string | null>(null)
  /** counts the times the bot has just pointed out a mistake (restarts its "furious" animation) and keeps the last line as plain text for tests */
  const [rage, setRage] = useState(0)
  const [callout, setCallout] = useState<string | null>(null)
  /** the player's last move (position before it, and the move) and how the bot rated its own position after its previous move */
  const lastUserMove = useRef<{ before: string; uci: string } | null>(null)
  const lastBotCp = useRef<number | null>(null)
  const lastAdvicePly = useRef(-20)
  const [earned, setEarned] = useState(0)
  const [crowns, setCrowns] = useState<Record<string, number>>(() => readCrowns())
  const assistsRef = useRef(0)
  const lastSayPly = useRef(-10)
  /** how many of the bot's own moves in a row it has judged its position hopeless (it may resign) */
  const hopeless = useRef(0)
  // The opponent: a named bot, or the plain engine at a chosen Elo. Frozen at game start so settings cannot change mid-game.
  const chosen: Bot = useMemo(() => (tab === 'engine' ? engineBot(engineElo) : tab === 'adaptive' ? adaptiveBot(adaptive.elo) : botById(botId) ?? BOTS[0]), [tab, engineElo, botId, adaptive.elo])
  const [bot, setBot] = useState<Bot>(chosen)
  const botRef = useRef<Bot>(chosen)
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

  const ladder = useMemo(() => ladderProgress(BOTS, crowns), [crowns])
  const activeTc = timed ? tc : null
  const setPhaseBoth = (p: Phase) => { phaseRef.current = p; setPhase(p) }

  useEffect(() => () => { tokenRef.current++; engineRef.current?.terminate(); engineRef.current = null }, [])

  const finish = useCallback((o: Outcome) => {
    tokenRef.current++ // ignore any engine reply still in flight
    engineRef.current?.stop()
    setThinking(false)
    setHint(null)
    const b = botRef.current
    const userWon = o.result !== 'draw' && (o.result === 'white') === (userColorRef.current === 'w')
    setBotSay(o.result === 'draw' ? b.draws : userWon ? b.loses : b.wins)
    if (b.id === 'adaptive') {
      setAdaptive(recordAdaptive(o.result === 'draw' ? 'draw' : userWon ? 'win' : 'loss', assistsRef.current))
      setEarned(0)
    } else if (userWon && b.id !== 'stockfish') {
      setEarned(recordWin(b.id, assistsRef.current))
      setCrowns(readCrowns())
    } else setEarned(0)
    setDailyBeaten(false)
    setShareState('idle')
    if (userWon && b.id === botOfTheDay(BOTS, dayKey()).id) {
      setDaily(recordDailyWin(dayKey(), b.id))
      setDailyBeaten(true)
    }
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
    else {
      playSound(chess.inCheck() ? 'check' : m.isCapture() || m.isEnPassant() ? 'capture' : 'move')
      // the bot comments now and then (not every move, never twice in a row)
      const ply = chess.history().length
      const botMoved = mover !== userColorRef.current
      const big = m.captured === 'q' ? (botMoved ? 'queen-won' : 'queen-lost') : botMoved && m.promotion ? 'promotion' : null
      const event = big ?? (botMoved ? (chess.inCheck() ? 'check' : m.isCapture() ? 'capture' : null) : (m.isCapture() ? 'lost-piece' : null))
      // a queen changing hands or a promotion always gets a remark; everything else only now and then
      if (event && (big || (ply - lastSayPly.current >= 4 && Math.random() < 0.6))) {
        lastSayPly.current = ply
        setBotSay(reactionFor(botRef.current, event))
      }
      else if (!event && botMoved && botRef.current.cold?.length && ply - lastSayPly.current >= 6 && Math.random() < 0.3) {
        // a quiet move: a bot with a cold streak sometimes says something while it waits
        lastSayPly.current = ply
        const pool = botRef.current.cold
        setBotSay(pool[Math.floor(Math.random() * pool.length)])
      }
    }
    return end
  }, [moveMade, clockRef, finish])

  /** Asks the engine (full strength, shallow) how the position stands; keeps the answer for the eval bar and move feedback. */
  const evaluateNow = useCallback(async (token: number): Promise<{ score: Score; best: string | null } | null> => {
    const engine = engineRef.current
    if (!engine || !evalOnRef.current) return null
    try {
      const r = await engine.analyse(chessRef.current.fen(), 10)
      if (token !== tokenRef.current || !r.score) return null
      const out = { score: r.score, best: r.bestMove }
      setEvalScore(r.score)
      return out
    } catch {
      return null
    }
  }, [])

  /** Starts evaluating the current position and remembers both the running request and its result. */
  const refreshEval = useCallback((token: number): Promise<{ score: Score; best: string | null } | null> => {
    const p = evaluateNow(token).then((e) => { if (token === tokenRef.current) lastEval.current = e; return e })
    pendingEval.current = p
    return p
  }, [evaluateNow])

  const requestEngineMove = useCallback(async () => {
    const engine = engineRef.current
    const chess = chessRef.current
    if (!engine || phaseRef.current !== 'playing') return
    const token = ++tokenRef.current
    setThinking(true)
    try {
      const startedAt = Date.now()
      const legal = chess.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? ''))
      const elo = botRef.current.elo
      // signature opening: from the standard start, the bot plays its book for a while
      let res: { bestMove: string | null; score?: Score | null } | null = null
      if (startFen === START_FEN) {
        const san = bookMove(botRef.current, chess.turn(), chess.history(), Math.random)
        const book = san ? chess.moves({ verbose: true }).find((m) => m.san === san) : undefined
        if (book) res = { bestMove: book.from + book.to + (book.promotion ?? '') }
      }
      // Boppy Fisher thinks for several seconds, but never longer than his clock can afford
      let thinkMs: number | undefined
      if (botRef.current.engine === 'max') {
        thinkMs = 6000
        if (activeTc) {
          const side = userColorRef.current === 'w' ? 'b' : 'w'
          thinkMs = Math.min(thinkMs, Math.max(300, Math.round(clockRef.current[side] / 30 + activeTc.incrementSeconds * 800)))
        }
      }
      res ??= await engine.botMove(chess.fen(), elo, legal, Math.random, botRef.current.style, thinkMs)
      // answer no faster than a person would (stronger bots are quicker); the wait is part of the bot's thinking time
      const wait = humanDelayMs(elo, Math.random) - (Date.now() - startedAt)
      if (wait > 0) await new Promise((r) => window.setTimeout(r, wait))
      if (token !== tokenRef.current || phaseRef.current !== 'playing') return
      setThinking(false)
      // a bot that sees it is lost beyond hope gives up after a few moves, unless it is the stubborn kind (and never in the first 20 half-moves)
      const b = botRef.current
      const botCp = res.score ? scoreToCp(res.score) * (chess.turn() === 'w' ? 1 : -1) : null
      if (botCp !== null && !b.stubborn && elo >= 1000 && chess.history().length >= 20) {
        hopeless.current = botCp <= -900 ? hopeless.current + 1 : 0
        if (hopeless.current >= 3) {
          finish({ result: userColorRef.current === 'w' ? 'white' : 'black', reason: 'resignation' })
          return
        }
      }
      if (!res.bestMove) return
      // Bots that point out mistakes: its own search says the position jumped in its favour; a second, quick look at the position before
      // the player's move (full strength) confirms how much was lost and what the better move was.
      let scold: string | null = null
      const played = lastUserMove.current
      lastUserMove.current = null
      if (hasCallouts(b) && played && botCp !== null && maybeMistake(lastBotCp.current, botCp)) {
        try {
          const top = await engine.topMoves(played.before, 14, 2) // best first, centipawns from White's side
          if (token !== tokenRef.current || phaseRef.current !== 'playing') return
          const sign = userColorRef.current === 'w' ? 1 : -1
          if (top.length && top[0].uci !== played.uci) {
            const kind = classifyUserMove(top[0].cp * sign, -botCp)
            if (kind) {
              // name the better move only when it clearly beats the alternatives; when many moves would have done, say so instead
              const unique = top.length < 2 || (top[0].cp - top[1].cp) * sign >= 40
              let better: string | null = null
              if (unique) { try { const q = uciToParts(top[0].uci); better = new Chess(played.before).move({ from: q.from, to: q.to, promotion: q.promotion })?.san ?? null } catch { /* no suggestion */ } }
              scold = calloutFor(b, kind, better, Math.random, !unique)
            }
          }
        } catch { /* the call-out is a bonus: never let it stop the game */ }
      }
      if (botCp !== null) lastBotCp.current = botCp
      const p = uciToParts(res.bestMove)
      const mover = chess.turn()
      const m = tryMove(chess, p.from as Square, p.to as Square, p.promotion as PromotionPiece | undefined)
      if (!m) { setError('The engine returned an illegal move. Please restart the game.'); return }
      const end = afterMove(m, mover)
      if (scold && !end) {
        lastSayPly.current = chess.history().length
        setBotSay(scold); setCallout(scold); setRage((r) => r + 1)
      }
      else if (!end && b.advice && shouldAdvise(botCp, chess.history().length, lastAdvicePly.current)) {
        // clearly winning: a cold suggestion to resign, now and then
        const say = adviceFor(b)
        if (say) { lastAdvicePly.current = lastSayPly.current = chess.history().length; setBotSay(say); setCallout(null) }
      }
      if (!end && evalOnRef.current) void refreshEval(token)
    } catch (e) {
      if (token === tokenRef.current) { setThinking(false); setError((e as Error).message) }
    }
  }, [afterMove, refreshEval, startFen, finish, activeTc, clockRef])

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
      const variant = chosen.engine === 'max' ? 'max' : 'standard'
      if (engineRef.current && engineRef.current.variant !== variant) { engineRef.current.terminate(); engineRef.current = null }
      engineRef.current ??= await StockfishClient.create(variant)
    } catch (e) {
      setLoadingEngine(false)
      setError(e instanceof EngineUnavailableError ? e.message : `Could not start the engine: ${(e as Error).message}`)
      return
    }
    setLoadingEngine(false)
    tokenRef.current++
    const color: Color = colorChoice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : colorChoice
    userColorRef.current = color
    botRef.current = chosen
    setBot(chosen)
    // the eval bar and move feedback are help, so each one counts once toward the crown total
    assistsRef.current = (evalBarOn ? 1 : 0) + (feedbackOn ? 1 : 0)
    evalOnRef.current = evalBarOn || feedbackOn
    lastEval.current = null; pendingEval.current = null
    setEvalScore(null); setFeedback(null)
    setAssists(assistsRef.current); setHint(null); setEarned(0); lastSayPly.current = -10; hopeless.current = 0
    lastUserMove.current = null; lastBotCp.current = null; lastAdvicePly.current = -20; setCallout(null)
    setBotSay(chosen.hello)
    chessRef.current = new Chess(startFen)
    snapshots.current = [initialClock(activeTc?.baseSeconds ?? 0)]
    setUserColor(color)
    setMoves([]); setViewIndex(0); setOutcome(null); setThinking(false); setShowResult(true)
    setPhaseBoth('playing')
    setStartToken((t) => t + 1)
    if (evalOnRef.current) {
      void refreshEval(tokenRef.current)
    }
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
    setHint(null)
    const uci = m.from + m.to + (m.promotion ?? '')
    lastUserMove.current = { before: m.before, uci }
    const beforeNow = lastEval.current
    const beforePending = pendingEval.current
    const ended = afterMove(m, mover)
    if (ended || phaseRef.current !== 'playing') return
    void (async () => {
      const token = tokenRef.current
      if (evalOnRef.current) {
        // the evaluation of the position before this move may still be running: wait for it
        const before = beforeNow ?? (await beforePending)
        const sanBest = (() => {
          if (!before?.best) return null
          try {
            const c = new Chess(m.before)
            const p = uciToParts(before.best)
            return c.move({ from: p.from, to: p.to, promotion: p.promotion })?.san ?? null
          } catch { return null }
        })()
        const after = await evaluateNow(token)
        if (token !== tokenRef.current) return
        if (after && before && feedbackOn) {
          const fb = feedbackFor(before.score, after.score, mover, before.best === uci)
          setFeedback({ ...fb, san: m.san, best: fb.label === 'best' ? null : sanBest })
        }
        lastEval.current = after
        pendingEval.current = null
      }
      if (token === tokenRef.current && phaseRef.current === 'playing') void requestEngineMove()
    })()
  }

  onMoveRef.current = onMove

  const takeback = () => {
    const chess = chessRef.current
    if (!takebacksOn || phaseRef.current !== 'playing' || thinking || chess.history().length === 0) return
    assistsRef.current++
    setAssists(assistsRef.current)
    setHint(null)
    do {
      chess.undo()
      snapshots.current.pop()
    } while (chess.turn() !== userColor && chess.history().length > 0)
    const history = chess.history({ verbose: true })
    restore(snapshots.current[snapshots.current.length - 1] ?? initialClock(activeTc?.baseSeconds ?? 0), history.length >= 1 ? chess.turn() : null)
    setMoves(history); setViewIndex(history.length)
    setFeedback(null)
    lastUserMove.current = null; lastBotCp.current = null
    if (chess.turn() !== userColor) void requestEngineMove()
    else if (evalOnRef.current) {
      lastEval.current = null
      void refreshEval(++tokenRef.current)
    }
  }

  const askHint = async () => {
    const engine = engineRef.current
    const chess = chessRef.current
    if (!engine || !hintsOn || phaseRef.current !== 'playing' || thinking || hinting || chess.turn() !== userColor) return
    setHinting(true)
    try {
      const r = await engine.analyse(chess.fen(), 12) // full strength: a hint is the real best move
      if (r.bestMove && phaseRef.current === 'playing' && chess.turn() === userColor) {
        assistsRef.current++
        setAssists(assistsRef.current)
        const p = uciToParts(r.bestMove)
        setHint({ from: p.from as Square, to: p.to as Square })
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setHinting(false)
    }
  }

  const resign = () => finish({ result: userColor === 'w' ? 'black' : 'white', reason: 'resignation' })

  const gamePgn = () => {
    const chess = new Chess(startFen)
    moves.forEach((m) => chess.move(m.san))
    chess.setHeader('Event', 'chessmatey vs computer')
    chess.setHeader('White', userColor === 'w' ? 'You' : `${bot.name} (bot)`)
    chess.setHeader('Black', userColor === 'b' ? 'You' : `${bot.name} (bot)`)
    chess.setHeader(userColor === 'w' ? 'BlackElo' : 'WhiteElo', String(bot.elo))
    if (outcome) chess.setHeader('Result', outcome.result === 'white' ? '1-0' : outcome.result === 'black' ? '0-1' : '1/2-1/2')
    return chess.pgn()
  }
  const analyse = () => {
    try { sessionStorage.setItem(ANALYSIS_KEY, gamePgn()) } catch { /* analysis page will ask for a PGN instead */ }
    navigate('/analysis')
  }
  const fullReview = () => openReview(gamePgn())

  const userWonNow = !!outcome && outcome.result !== 'draw' && (outcome.result === 'white') === (userColor === 'w')
  const shareResult = async () => {
    if (!outcome) return
    setShareState('busy')
    try {
      const { buildShareSvg, svgToPngBlob, shareOrDownload, headlineFor } = await import('../lib/shareCard')
      const result = outcome.result === 'draw' ? 'draw' : userWonNow ? 'win' : 'loss'
      const svg = buildShareSvg({
        fen: fens[fens.length - 1], orientation: userColor, result, botName: bot.name, botElo: bot.elo, botAvatar: bot.avatar,
        plies: moves.length, detail: describeOutcome(outcome).detail, crowns: earned, boardTheme: settings.boardTheme, pieceStyle: settings.pieceStyle,
      })
      const blob = await svgToPngBlob(svg)
      const how = await shareOrDownload(blob, `chessmatey-${bot.id}-${result}.png`, `${headlineFor(result, bot.name)} on chessmatey.github.io`)
      setShareState(how === 'cancelled' ? 'idle' : how)
    } catch {
      setShareState('failed')
    }
  }

  const fens = useMemo(() => [startFen, ...moves.map((m) => m.after)], [startFen, moves])
  const live = viewIndex === moves.length
  const shownFen = fens[Math.min(viewIndex, fens.length - 1)]
  const shownMove = viewIndex > 0 ? moves[viewIndex - 1] : null
  const checkSquare = useMemo(() => checkedKingSquare(new Chess(shownFen)), [shownFen])
  const badges = useMemo(() => endBadges(shownFen), [shownFen])
  const turn = chessRef.current.turn()
  const top: Color = userColor === 'w' ? 'b' : 'w'
  const canPlay = phase === 'playing' && live && !thinking && turn === userColor
  // Before the game starts the board is already playable (as White) so that a first move just starts it.
  const setupCanMove = phase === 'setup' && colorChoice === 'w' && !loadingEngine && new Chess(startFen).turn() === 'w'

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,max(320px,min(640px,calc(100dvh-8.5rem))))_minmax(0,22rem)] lg:justify-center">
      <section className="mx-auto w-full max-w-[max(320px,min(640px,calc(100dvh-8.5rem)))] space-y-2" aria-label="Game board">
        <ClockFace label={(phase === 'setup' ? chosen : bot).name} avatar={<BotAvatar spec={(phase === 'setup' ? chosen : bot).avatar} size={32} className="!rounded-lg" />} sub={`${(phase === 'setup' ? chosen : bot).elo}${thinking ? ' · thinking…' : ''}`} ms={activeTc ? clock[top] : null} active={phase === 'playing' && turn === top} low={clock[top] < 20_000} />
        {bot.id === 'boppy' && phase !== 'setup' && chatOn && (
          <p className={`edit-strip lg:hidden ${callout && botSay === callout ? 'edit-strip-angry' : ''}`} aria-hidden="true">{botSay ? `“${botSay}”` : ''}</p>
        )}
        <div className="flex gap-2">
          {phase !== 'setup' && evalOnRef.current && evalBarOn && <EvalBar score={evalScore} flipped={userColor === 'b'} />}
          <div className="relative min-w-0 flex-1">
          <Board fen={shownFen} orientation={userColor} movableColor={canPlay ? userColor : setupCanMove ? 'w' : null}
            lastMove={shownMove ? { from: shownMove.from, to: shownMove.to } : null} checkSquare={checkSquare} hint={live ? hint : null} badges={badges} onMove={onMove} />
          {phase === 'over' && outcome && showResult && (
            <div className="absolute inset-0 z-50 flex items-center justify-center rounded-xl bg-ink-950/70 p-4 backdrop-blur-sm" role="dialog" aria-label="Game result">
              <div className="fade-up card w-full max-w-xs text-center">
                <BotAvatar spec={bot.avatar} size={64} className="mx-auto" title={bot.name} />
                <p className="mt-2 text-xs font-semibold uppercase tracking-widest text-ink-400">Game over · {bot.name} ({bot.elo})</p>
                <h2 className="mt-1 font-display text-3xl font-bold">{outcome.result === 'draw' ? 'Draw' : (outcome.result === 'white') === (userColor === 'w') ? 'You win' : 'You lose'}</h2>
                <p className="mt-1 text-sm text-ink-500 dark:text-ink-300">{describeOutcome(outcome).detail}</p>
                {userWonNow && bot.id === BOPPY.id && (
                  <p className="mt-3 rounded-xl bg-gold-400/15 px-3 py-2 text-sm font-bold text-gold-600 dark:text-gold-400" data-beat-boppy>Beat Boppy badge earned: you won against the strongest opponent on the site.</p>
                )}
                {dailyBeaten && (
                  <p className="mt-3 rounded-xl bg-grass-500/15 px-3 py-2 text-sm font-semibold" data-daily-beaten>Bot of the day beaten. Day streak: {dailyStreak(daily, todayKey)}.</p>
                )}
                {chatOn && botSay && <p className="mt-3 rounded-xl bg-ink-100 px-3 py-2 text-sm italic dark:bg-white/5">“{botSay}”</p>}
                {bot.id === 'adaptive' && <p className="mt-3 text-sm font-semibold">Coach level for your next game: about {adaptive.elo}</p>}
                {earned > 0 && (
                  <p className="mt-3 text-sm font-semibold">
                    <Crowns n={earned} className="mr-1 text-xl" /> {earned === 3 ? 'No help used: 3 crowns' : `${earned} crown${earned === 1 ? '' : 's'} (help used: ${assists})`}
                  </p>
                )}
                <div className="mt-5 grid gap-2">
                  <button className="btn-primary" onClick={start}>Play again</button>
                  <button className="btn-secondary" onClick={shareResult} disabled={shareState === 'busy'} data-share-result>
                    {shareState === 'busy' ? 'Making the picture…' : shareState === 'downloaded' ? 'Saved: share it again' : shareState === 'shared' ? 'Shared' : 'Share result as a picture'}
                  </button>
                  {shareState === 'failed' && <p className="text-xs text-red-500" role="alert">Could not make the picture in this browser.</p>}
                  <button className="btn-secondary" onClick={fullReview}>Full game review</button>
                  <button className="btn-secondary" onClick={analyse}>Quick analysis</button>
                  <button className="btn-secondary" onClick={() => setShowResult(false)}>View board</button>
                  <button className="btn-secondary" onClick={() => setPhaseBoth('setup')}>Change settings</button>
                </div>
              </div>
            </div>
          )}
          </div>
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
            <div className="flex items-center gap-3 rounded-2xl border border-gold-400/40 bg-gradient-to-r from-gold-400/15 to-transparent p-3" data-daily-card>
              <BotAvatar spec={dailyBot.avatar} size={48} title={dailyBot.name} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-gold-600 dark:text-gold-400">Bot of the day</p>
                <p className="truncate font-display text-lg font-bold leading-tight">{dailyBot.name} <span className="whitespace-nowrap text-sm font-semibold text-ink-500 dark:text-ink-300">{dailyBot.elo}</span></p>
                <p className="text-xs text-ink-500 dark:text-ink-300" data-daily-status>
                  {daily.wins[todayKey] ? 'Beaten today.' : 'Beat it today to keep your streak.'} Saved in this browser.
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-center gap-1.5">
                <span className="flex items-center gap-1 rounded-full bg-orange-500/15 px-2.5 py-1 text-sm font-bold text-orange-500" title="Day streak">
                  <Icon name="flame" size={15} /> <span className="tabular" data-daily-streak>{dailyStreak(daily, todayKey)}</span>
                  <span className="sr-only"> day streak</span>
                </span>
                <button className="btn-secondary btn-sm" onClick={() => { setTab(dailyBot.category); setBotId(dailyBot.id) }}>Select</button>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-ink-100 p-3 dark:bg-white/5" aria-live="polite">
              <BotAvatar spec={chosen.avatar} size={72} title={chosen.name} />
              <div className="min-w-0">
                <p className="truncate font-display text-xl font-bold leading-tight">{chosen.name} <span className="font-sans text-base font-semibold text-ink-500 dark:text-ink-300">· {chosen.elo}</span></p>
                <p className="text-xs font-semibold text-grass-600 dark:text-grass-400">{chosen.title}</p>
                <p className="mt-1 text-xs text-ink-500 dark:text-ink-300">{chosen.bio}</p>
                {chosen.callouts && <p className="mt-1 text-xs font-semibold text-red-500" data-strong-language>Strong language: he insults you after every mistake. Untick Bot chat below to mute him.</p>}
                {chosen.id !== 'stockfish' && chosen.id !== 'adaptive' && (
                  <p className="mt-1 text-xs text-ink-400" data-bot-style>
                    <strong className="text-ink-500 dark:text-ink-200">{STYLES[chosen.style].label}.</strong> {STYLES[chosen.style].blurb} Quirk: {chosen.quirk}
                  </p>
                )}
                {repertoireFor(chosen) && chosen.elo >= 600 && <p className="mt-1 text-xs text-ink-400">Favourite openings: {repertoireFor(chosen)!.label}</p>}
              </div>
            </div>
            {chatOn && <p className="-mt-3 rounded-xl border border-ink-200/70 px-3 py-2 text-sm italic dark:border-white/10">“{chosen.hello}”</p>}
            <div>
              <div className="mb-2 flex flex-wrap gap-1.5" role="tablist" aria-label="Opponents">
                {TABS.map((t) => (
                  <button key={t.id} role="tab" aria-selected={tab === t.id} className={`${tab === t.id ? 'btn-primary' : 'btn-secondary'} btn-sm`} onClick={() => { setTab(t.id); if (t.id !== 'engine' && t.id !== 'adaptive' && botById(botId)?.category !== t.id) { const list = botsIn(t.id); setBotId(list[Math.floor(list.length / 2)].id) } }}>{t.label}</button>
                ))}
              </div>
              {tab === 'adaptive' ? (
                <div className="space-y-2 rounded-xl border border-ink-200/70 p-3 text-sm dark:border-white/10">
                  <p>Right now the Coach plays at about <strong>{adaptive.elo}</strong>. Win and the next game is harder; lose and it eases off.</p>
                  <p className="text-xs text-ink-400">{adaptive.games === 0 ? 'No games yet.' : `${adaptive.games} game${adaptive.games === 1 ? '' : 's'}: ${adaptive.wins} won, ${adaptive.losses} lost, ${adaptive.draws} drawn.`} Saved in this browser only.</p>
                  {adaptive.games > 0 && <button className="btn-secondary btn-sm" onClick={() => { resetAdaptive(); setAdaptive(readAdaptive()) }}>Start the Coach over</button>}
                </div>
              ) : tab === 'engine' ? (
                <div className="space-y-2">
                  <label className="label" htmlFor="engine-elo">Stockfish strength: <strong>{engineElo >= MAX_BOT_ELO ? 'Maximum' : engineElo}</strong></label>
                  <input id="engine-elo" type="range" className="w-full accent-grass-500" min={MIN_BOT_ELO} max={MAX_BOT_ELO} step={50} value={engineElo} onChange={(e) => setEngineElo(Number(e.target.value))} />
                  <div className="flex justify-between text-xs text-ink-400"><span>{MIN_BOT_ELO}</span><span>{MAX_BOT_ELO} (full strength)</span></div>
                </div>
              ) : (
                <>
                  <p className="mb-2 text-xs text-ink-400">{CATEGORY_INFO[tab].blurb}</p>
                  <div className="grid max-h-72 grid-cols-4 gap-2 overflow-y-auto pr-1" role="listbox" aria-label={`${CATEGORY_INFO[tab].label} bots`}>
                    {botsIn(tab).map((b) => (
                      <button
                        key={b.id}
                        role="option"
                        aria-selected={botId === b.id}
                        onClick={() => setBotId(b.id)}
                        className={`relative flex flex-col items-center gap-1 rounded-xl border p-2 text-center transition ${botId === b.id ? 'border-grass-500 bg-grass-500/10 ring-1 ring-grass-500' : 'border-ink-200/70 hover:border-ink-300 dark:border-white/10 dark:hover:border-white/25'}`}
                      >
                        <BotAvatar spec={b.avatar} size={52} />
                        <span className="w-full truncate text-xs font-bold">{b.name}</span>
                        <span className="text-[11px] font-semibold text-ink-500 dark:text-ink-300">{b.elo}</span>
                        <Crowns n={crowns[b.id] ?? 0} className="absolute right-1 top-1 text-[11px] leading-none" />
                      </button>
                    ))}
                  </div>
                  {tab === 'master' && (
                    <button
                      role="option"
                      aria-selected={botId === BOPPY.id}
                      onClick={() => setBotId(BOPPY.id)}
                      className={`relative mt-2 flex w-full items-center gap-3 rounded-xl border p-2 text-left transition ${botId === BOPPY.id ? 'border-gold-400 bg-gold-400/10 ring-1 ring-gold-400' : 'border-ink-200/70 hover:border-ink-300 dark:border-white/10 dark:hover:border-white/25'}`}
                    >
                      <BotAvatar spec={BOPPY.avatar} size={52} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold">{BOPPY.name} <span className="text-xs font-semibold text-gold-600 dark:text-gold-400">· {BOPPY.elo} · final boss</span>{(crowns[BOPPY.id] ?? 0) > 0 && <span className="ml-2 rounded-full bg-gold-400 px-2 py-0.5 text-[10px] font-bold text-ink-950" data-boppy-beaten>BEATEN</span>}</span>
                        <span className="block text-xs text-ink-500 dark:text-ink-300">Stockfish 19, full strength. Downloads about 99 MB the first time.</span>
                      </span>
                      <Crowns n={crowns[BOPPY.id] ?? 0} className="absolute right-2 top-1 text-[11px] leading-none" />
                    </button>
                  )}
                </>
              )}
              {tab !== 'engine' && tab !== 'adaptive' && ladder.next && (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-grass-500/10 px-3 py-2 text-xs">
                  <span><strong>Bot ladder:</strong> {ladder.beaten} of {ladder.total} beaten. Next challenge: <strong>{ladder.next.name} ({ladder.next.elo})</strong></span>
                  <button className="btn-secondary btn-sm shrink-0" onClick={() => { setTab(ladder.next!.category); setBotId(ladder.next!.id) }}>Select</button>
                </div>
              )}
              {tab !== 'engine' && tab !== 'adaptive' && !ladder.next && <p className="mt-2 rounded-xl bg-gold-300/25 px-3 py-2 text-xs font-semibold">Ladder complete: you have beaten all {ladder.total} bots.</p>}
              <p className="mt-2 text-xs text-ink-400">Bot Elo is a target on this site's own scale, not an official rating. Games against bots are never rated.</p>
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
            <fieldset>
              <legend className="label">Options</legend>
              <div className="space-y-1.5 text-sm">
                {([['Hints', hintsOn, setHintsOn], ['Take backs', takebacksOn, setTakebacksOn], ['Evaluation bar', evalBarOn, setEvalBarOn], ['Move feedback', feedbackOn, setFeedbackOn], ['Bot chat', chatOn, setChatOn]] as const).map(([label, on, set]) => (
                  <label key={label} className="flex cursor-pointer items-center justify-between rounded-lg px-1 py-1">
                    <span>{label}</span>
                    <input type="checkbox" className="h-4 w-4 accent-grass-500" checked={on} onChange={(e) => set(e.target.checked)} />
                  </label>
                ))}
              </div>
              <p className="mt-1 text-xs text-ink-400">Win without help for 3 crowns ♛♛♛. Each hint, take back, and each of the evaluation bar and move feedback counts as help: 1–3 uses earns 2 crowns, 4 or more earns 1. The Coach and Stockfish give no crowns.</p>
            </fieldset>
            {error && <p role="alert" className="text-sm font-medium text-red-500">{error}</p>}
            <p className="rounded-lg bg-gold-300/25 px-3 py-2 text-sm font-medium text-ink-800 dark:bg-gold-500/10 dark:text-gold-300">
              {colorChoice === 'w' ? 'Just move a piece on the board to start, or press Start game.' : 'Press Start game to begin.'}
            </p>
            <button className="btn-primary w-full" onClick={start} disabled={loadingEngine}>{loadingEngine ? <><span className="spinner" /> {chosen.engine === 'max' ? 'Downloading Boppy’s engine (about 99 MB the first time)…' : 'Loading engine…'}</> : 'Start game'}</button>
          </div>
        ) : (
          <>
            {bot.id === 'boppy' ? (
              <div className="space-y-2">
                <EditStage bot={bot} say={chatOn ? botSay : null} isCallout={chatOn && !!callout && botSay === callout} rage={rage} thinking={thinking} />
                {feedbackOn && feedback && (
                  <p className="card !p-3 text-xs" aria-live="polite" data-feedback>
                    <span className={`rounded-md px-1.5 py-0.5 font-bold ${feedback.tone}`}>{feedback.text}</span>{' '}
                    <span className="font-semibold">{feedback.san}</span>
                    {feedback.best && <span className="text-ink-400"> · the engine preferred {feedback.best}</span>}
                  </p>
                )}
                <p className="px-1 text-xs text-ink-400">Crowns if you win now: <Crowns n={crownsForAssists(assists)} /> {assists > 0 && `(help used: ${assists})`}</p>
              </div>
            ) : (
            <div className="card !p-3">
              <div className="flex items-center gap-3">
                <BotAvatar spec={bot.avatar} size={48} title={bot.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{bot.name} <span className="font-semibold text-ink-500 dark:text-ink-300">· {bot.elo}</span></p>
                  {chatOn && botSay
                    ? <p className="mt-0.5 rounded-lg bg-ink-100 px-2 py-1 text-xs italic dark:bg-white/5" aria-live="polite">“{botSay}”</p>
                    : <p className="text-xs text-ink-400">{bot.title}</p>}
                </div>
              </div>
              {feedbackOn && feedback && (
                <p className="mt-2 text-xs" aria-live="polite" data-feedback>
                  <span className={`rounded-md px-1.5 py-0.5 font-bold ${feedback.tone}`}>{feedback.text}</span>{' '}
                  <span className="font-semibold">{feedback.san}</span>
                  {feedback.best && <span className="text-ink-400"> · the engine preferred {feedback.best}</span>}
                </p>
              )}
              <p className="mt-2 text-xs text-ink-400">
                {bot.id === 'adaptive' || bot.id === 'stockfish' ? 'No crowns against this opponent.' : <>Crowns if you win now: <Crowns n={crownsForAssists(assists)} /> {assists > 0 && `(help used: ${assists})`}</>}
              </p>
            </div>
            )}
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
              <button className="btn-secondary" onClick={takeback} disabled={!takebacksOn || phase !== 'playing' || thinking || moves.length === 0}>Take back</button>
              <button className="btn-secondary" onClick={askHint} disabled={!hintsOn || phase !== 'playing' || thinking || hinting || turn !== userColor}>{hinting ? 'Thinking…' : 'Hint'}</button>
              <button className="btn-danger" onClick={resign} disabled={phase !== 'playing'}>Resign</button>
              <button className="btn-secondary" onClick={start} disabled={loadingEngine}>Restart</button>
              <button className="btn-secondary" onClick={fullReview} disabled={moves.length < 2}>Review</button>
              <button className="btn-secondary" onClick={() => { tokenRef.current++; engineRef.current?.stop(); setThinking(false); setPhaseBoth('setup') }}>Change settings</button>
            </div>
          </>
        )}
      </aside>
    </div>
  )
}
