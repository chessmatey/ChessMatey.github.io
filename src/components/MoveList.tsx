import { useEffect, useRef } from 'react'

interface Props {
  sans: string[]
  /** Index into `sans` of the move currently shown, or -1 for the start position. */
  current: number
  onSelect: (index: number) => void
}

export function MoveList({ sans, current, onSelect }: Props) {
  const activeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [current, sans.length])

  if (sans.length === 0) {
    return <p className="py-3 text-center text-sm text-ink-400">No moves yet. White to play.</p>
  }

  const rows: { n: number; w: number; b: number | null }[] = []
  for (let i = 0; i < sans.length; i += 2) rows.push({ n: i / 2 + 1, w: i, b: i + 1 < sans.length ? i + 1 : null })

  const cell = (idx: number) => (
    <button
      ref={idx === current ? activeRef : undefined}
      onClick={() => onSelect(idx)}
      className={`rounded px-2 py-0.5 text-left font-mono text-[13px] transition ${
        idx === current ? 'bg-gold-500 font-bold text-ink-950' : 'hover:bg-ink-100 dark:hover:bg-ink-800'
      }`}
    >
      {sans[idx]}
    </button>
  )

  return (
    <ol className="max-h-[min(20rem,38vh)] overflow-y-auto pr-1" aria-label="Move list">
      {rows.map((r) => (
        <li key={r.n} className="grid grid-cols-[1.75rem_1fr_1fr] items-center gap-1 text-ink-700 dark:text-ink-200">
          <span className="text-xs text-ink-400">{r.n}.</span>
          {cell(r.w)}
          {r.b !== null ? cell(r.b) : <span />}
        </li>
      ))}
    </ol>
  )
}
