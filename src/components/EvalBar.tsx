import { formatScore, winPercent, scoreToCp, type Score } from '../lib/engine/uci'

/** Vertical evaluation bar: the white part is White's share of the winning chances according to the engine. */
export function EvalBar({ score, flipped }: { score: Score | null; flipped: boolean }) {
  const white = score ? winPercent(scoreToCp(score)) : 50
  const label = score ? formatScore(score).replace('-', '') : '…'
  const whiteAhead = score ? scoreToCp(score) >= 0 : true
  return (
    <div
      className="relative w-6 shrink-0 self-stretch overflow-hidden rounded-md bg-[#403d39]"
      role="img"
      aria-label={score ? `Engine evaluation ${formatScore(score)} (positive favours White)` : 'Evaluation loading'}
      data-eval-bar
    >
      <div
        className={`absolute inset-x-0 bg-[#f0f0ea] transition-[height] duration-500 ${flipped ? 'top-0' : 'bottom-0'}`}
        style={{ height: `${white}%` }}
      />
      <span
        className={`absolute inset-x-0 whitespace-nowrap text-center text-[9px] font-bold leading-none tracking-tighter ${whiteAhead ? (flipped ? 'top-1 text-[#403d39]' : 'bottom-1 text-[#403d39]') : (flipped ? 'bottom-1 text-[#f0f0ea]' : 'top-1 text-[#f0f0ea]')}`}
      >
        {label}
      </span>
    </div>
  )
}
