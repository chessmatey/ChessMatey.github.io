import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import type { BoardBadge } from '../lib/chess/badges'
import { SquareBadge } from './SquareBadge'
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import { FILES, legalTargets, squareName, type PromotionPiece, type Target } from '../lib/chess/engine'
import { premoveTargets } from '../lib/chess/premove'
import { BOARD_THEMES, useSettings, type PieceStyle } from '../lib/settings'
import { PieceSvg } from './PieceSvg'

const FILLED: Record<PieceSymbol, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
const HOLLOW: Record<PieceSymbol, string> = { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' }
const TEXT_VARIANT = '︎' // stop platforms from rendering the pawn as an emoji

export interface BoardProps {
  fen: string
  orientation: Color
  /** Which side the person using this board may move. `null` = view only. */
  movableColor: Color | 'both' | null
  lastMove?: { from: Square; to: Square } | null
  checkSquare?: Square | null
  /** A suggested move (hint): both squares are tinted green. */
  hint?: { from: Square; to: Square } | null
  /** Badges drawn on the corner of a square (checkmate, winner, brilliant move, ...). */
  badges?: BoardBadge[]
  onMove: (from: Square, to: Square, promotion?: PromotionPiece) => void
  /** If set, this colour may queue a premove while it is the opponent's turn. */
  premoveColor?: Color | null
  /** The currently queued premove, shown on the board. */
  premove?: { from: Square; to: Square } | null
  onPremove?: (from: Square, to: Square, promotion?: PromotionPiece) => void
  /** Called when the person cancels a queued premove (right click or Escape). */
  onClearPremove?: () => void
}

interface DragState {
  from: Square
  piece: { type: PieceSymbol; color: Color }
  x: number
  y: number
  moved: boolean
}

function PieceGlyph({ type, color, style }: { type: PieceSymbol; color: Color; style: PieceStyle }) {
  if (style !== 'outline') return <PieceSvg type={type} color={color} palette={style} className="pointer-events-none h-[88%] w-[88%] select-none" />
  const hollow = color === 'w'
  const glyph = (hollow ? HOLLOW : FILLED)[type] + TEXT_VARIANT
  const fill = '#10131f'
  const stroke = color === 'b' ? '1px #8f98b3' : '0px transparent'
  return (
    <span
      aria-hidden
      className="pointer-events-none select-none leading-none"
      style={{ color: fill, WebkitTextStroke: stroke, fontSize: '10.4cqw', lineHeight: 1, textShadow: '0 1px 2px rgba(0,0,0,.35)' }}
    >
      {glyph}
    </span>
  )
}

export function Board({ fen, orientation, movableColor, lastMove, checkSquare, hint, badges, onMove, premoveColor, premove, onPremove, onClearPremove }: BoardProps) {
  const { settings } = useSettings()
  const theme = BOARD_THEMES[settings.boardTheme]
  const boardRef = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState<Square | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square; premove?: boolean } | null>(null)
  const droppedRef = useRef(false)

  const chess = useMemo(() => new Chess(fen), [fen])
  const turn = chess.turn()
  const grid = useMemo(() => chess.board(), [chess])

  // A new position invalidates any half-finished interaction.
  useEffect(() => {
    setSelected(null)
    setDrag(null)
    setPendingPromotion(null)
  }, [fen])

  useEffect(() => {
    droppedRef.current = false
  })

  const canMoveColor = (c: Color) => c === turn && (movableColor === 'both' || movableColor === c)
  // Premoves are only for the side that is waiting for the opponent to move.
  const canPremove = (c: Color) => !!onPremove && premoveColor === c && c !== turn

  const targets = useMemo<Map<Square, Target>>(() => {
    const from = drag?.from ?? selected
    if (!from) return new Map()
    const piece = chess.get(from)
    if (piece && premoveColor === piece.color && piece.color !== turn && onPremove) {
      return new Map(premoveTargets(fen, from).map((t) => [t.to, t]))
    }
    return new Map(legalTargets(chess, from).map((t) => [t.to, t]))
  }, [chess, fen, turn, premoveColor, onPremove, selected, drag?.from])

  // Escape cancels a queued premove.
  useEffect(() => {
    if (!premove || !onClearPremove) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClearPremove()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [premove, onClearPremove])

  const squareFromPoint = (clientX: number, clientY: number): Square | null => {
    const rect = boardRef.current?.getBoundingClientRect()
    if (!rect) return null
    const col = Math.floor(((clientX - rect.left) / rect.width) * 8)
    const row = Math.floor(((clientY - rect.top) / rect.height) * 8)
    if (col < 0 || col > 7 || row < 0 || row > 7) return null
    return orientation === 'w' ? squareName(col, 8 - row) : squareName(7 - col, row + 1)
  }

  const attemptMove = (from: Square, to: Square) => {
    const piece = chess.get(from)
    const isPremove = !!piece && canPremove(piece.color)
    const t = (isPremove ? targets : new Map(legalTargets(chess, from).map((x) => [x.to, x]))).get(to)
    if (!t) return false
    if (t.promotion) {
      setPendingPromotion({ from, to, premove: isPremove })
      setSelected(null)
      return true
    }
    if (isPremove) {
      onPremove?.(from, to)
      setSelected(null)
    } else {
      onMove(from, to)
    }
    return true
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pendingPromotion) return
    if (e.button > 0) {
      if (e.button === 2 && premove) onClearPremove?.()
      return
    }
    const sq = squareFromPoint(e.clientX, e.clientY)
    if (!sq) return
    const piece = chess.get(sq)

    if (selected && targets.has(sq)) {
      attemptMove(selected, sq) // click-to-move: the piece slides, so animation stays on
      return
    }
    if (piece && (canMoveColor(piece.color) || canPremove(piece.color))) {
      setSelected(sq)
      setDrag({ from: sq, piece, x: e.clientX, y: e.clientY, moved: false })
      boardRef.current?.setPointerCapture(e.pointerId)
      return
    }
    setSelected(null)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag) return
    const moved = drag.moved || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4
    setDrag({ ...drag, x: e.clientX, y: e.clientY, moved })
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag) return
    const { from, moved } = drag
    setDrag(null)
    if (boardRef.current?.hasPointerCapture(e.pointerId)) boardRef.current.releasePointerCapture(e.pointerId)
    if (!moved) return // a plain click: keep the piece selected for click-to-move
    const to = squareFromPoint(e.clientX, e.clientY)
    if (to && to !== from) {
      droppedRef.current = true
      if (!attemptMove(from, to)) setSelected(null)
    } else if (!to) {
      setSelected(null)
    }
  }

  const choosePromotion = (p: PromotionPiece) => {
    if (!pendingPromotion) return
    if (pendingPromotion.premove) onPremove?.(pendingPromotion.from, pendingPromotion.to, p)
    else onMove(pendingPromotion.from, pendingPromotion.to, p)
    setPendingPromotion(null)
  }

  const ranks = orientation === 'w' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8]
  const fileIdx = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0]
  const skipAnimation = droppedRef.current || !settings.animations

  const boardRect = boardRef.current?.getBoundingClientRect()

  return (
    <div className="relative w-full select-none" style={{ containerType: 'inline-size' }}>
      <div
        ref={boardRef}
        role="grid"
        aria-label="Chessboard"
        className="relative grid aspect-square w-full touch-none grid-cols-8 grid-rows-8 overflow-hidden rounded-xl shadow-[0_24px_48px_-18px_rgba(10,14,28,.55)] ring-1 ring-black/15"
        style={{ cursor: drag?.moved ? 'grabbing' : 'default' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setDrag(null)}
        onContextMenu={(e) => {
          if (premove) {
            e.preventDefault()
            onClearPremove?.()
          }
        }}
      >
        {ranks.map((rank, row) =>
          fileIdx.map((f, col) => {
            const sq = squareName(f, rank)
            // a1 (file 0, rank 1) is a dark square, so light squares have an even file+rank sum.
            const isLight = (f + rank) % 2 === 0
            const cell = grid[8 - rank][f]
            const target = targets.get(sq)
            const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq)
            const isCheck = checkSquare === sq
            const badge = badges?.find((b) => b.square === sq)
            const dragging = drag?.moved && drag.from === sq
            let slideStyle: CSSProperties | undefined
            let pieceKey: string = sq + (cell ? cell.color + cell.type : '')
            if (!skipAnimation && lastMove && lastMove.to === sq && cell) {
              const fromFile = FILES.indexOf(lastMove.from[0] as (typeof FILES)[number])
              const fromRank = Number(lastMove.from[1])
              const dx = (fromFile - f) * (orientation === 'w' ? 1 : -1)
              const dy = (rank - fromRank) * (orientation === 'w' ? 1 : -1)
              slideStyle = { ['--dx' as string]: `${dx * 100}%`, ['--dy' as string]: `${dy * 100}%`, animation: 'cm-slide 140ms ease-out' }
              pieceKey = `${pieceKey}@${fen}`
            }
            return (
              <div
                key={sq}
                role="gridcell"
                aria-label={`${sq}${cell ? ` ${cell.color === 'w' ? 'white' : 'black'} ${cell.type}` : ''}`}
                data-square={sq}
                className="relative flex items-center justify-center"
                style={{ background: isLight ? theme.light : theme.dark }}
              >
                {isLast && <div className="absolute inset-0 bg-yellow-300/45" />}
                {selected === sq && <div className="absolute inset-0 bg-sky-400/45" />}
                {hint && (hint.from === sq || hint.to === sq) && <div className="absolute inset-0 bg-grass-400/60 ring-2 ring-inset ring-grass-300" data-hint />}
                {premove && (premove.from === sq || premove.to === sq) && <div className="absolute inset-0 bg-rose-500/45" data-premove />}
                {isCheck && (
                  <div className="cm-check absolute inset-0" style={{ background: 'radial-gradient(circle, rgba(239,68,68,.95) 0%, rgba(239,68,68,.55) 45%, transparent 72%)' }} />
                )}
                {badge?.kind === 'brilliant' && (
                  <>
                    <div className="cm-brilliant-ring pointer-events-none absolute inset-0 z-[5]" />
                    <div className="cm-sparkles pointer-events-none absolute inset-0 z-[25]" aria-hidden>
                      {[0, 1, 2, 3, 4, 5].map((n) => (
                        <i key={n} style={{ ['--a' as string]: `${n * 60 + 20}deg` }} />
                      ))}
                    </div>
                  </>
                )}
                {badge?.kind === 'winner' && <div className="cm-winner-glow pointer-events-none absolute inset-0 z-[5]" />}
                {col === 0 && (
                  <span className="pointer-events-none absolute left-[4%] top-[2%] text-[2.2cqw] font-semibold" style={{ color: isLight ? theme.dark : theme.light }}>
                    {rank}
                  </span>
                )}
                {row === 7 && (
                  <span className="pointer-events-none absolute bottom-[2%] right-[5%] text-[2.2cqw] font-semibold" style={{ color: isLight ? theme.dark : theme.light }}>
                    {FILES[f]}
                  </span>
                )}
                {cell && (
                  <div key={pieceKey} className="relative z-10 flex h-full w-full items-center justify-center" style={{
                      ...slideStyle,
                      ...(badge?.kind === 'checkmate' ? { animation: 'cm-topple 650ms 380ms cubic-bezier(.5,0,.9,.6) forwards', transformOrigin: '50% 100%' } : {}),
                      opacity: dragging ? 0.3 : 1,
                    }}>
                    <PieceGlyph type={cell.type} color={cell.color} style={settings.pieceStyle} />
                  </div>
                )}
                {badge && <SquareBadge kind={badge.kind} />}
                {settings.showLegalMoves && target && !target.capture && (
                  <div className="pointer-events-none absolute z-20 h-[28%] w-[28%] rounded-full bg-black/25" />
                )}
                {settings.showLegalMoves && target && target.capture && (
                  <div className="pointer-events-none absolute inset-[4%] z-20 rounded-full border-[0.9cqw] border-black/25" />
                )}
              </div>
            )
          }),
        )}
      </div>

      {drag?.moved && boardRect && (
        <div
          className="pointer-events-none fixed z-50 flex items-center justify-center"
          style={{
            left: drag.x - boardRect.width / 16,
            top: drag.y - boardRect.width / 16,
            width: boardRect.width / 8,
            height: boardRect.width / 8,
            containerType: 'inline-size',
          }}
        >
          <span className="flex h-full w-full items-center justify-center" style={{ fontSize: '90cqw', lineHeight: 1 }}>
            <PieceGlyphLarge type={drag.piece.type} color={drag.piece.color} style={settings.pieceStyle} />
          </span>
        </div>
      )}

      {pendingPromotion && (
        <div className="absolute inset-0 z-40 flex items-center justify-center rounded-xl bg-ink-950/60 backdrop-blur-sm" role="dialog" aria-label="Choose promotion piece">
          <div className="flex gap-2 rounded-2xl bg-white p-3 shadow-card dark:bg-ink-800">
            {(['q', 'r', 'b', 'n'] as const).map((p) => (
              <button
                key={p}
                onClick={() => choosePromotion(p)}
                aria-label={`Promote to ${{ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }[p]}`}
                className="flex h-16 w-16 items-center justify-center rounded-xl bg-ink-100 p-1 transition hover:bg-gold-300 dark:bg-ink-700 dark:hover:bg-gold-500"
              >
                <PieceSvg type={p} color={(pendingPromotion.premove ? premoveColor : chess.turn()) ?? 'w'} palette={settings.pieceStyle === 'outline' ? 'classic' : settings.pieceStyle} className="h-full w-full" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** Same piece, but sized by the parent (used for the floating dragged piece). */
function PieceGlyphLarge({ type, color, style }: { type: PieceSymbol; color: Color; style: PieceStyle }) {
  if (style !== 'outline') return <PieceSvg type={type} color={color} palette={style} className="h-full w-full" />
  const hollow = color === 'w'
  const glyph = (hollow ? HOLLOW : FILLED)[type] + TEXT_VARIANT
  return (
    <span
      style={{
        color: '#10131f',
        WebkitTextStroke: color === 'b' ? '1px #8f98b3' : '0px transparent',
        textShadow: '0 4px 10px rgba(0,0,0,.45)',
      }}
    >
      {glyph}
    </span>
  )
}
