import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { buildFen, cellsFromFen, EMPTY_CELLS, isPlayable, possibleCastling, validatePosition, type Cells, type Castling } from '../lib/chess/editor'
import { START_FEN } from '../lib/chess/engine'
import { BOARD_THEMES, useSettings } from '../lib/settings'

const GLYPH: Record<string, string> = {
  K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙', k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟',
}
const PIECES = ['K', 'Q', 'R', 'B', 'N', 'P', 'k', 'q', 'r', 'b', 'n', 'p']
const NAME: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' }

export default function Editor() {
  const navigate = useNavigate()
  const { settings } = useSettings()
  const theme = BOARD_THEMES[settings.boardTheme]
  const [cells, setCells] = useState<Cells>(() => cellsFromFen(START_FEN))
  const [turn, setTurn] = useState<'w' | 'b'>('w')
  const [castling, setCastling] = useState<Castling>({ K: true, Q: true, k: true, q: true })
  const [tool, setTool] = useState<string>('P') // a piece letter, or 'erase'
  const [flip, setFlip] = useState(false)
  const [fenText, setFenText] = useState('')
  const [fenError, setFenError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const fen = useMemo(() => buildFen(cells, turn, castling), [cells, turn, castling])
  const validation = useMemo(() => validatePosition(fen), [fen])
  const possible = useMemo(() => possibleCastling(cells), [cells])

  const place = (i: number) => {
    setCells((prev) => {
      const next = [...prev]
      next[i] = tool === 'erase' || prev[i] === tool ? null : tool
      return next
    })
  }

  const applyFen = () => {
    const text = fenText.trim().replace(/\s+/g, ' ')
    const parts = text.split(' ')
    // Accept a bare piece placement too.
    const full = parts.length === 1 ? `${text} w - - 0 1` : text
    const check = validatePosition(full)
    if (!check.ok) return setFenError(check.error ?? 'Invalid FEN.')
    const f = full.split(' ')
    setCells(cellsFromFen(full))
    setTurn(f[1] === 'b' ? 'b' : 'w')
    setCastling({ K: f[2]?.includes('K') ?? false, Q: f[2]?.includes('Q') ?? false, k: f[2]?.includes('k') ?? false, q: f[2]?.includes('q') ?? false })
    setFenError(null)
  }

  const copy = async () => {
    try { await navigator.clipboard.writeText(fen); setCopied(true); window.setTimeout(() => setCopied(false), 1500) } catch { window.prompt('Copy this FEN:', fen) }
  }

  const order = flip ? [...Array(64).keys()].reverse() : [...Array(64).keys()]
  const playable = isPlayable(fen)

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,560px)_1fr]">
      <section className="mx-auto w-full max-w-[max(300px,min(560px,calc(100dvh-14rem)))]" aria-label="Board editor">
        <div className="grid aspect-square w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-xl shadow-card" style={{ containerType: 'inline-size' }} role="grid" aria-label="Editable chessboard">
          {order.map((i) => {
            const f = i % 8, r = Math.floor(i / 8)
            const light = (f + (7 - r)) % 2 === 1 // a1 is dark
            const c = cells[i]
            const sq = `${'abcdefgh'[f]}${8 - r}`
            return (
              <button key={i} role="gridcell" aria-label={`${sq}${c ? ` ${c === c.toUpperCase() ? 'white' : 'black'} ${NAME[c.toLowerCase()]}` : ' empty'}`}
                className="flex items-center justify-center" style={{ background: light ? theme.light : theme.dark }} onClick={() => place(i)}>
                {c && <span aria-hidden style={{ fontSize: '10cqw', lineHeight: 1, color: c === c.toUpperCase() ? '#fff' : '#10131f', WebkitTextStroke: c === c.toUpperCase() ? '1.4px #10131f' : '1px #8f98b3' }}>{GLYPH[c === c.toUpperCase() ? c.toLowerCase() : c]}︎</span>}
              </button>
            )
          })}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5" role="group" aria-label="Pieces">
          {PIECES.map((p) => (
            <button key={p} aria-pressed={tool === p} aria-label={`Place ${p === p.toUpperCase() ? 'white' : 'black'} ${NAME[p.toLowerCase()]}`}
              className={`flex h-11 w-11 items-center justify-center rounded-lg text-3xl ${tool === p ? 'bg-gold-500 text-ink-950' : 'bg-ink-100 dark:bg-ink-800'}`}
              onClick={() => setTool(p)}>
              <span aria-hidden>{GLYPH[p]}︎</span>
            </button>
          ))}
          <button className={tool === 'erase' ? 'btn-primary' : 'btn-secondary'} aria-pressed={tool === 'erase'} onClick={() => setTool('erase')}>Eraser</button>
        </div>
        <p className="mt-2 text-center text-xs text-ink-400">Pick a piece, then click squares. Clicking a square that already holds that piece removes it.</p>
      </section>

      <aside className="space-y-4">
        <div className="card space-y-4">
          <h1 className="font-display text-2xl font-bold">Board editor</h1>
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={() => { setCells(cellsFromFen(START_FEN)); setTurn('w'); setCastling({ K: true, Q: true, k: true, q: true }) }}>Starting position</button>
            <button className="btn-secondary" onClick={() => { setCells([...EMPTY_CELLS]); setCastling({ K: false, Q: false, k: false, q: false }) }}>Clear board</button>
            <button className="btn-secondary" onClick={() => setFlip((x) => !x)}>Flip</button>
          </div>
          <div>
            <span className="label">Side to move</span>
            <div className="flex gap-2" role="group" aria-label="Side to move">
              {(['w', 'b'] as const).map((c) => <button key={c} className={turn === c ? 'btn-primary' : 'btn-secondary'} aria-pressed={turn === c} onClick={() => setTurn(c)}>{c === 'w' ? 'White' : 'Black'}</button>)}
            </div>
          </div>
          <div>
            <span className="label">Castling rights</span>
            <div className="flex flex-wrap gap-4 text-sm">
              {([['K', 'White short'], ['Q', 'White long'], ['k', 'Black short'], ['q', 'Black long']] as const).map(([k, label]) => (
                <label key={k} className={`flex items-center gap-1.5 ${possible[k] ? '' : 'opacity-40'}`}>
                  <input type="checkbox" className="h-4 w-4 accent-[#f2ad1c]" disabled={!possible[k]} checked={castling[k] && possible[k]} onChange={(e) => setCastling((c) => ({ ...c, [k]: e.target.checked }))} />{label}
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-ink-400">Greyed out options need the king and rook on their home squares.</p>
          </div>
          <div>
            <span className="label">FEN</span>
            <p className="break-all rounded-lg bg-ink-100 px-3 py-2 font-mono text-xs dark:bg-ink-800" data-testid="fen">{fen}</p>
            <div className="mt-2 flex gap-2">
              <button className="btn-secondary" onClick={copy}>{copied ? 'Copied' : 'Copy FEN'}</button>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="ed-fen">Load a FEN</label>
            <div className="flex gap-2">
              <input id="ed-fen" className="input font-mono text-xs" value={fenText} placeholder="paste a FEN here" onChange={(e) => setFenText(e.target.value)} />
              <button className="btn-secondary" onClick={applyFen} disabled={!fenText.trim()}>Load</button>
            </div>
            {fenError && <p role="alert" className="mt-1 text-sm font-medium text-red-500">{fenError}</p>}
          </div>
        </div>

        <div className="card space-y-3" aria-live="polite">
          {!validation.ok ? <p className="text-sm font-medium text-red-500">{validation.error}</p>
            : validation.note ? <p className="text-sm font-medium text-orange-600 dark:text-orange-400">{validation.note}</p>
            : <p className="text-sm font-medium text-mint-600">This position is legal and can be played.</p>}
          <button className="btn-primary w-full" disabled={!playable} onClick={() => navigate(`/computer?fen=${encodeURIComponent(fen)}`)}>Play this position against the computer</button>
        </div>
      </aside>
    </div>
  )
}
