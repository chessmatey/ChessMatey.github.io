import { Link } from 'react-router-dom'

interface Props {
  title: string
  phase: string
  blurb: string
  needs?: string
}

/** Honest placeholder for features that are planned but not built yet. */
export default function ComingSoon({ title, phase, blurb, needs }: Props) {
  return (
    <div className="mx-auto max-w-lg pt-10 text-center">
      <div className="card fade-up space-y-3">
        <span className="mx-auto inline-block rounded-full bg-ink-100 px-3 py-1 text-xs font-bold uppercase tracking-widest text-ink-500 dark:bg-ink-800 dark:text-ink-300">
          Not built yet · {phase}
        </span>
        <h1 className="font-display text-3xl font-bold">{title}</h1>
        <p className="text-ink-500 dark:text-ink-300">{blurb}</p>
        {needs && <p className="text-xs text-ink-400">{needs}</p>}
        <Link to="/play" className="btn-primary">
          Play on this device meanwhile
        </Link>
      </div>
    </div>
  )
}
