import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Chess, type Square } from 'chess.js'
import { Board } from '../components/Board'
import { CATEGORY_LABEL, LESSONS, lessonById, type Lesson, type Step } from '../content/lessons'
import { useAuth } from '../lib/auth'
import { tryMove, checkedKingSquare, type PromotionPiece } from '../lib/chess/engine'
import { playSound } from '../lib/sound'
import { supabase } from '../lib/supabase'

const strip = (s: string) => s.replace(/[+#]/g, '')

function useCompleted() {
  const { user } = useAuth()
  const [done, setDone] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!supabase || !user) return setDone(new Set())
    supabase.from('lesson_progress').select('lesson_id').eq('user_id', user.id).then(({ data }) => setDone(new Set((data ?? []).map((r: { lesson_id: string }) => r.lesson_id))))
  }, [user])
  return { done, add: (id: string) => setDone((d) => new Set(d).add(id)) }
}

/** "1 step", "3 steps"; `zero` replaces the number when there are none */
function countOf(n: number, noun: string, zero?: string): string {
  if (n === 0 && zero) return zero
  return `${n} ${noun}${n === 1 ? '' : 's'}`
}

export function LearnIndex() {
  const { done } = useCompleted()
  const groups = useMemo(() => {
    const m = new Map<Lesson['category'], Lesson[]>()
    for (const l of LESSONS) m.set(l.category, [...(m.get(l.category) ?? []), l])
    return [...m.entries()]
  }, [])
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-4xl font-extrabold tracking-[-0.02em]">Learn chess</h1>
        <p className="mt-1 text-ink-500 dark:text-ink-300">Short interactive lessons with exercises you play on a real board. Sign in to track your progress.</p>
      </div>
      {groups.map(([cat, lessons]) => (
        <section key={cat} aria-label={CATEGORY_LABEL[cat]}>
          <h2 className="mb-2 font-display text-lg font-bold">{CATEGORY_LABEL[cat]}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {lessons.map((l) => (
              <Link key={l.id} to={`/learn/${l.id}`} className="card group flex items-center gap-4 transition duration-200 hover:border-grass-500/50 hover:shadow-lift">
                <div className="pointer-events-none w-20 shrink-0 overflow-hidden rounded-lg" aria-hidden="true">
                  <Board fen={stepPosition(l.steps[0]).fen()} orientation="w" movableColor={null} onMove={() => undefined} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-base font-bold leading-snug">{l.title}</h3>
                    {done.has(l.id) && <span className="text-mint-600" aria-label="Completed">✓</span>}
                  </div>
                  <p className="mt-1 text-sm text-ink-500 dark:text-ink-300">{l.summary}</p>
                  <p className="mt-2 text-xs text-ink-400">{countOf(l.steps.length, 'step')}, {countOf(l.steps.filter((x) => x.exercise).length, 'exercise', 'no exercises')}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ))}
      <Link to="/openings" className="card flex items-center justify-between">
        <span><strong>Opening explorer</strong><span className="block text-sm text-ink-500 dark:text-ink-300">Play moves and see which named openings you are in.</span></span><span aria-hidden>→</span>
      </Link>
    </div>
  )
}

function stepPosition(step: Step): Chess {
  const chess = new Chess(step.fen)
  for (const m of step.moves ?? []) chess.move(m)
  return chess
}

export function LessonView() {
  const { id = '' } = useParams()
  const lesson = lessonById(id)
  const { user } = useAuth()
  const { add } = useCompleted()
  const [i, setI] = useState(0)
  const [solved, setSolved] = useState<Set<number>>(new Set())
  const [override, setOverride] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const [showHint, setShowHint] = useState(false)
  const [finished, setFinished] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const step = lesson?.steps[i]
  const base = useMemo(() => {
    if (!step) return null
    try { return stepPosition(step) } catch { return null }
  }, [step])

  useEffect(() => { setOverride(null); setFeedback(null); setShowHint(false) }, [i, id])

  if (!lesson || !step) {
    return <div className="card mx-auto max-w-md text-center"><h1 className="font-display text-xl font-bold">Lesson not found</h1><Link to="/learn" className="btn-primary mt-4">All lessons</Link></div>
  }
  if (!base) return <p role="alert" className="card text-red-500">This lesson step has invalid chess data.</p>

  const ex = step.exercise
  const isSolved = solved.has(i)
  const fen = override ?? base.fen()
  const sideToMove = base.turn()
  const exercisesDone = lesson.steps.every((s, idx) => !s.exercise || solved.has(idx))
  const last = i === lesson.steps.length - 1

  const onMove = (from: Square, to: Square, promotion?: PromotionPiece) => {
    if (!ex || isSolved) return
    const trial = new Chess(base.fen())
    const m = tryMove(trial, from, to, promotion)
    if (!m) return
    if (ex.answers.some((a) => strip(a) === strip(m.san))) {
      setOverride(trial.fen())
      setSolved((s) => new Set(s).add(i))
      setFeedback({ ok: true, text: ex.explanation })
      playSound('check')
    } else {
      setFeedback({ ok: false, text: `${m.san} isn't the move we're looking for. Try again.` })
      playSound('move')
    }
  }

  const complete = async () => {
    setSaveError(null)
    if (supabase && user) {
      const { error } = await supabase.from('lesson_progress').insert({ user_id: user.id, lesson_id: lesson.id })
      if (error && error.code !== '23505') return setSaveError(error.message) // 23505: already completed
    }
    add(lesson.id)
    setFinished(true)
  }

  if (finished) {
    const idx = LESSONS.findIndex((l) => l.id === lesson.id)
    const next = LESSONS[idx + 1]
    return (
      <div className="card fade-up mx-auto max-w-md space-y-3 text-center">
        <p className="text-4xl" aria-hidden>🎉</p>
        <h1 className="font-display text-2xl font-bold">Lesson complete</h1>
        <p className="text-sm text-ink-500 dark:text-ink-300">{user ? 'Progress saved and XP awarded.' : 'Sign in next time to save progress and earn XP.'}</p>
        <div className="flex justify-center gap-2">
          {next && <Link to={`/learn/${next.id}`} className="btn-primary" onClick={() => { setFinished(false); setI(0); setSolved(new Set()) }}>Next: {next.title}</Link>}
          <Link to="/learn" className="btn-secondary">All lessons</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto grid max-w-5xl items-start gap-6 lg:grid-cols-[minmax(0,520px)_1fr]">
      <div className="mx-auto w-full max-w-[max(300px,min(520px,calc(100dvh-14rem)))]">
        <Board fen={fen} orientation={ex ? sideToMove : 'w'} movableColor={ex && !isSolved ? sideToMove : null} checkSquare={checkedKingSquare(new Chess(fen))} onMove={onMove} />
      </div>
      <section className="card space-y-4" aria-label="Lesson">
        <div className="flex items-center justify-between text-xs text-ink-400">
          <Link to="/learn" className="font-semibold hover:text-gold-600">← All lessons</Link>
          <span>Step {i + 1} of {lesson.steps.length}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800"><div className="h-full bg-gold-500 transition-all" style={{ width: `${((i + 1) / lesson.steps.length) * 100}%` }} /></div>
        <h1 className="font-display text-2xl font-bold">{step.title}</h1>
        <p className="leading-relaxed text-ink-700 dark:text-ink-200">{step.text}</p>
        {ex && (
          <div className={`rounded-xl border p-4 ${feedback?.ok ? 'border-mint-500 bg-mint-500/10' : 'border-gold-500/50 bg-gold-300/10'}`} aria-live="polite">
            <p className="font-semibold">{ex.prompt}</p>
            {!isSolved && ex.hint && (showHint ? <p className="mt-1 text-sm text-ink-500 dark:text-ink-300">Hint: {ex.hint}</p> : <button className="mt-1 text-sm font-semibold text-gold-600 dark:text-gold-400" onClick={() => setShowHint(true)}>Show hint</button>)}
            {feedback && <p className={`mt-2 text-sm font-medium ${feedback.ok ? 'text-mint-600' : 'text-red-500'}`}>{feedback.ok ? '✓ Correct. ' : ''}{feedback.text}</p>}
          </div>
        )}
        {saveError && <p role="alert" className="text-sm text-red-500">{saveError}</p>}
        <div className="flex justify-between gap-2">
          <button className="btn-secondary" onClick={() => setI((n) => n - 1)} disabled={i === 0}>Back</button>
          {last ? (
            <button className="btn-primary" onClick={complete} disabled={!exercisesDone}>{exercisesDone ? 'Complete lesson' : 'Finish the exercises first'}</button>
          ) : (
            <button className="btn-primary" onClick={() => setI((n) => n + 1)} disabled={Boolean(ex) && !isSolved}>{ex && !isSolved ? 'Solve to continue' : 'Next'}</button>
          )}
        </div>
      </section>
    </div>
  )
}
