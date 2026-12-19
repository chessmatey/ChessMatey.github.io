import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Chess, type Square } from 'chess.js'
import { Board } from '../components/Board'
import { TRAINER_LINES, type TrainerLine } from '../content/trainerLines'
import { checkedKingSquare, tryMove, type PromotionPiece } from '../lib/chess/engine'
import { playSound } from '../lib/sound'
import { cardKey, dueCount, readTrainer, recordRun, statusOf, type CardState, type Side } from '../lib/trainer'

function statusText(s: ReturnType<typeof statusOf>): string {
  return s.kind === 'new' ? 'New' : s.kind === 'due' ? 'Due now' : `Back in ${s.days} day${s.days === 1 ? '' : 's'}`
}

function Drill({ line, side, onDone }: { line: TrainerLine; side: Side; onDone: (all: Record<string, CardState>) => void }) {
  const [ply, setPly] = useState(0)
  const [mistakes, setMistakes] = useState(0)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [finished, setFinished] = useState<Record<string, CardState> | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const { fen, last, chess } = useMemo(() => {
    const c = new Chess()
    let l: { from: Square; to: Square } | null = null
    for (let i = 0; i < ply; i++) { const m = c.move(line.moves[i]); l = { from: m.from, to: m.to } }
    return { fen: c.fen(), last: l, chess: c }
  }, [line, ply])

  const mine = (p: number) => (p % 2 === 0) === (side === 'w')
  const over = ply >= line.moves.length

  const complete = useCallback((m: number) => {
    const all = recordRun(line.id, side, m === 0)
    setFinished(all)
    playSound('end')
  }, [line.id, side])

  // the other side's book moves are played for you
  useEffect(() => {
    if (over || mine(ply) || finished) return
    timer.current = window.setTimeout(() => {
      const next = ply + 1
      playSound('move')
      setPly(next)
      if (next >= line.moves.length) complete(mistakes)
    }, ply === 0 ? 400 : 650)
    return () => window.clearTimeout(timer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ply, over, finished])

  const onMove = (from: Square, to: Square, promotion?: PromotionPiece) => {
    if (over || !mine(ply) || finished) return
    const trial = new Chess(chess.fen())
    const m = tryMove(trial, from, to, promotion)
    if (!m) return
    const book = line.moves[ply]
    if (m.san.replace(/[+#]/g, '') === book.replace(/[+#]/g, '')) {
      playSound(m.isCapture() ? 'capture' : 'move')
      setNote({ ok: true, text: `${book} is the book move.` })
      const next = ply + 1
      setPly(next)
      if (next >= line.moves.length) complete(mistakes)
    } else {
      setMistakes((n) => n + 1)
      setNote({ ok: false, text: `${m.san} is not the line. The book move here is ${book}.` })
    }
  }

  const checkSquare = checkedKingSquare(chess)
  return (
    <div className="mx-auto grid max-w-5xl items-start gap-6 lg:grid-cols-[minmax(0,520px)_1fr]" data-trainer-drill>
      <div className="mx-auto w-full max-w-[max(300px,min(520px,calc(100dvh-12rem)))]">
        <Board fen={fen} orientation={side} movableColor={!over && mine(ply) && !finished ? side : null} lastMove={last} checkSquare={checkSquare} onMove={onMove} />
      </div>
      <div className="card space-y-3 !p-5">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">{line.name}</h1>
          <p className="text-sm text-ink-500 dark:text-ink-300">You play {side === 'w' ? 'White' : 'Black'}. {line.idea}</p>
        </div>
        <p className="text-sm" aria-live="polite" data-trainer-note>
          {finished
            ? mistakes === 0 ? 'Line complete with no mistakes. It will come back later.' : `Line complete with ${mistakes} mistake${mistakes === 1 ? '' : 's'}. It comes back tomorrow.`
            : note ? <span className={note.ok ? 'font-medium text-mint-600' : 'font-medium text-orange-600 dark:text-orange-400'}>{note.text}</span> : `Play the first ${side === 'w' ? 'White' : 'Black'} move of the line.`}
        </p>
        <p className="text-xs text-ink-400">Move {Math.min(Math.floor(ply / 2) + 1, Math.ceil(line.moves.length / 2))} of {Math.ceil(line.moves.length / 2)}, mistakes so far: {mistakes}</p>
        {finished && (
          <p className="rounded-lg bg-ink-100 px-3 py-2 text-xs font-medium dark:bg-white/5">
            {line.moves.map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${m}` : m)).join(' ')}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {finished && <button className="btn-primary" onClick={() => onDone(finished)}>Back to the list</button>}
          {!finished && <button className="btn-secondary" onClick={() => onDone(readTrainer())}>Stop</button>}
        </div>
      </div>
    </div>
  )
}

export default function Trainer() {
  const [all, setAll] = useState<Record<string, CardState>>(() => readTrainer())
  const [active, setActive] = useState<{ line: TrainerLine; side: Side } | null>(null)
  const now = Date.now()
  const due = dueCount(all, now)

  if (active) return <Drill key={`${active.line.id}${active.side}`} line={active.line} side={active.side} onDone={(a) => { setAll(a); setActive(null) }} />

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-4xl font-extrabold tracking-[-0.02em]">Opening trainer</h1>
        <p className="mt-2 text-ink-500 dark:text-ink-300">
          Repeat a well-known line from memory. The other side's moves are played for you. Get it right and the line comes back later; make a mistake and it comes back tomorrow.
          Your progress stays in this browser. <Link to="/openings" className="underline">Explore openings</Link> to see how they start.
        </p>
        <p className="mt-2 text-sm font-semibold" data-trainer-due>{due === 0 ? 'Nothing is due right now.' : `${due} line${due === 1 ? '' : 's'} due now.`}</p>
      </div>
      <ul className="space-y-3">
        {TRAINER_LINES.map((l) => (
          <li key={l.id} className="card !p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold">{l.name}</h2>
                <p className="text-sm text-ink-500 dark:text-ink-300">{l.idea}</p>
              </div>
              <div className="flex gap-2">
                {(['w', 'b'] as const).map((side) => {
                  const st = all[cardKey(l.id, side)]
                  const status = statusOf(st, now)
                  return (
                    <button key={side} className={status.kind === 'later' ? 'btn-secondary' : 'btn-primary'} onClick={() => setActive({ line: l, side })} data-trainer-start={`${l.id}:${side}`}>
                      <span className="text-left leading-tight">
                        <span className="block">{side === 'w' ? 'As White' : 'As Black'}</span>
                        <span className="block text-[11px] font-medium opacity-80">{statusText(status)}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
