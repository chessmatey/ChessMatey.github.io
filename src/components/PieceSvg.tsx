import type { Color, PieceSymbol } from 'chess.js'

/**
 * Original vector chess pieces (drawn for chessmatey, not copied from any set). One 100x100 drawing per piece
 * type; colour only changes the fill/stroke, so white and black are always consistent.
 */
/** A circle as a path, centred on (x, y). */
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`

const BODY: Record<PieceSymbol, string[]> = {
  p: [
    'M50 20a13 13 0 1 1 0 26a13 13 0 0 1 0-26z',
    'M40 50h20c1 6-2 9-4 12c6 3 12 9 13 18H31c1-9 7-15 13-18c-2-3-5-6-4-12z',
  ],
  r: [
    'M27 18h13v9h7v-9h6v9h7v-9h13v26l-8 7v17l7 6v8H28v-8l7-6V51l-8-7z',
  ],
  n: [
    'M26 82c0-22 6-33 18-44c-6 1-10 4-14 8c-3-1-5-4-4-7c3-7 11-11 16-19l5 3c3-5 5-8 7-10c4 4 6 7 8 10c14 5 22 18 22 36c0 8-1 14-1 23z',
  ],
  b: [
    'M50 10a6 6 0 1 1 0 12a6 6 0 0 1 0-12z',
    'M50 20c13 9 21 22 15 36c-2 4-5 6-5 9h-20c0-3-3-5-5-9c-6-14 2-27 15-36z',
    'M33 82c4-8 8-12 9-17h16c1 5 5 9 9 17z',
  ],
  q: [
    // crown with five points, a waist and a flared foot; the balls sit exactly on the points
    'M19 38L31 60L34 33L43 58L50 29L57 58L66 33L69 60L81 38C80 58 74 65 72 75L75 82H25L28 75C26 65 20 58 19 38z',
    dot(19, 34, 4.4), dot(34, 29, 4.4), dot(50, 25, 4.8), dot(66, 29, 4.4), dot(81, 34, 4.4),
  ],
  k: [
    'M46 8h8v8h8v8h-8v8h-8v-8h-8v-8h8z',
    'M50 34c20 0 32 12 28 28c-1 6-3 12-3 20H25c0-8-2-14-3-20c-4-16 8-28 28-28z',
  ],
}
const BASE = 'M24 90a5 5 0 0 1 5-5h42a5 5 0 0 1 5 5v2H24z'
// thin detail lines drawn on top so every piece reads clearly at small sizes
const DETAIL: Partial<Record<PieceSymbol, string>> = {
  p: 'M41 51h18',
  r: 'M30 46h40M36 66h28',
  n: 'M40 34c-3 3-5 6-6 10M56 25c10 4 15 12 17 22',
  b: 'M44 34l12-9M40 60h20',
  q: 'M30 72h40',
  k: 'M32 66c10 5 26 5 36 0',
}

/** Colour sets for the drawn pieces. 'classic' is the default; the others only change the colours. */
export const PIECE_PALETTES = {
  classic: { label: 'Classic', w: { fill: '#fbfbf8', stroke: '#1a1d29', detail: '#6b7186' }, b: { fill: '#2b3040', stroke: '#0b0d14', detail: '#9aa3bd' } },
  ivory: { label: 'Ivory and ebony', w: { fill: '#f3ead2', stroke: '#4a3426', detail: '#9a8466' }, b: { fill: '#3b2a22', stroke: '#150d09', detail: '#b8a08a' } },
  steel: { label: 'Steel', w: { fill: '#e6edf6', stroke: '#1f2f4d', detail: '#6c82a8' }, b: { fill: '#1d2740', stroke: '#070b16', detail: '#7f9bd0' } },
  gilt: { label: 'Gold and night', w: { fill: '#f2cf6a', stroke: '#5a4108', detail: '#9a7414' }, b: { fill: '#262033', stroke: '#0c0914', detail: '#b9a8e0' } },
} as const
export type PiecePaletteId = keyof typeof PIECE_PALETTES

export function PieceSvg({ type, color, className, palette = 'classic', shadow = true }: { type: PieceSymbol; color: Color; className?: string; palette?: PiecePaletteId; shadow?: boolean }) {
  const white = color === 'w'
  const { fill, stroke, detail } = (PIECE_PALETTES[palette] ?? PIECE_PALETTES.classic)[white ? 'w' : 'b']
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden focusable="false" style={shadow ? { filter: 'drop-shadow(0 2px 1.5px rgba(0,0,0,.35))' } : undefined}>
      <g fill={fill} stroke={stroke} strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
        {BODY[type].map((d, i) => (
          <path key={i} d={d} />
        ))}
        <path d={BASE} />
        {type === 'n' && <circle cx="52" cy="31" r="2.6" fill={stroke} stroke="none" />}
      </g>
      {DETAIL[type] && <path d={DETAIL[type]} fill="none" stroke={detail} strokeWidth="2.2" strokeLinecap="round" />}
    </svg>
  )
}
