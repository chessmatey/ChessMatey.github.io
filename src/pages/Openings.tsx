import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Chess, type Square } from 'chess.js'
import { Board } from '../components/Board'
import { checkedKingSquare, tryMove, type PromotionPiece } from '../lib/chess/engine'
import { OPENINGS, matchOpenings } from '../content/openings'
import { playSound } from '../lib/sound'

export default function Openings() {
  const [line, setLine] = useState<string[]>([])

  const { chess, last } = useMemo(() => {
    const c = new Chess()
    let lastMove: { from: Square; to: Square } | null = null
    for (const san of line) {
      const m = c.move(san)
      lastMove = { from: m.from, to: m.to }
    }
    return { chess: c, last: lastMove }
  }, [line])

  const { exact, continuations } = useMemo(() => matchOpenings(line), [line])

  const onMove = (from: Square, to: Square, promotion?: PromotionPiece) => {
    const trial = new Chess(chess.fen())
    const m = tryMove(trial, from, to, promotion)
    if (!m) return
    playSound(m.isCapture() ? 'capture' : 'move')
    setLine([...line, m.san])
  }
  const playLine = (moves: string[]) => setLine(moves)

  // group next moves: the next SAN of each continuation, with the openings behind it
  const next = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const op of continuations) m.set(op.moves[line.length], [...(m.get(op.moves[line.length]) ?? []), op.name])
    return [...m.entries()]
  }, [continuations, line.length])

  const numbered = line.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san)).join(' ')

  return (
    <div className="mx-auto grid max-w-5xl items-start gap-6 lg:grid-cols-[minmax(0,520px)_1fr]">
      <div className="mx-auto w-full max-w-[max(300px,min(520px,calc(100dvh-14rem)))] space-y-3">
        <Board fen={chess.fen()} orientation="w" movableColor="both" lastMove={last} checkSquare={checkedKingSquare(chess)} onMove={onMove} />
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => setLine(line.slice(0, -1))} disabled={line.length === 0}>Undo</button>
          <button className="btn-secondary" onClick={() => setLine([])} disabled={line.length === 0}>Reset</button>
        </div>
      </div>

      <section className="space-y-4">
        <div>
          <Link to="/learn" className="text-xs font-semibold text-ink-400 hover:text-gold-600">← Learn</Link>
          <h1 className="font-display text-3xl font-bold">Opening explorer</h1>
          <p className="text-sm text-ink-500 dark:text-ink-300">Play moves on the board, or pick a line below. This explorer names the main openings; it does not show win-rate statistics.</p>
        </div>

        <div className="card space-y-1" aria-live="polite">
          <p className="font-mono text-sm">{numbered || 'Starting position'}</p>
          {exact ? (
            <><p className="font-display text-xl font-bold">{exact.name}</p><p className="text-sm text-ink-500 dark:text-ink-300">{exact.idea}</p></>
          ) : (
            <p className="text-sm text-ink-500 dark:text-ink-300">{line.length === 0 ? 'Make a move to begin.' : 'This is not one of the named lines in the explorer.'}</p>
          )}
        </div>

        {next.length > 0 && (
          <div className="card">
            <h2 className="mb-2 font-display text-lg font-bold">Next moves leading to a named opening</h2>
            <ul className="divide-y divide-ink-100 dark:divide-ink-800">
              {next.map(([san, names]) => (
                <li key={san}>
                  <button className="flex w-full items-center justify-between py-2 text-left text-sm hover:text-gold-600" onClick={() => setLine([...line, san])}>
                    <span className="font-mono font-bold">{san}</span><span className="text-ink-500 dark:text-ink-300">{names.slice(0, 3).join(', ')}{names.length > 3 ? '…' : ''}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="card">
          <h2 className="mb-2 font-display text-lg font-bold">All openings</h2>
          <ul className="grid gap-1 sm:grid-cols-2">
            {OPENINGS.map((op) => (
              <li key={op.name}><button className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-ink-100 dark:hover:bg-ink-800" onClick={() => playLine(op.moves)}>{op.name}</button></li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  )
}
