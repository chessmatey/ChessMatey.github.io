import type { BadgeKind } from '../lib/chess/badges'

const STYLE: Record<BadgeKind, { bg: string; label: string }> = {
  checkmate: { bg: '#d6402f', label: 'Checkmate' },
  winner: { bg: '#81b64c', label: 'Winner' },
  draw: { bg: '#8d8982', label: 'Draw' },
  brilliant: { bg: '#1bada6', label: 'Brilliant move' },
  best: { bg: '#81b64c', label: 'Best move' },
  inaccuracy: { bg: '#f7c631', label: 'Inaccuracy' },
  mistake: { bg: '#e58f2a', label: 'Mistake' },
  blunder: { bg: '#ca3431', label: 'Blunder' },
}

const TEXT: Partial<Record<BadgeKind, string>> = {
  checkmate: '#',
  draw: '½',
  brilliant: '!!',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
}

/** The small round badge drawn on a corner of a square. It pops in when it appears. */
export function SquareBadge({ kind }: { kind: BadgeKind }) {
  const { bg, label } = STYLE[kind]
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-badge={kind}
      className="cm-badge pointer-events-none absolute right-[2%] top-[2%] z-30 grid h-[38%] w-[38%] place-items-center rounded-full text-white shadow-[0_1px_4px_rgba(0,0,0,.45)] ring-[1.5px] ring-white/90"
      style={{ background: bg, containerType: 'inline-size' }}
    >
      {kind === 'winner' ? (
        <svg viewBox="0 0 24 24" className="h-[62%] w-[62%]" fill="currentColor" aria-hidden>
          <path d="M3 18h18l-1.6-11-4.6 4-2.8-6.5-2.8 6.5-4.6-4zM4 20h16v2H4z" />
        </svg>
      ) : (
        <span className="font-display font-extrabold leading-none" style={{ fontSize: '58cqw' }}>
          {TEXT[kind]}
        </span>
      )}
    </span>
  )
}
