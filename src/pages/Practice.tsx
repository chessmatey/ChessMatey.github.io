import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Chess, type Square } from 'chess.js'
import { Board } from '../components/Board'
import { useAuth } from '../lib/auth'
import { readLocalMistakes, recordLocalAttempt, removeLocalMistake } from '../lib/localMistakes'
import { checkedKingSquare, tryMove, type PromotionPiece } from '../lib/chess/engine'
import { friendlyError } from '../lib/online'
import { playSound } from '../lib/sound'
import { supabase } from '../lib/supabase'

interface Mistake {
  /** "db:12" for an online game (saved on your account), "local:..." for a game against the computer (saved in this browser) */
  id: string
  game_id: string | null
  source: string | null
  ply: number
  fen: string
  played_uci: string
  best_uci: string
  best_san: string
  loss_cp: number
  kind: 'mistake' | 'blunder' | 'missed_win'
  attempts: number
  solved_at: string | null
}

const KIND_LABEL = { mistake: 'Mistake', blunder: 'Blunder', missed_win: 'Missed win' } as const

function PracticeInner() {
  const { user } = useAuth()
  const [items, setItems] = useState<Mistake[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [id, setId] = useState<string | null>(null)
  const [fen, setFen] = useState<string>('')
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const [revealed, setRevealed] = useState(false)

  const load = useCallback(async () => {
    const local: Mistake[] = readLocalMistakes().map((m) => ({ ...m, id: `local:${m.id}`, game_id: null }))
    let online: Mistake[] = []
    if (supabase && user) {
      const { data, error: err } = await supabase.from('practice_mistakes')
        .select('id,game_id,ply,fen,played_uci,best_uci,best_san,loss_cp,kind,attempts,solved_at')
        .order('solved_at', { ascending: true, nullsFirst: true }).order('created_at', { ascending: false }).limit(300)
      if (err) return setError(err.message)
      online = ((data ?? []) as unknown as (Omit<Mistake, 'id' | 'source'> & { id: number })[]).map((m) => ({ ...m, id: `db:${m.id}`, source: null }))
    }
    // unsolved first, as before
    setItems([...online, ...local].sort((a, b) => Number(!!a.solved_at) - Number(!!b.solved_at)))
  }, [user])
  useEffect(() => { void load() }, [load])

  const current = useMemo(() => items?.find((m) => m.id === id) ?? null, [items, id])
  const open = (m: Mistake) => { setId(m.id); setFen(m.fen); setFeedback(null); setRevealed(false) }

  const unsolved = items?.filter((m) => !m.solved_at) ?? []
  const next = () => {
    const n = unsolved.find((m) => m.id !== id) ?? unsolved[0]
    if (n) open(n)
    else { setId(null); setFeedback(null) }
  }

  const record = async (m: Mistake, solved: boolean) => {
    const patch = solved ? { attempts: m.attempts + 1, solved_at: new Date().toISOString() } : { attempts: m.attempts + 1 }
    if (m.id.startsWith('local:')) {
      recordLocalAttempt(m.id.slice(6), solved)
      setItems((prev) => prev?.map((x) => (x.id === m.id ? { ...x, ...patch } : x)) ?? prev)
      return
    }
    if (!supabase) return
    const { error: err } = await supabase.from('practice_mistakes').update(patch).eq('id', Number(m.id.slice(3)))
    if (err) setError(friendlyError(err.message))
    else setItems((prev) => prev?.map((x) => (x.id === m.id ? { ...x, ...patch } : x)) ?? prev)
  }

  const onMove = (from: Square, to: Square, promotion?: PromotionPiece) => {
    if (!current || feedback?.ok || revealed) return
    const trial = new Chess(current.fen)
    const mv = tryMove(trial, from, to, promotion)
    if (!mv) return
    const uci = mv.from + mv.to + (mv.promotion ?? '')
    if (uci === current.best_uci) {
      setFen(trial.fen())
      setFeedback({ ok: true, text: `Correct: ${current.best_san} was the engine's choice.` })
      playSound('move')
      void record(current, true)
    } else {
      setFeedback({ ok: false, text: uci === current.played_uci ? 'That is the move you played in the game. Look for something better.' : 'Not the engine\'s first choice. Try again, or show the answer.' })
      void record(current, false)
    }
  }

  const reveal = () => {
    if (!current) return
    const t = new Chess(current.fen)
    tryMove(t, current.best_uci.slice(0, 2) as Square, current.best_uci.slice(2, 4) as Square, (current.best_uci[4] as PromotionPiece | undefined))
    setFen(t.fen())
    setRevealed(true)
    setFeedback({ ok: false, text: `The engine preferred ${current.best_san}.` })
  }

  const remove = async (m: Mistake) => {
    if (m.id.startsWith('local:')) removeLocalMistake(m.id.slice(6))
    else if (supabase) await supabase.from('practice_mistakes').delete().eq('id', Number(m.id.slice(3)))
    if (id === m.id) setId(null)
    void load()
  }

  const orientation = current ? (current.fen.split(' ')[1] === 'b' ? 'b' : 'w') : 'w'
  const checkSquare = useMemo(() => (fen ? checkedKingSquare(new Chess(fen)) : null), [fen])

  if (error) return <p role="alert" className="card text-sm text-red-500">{error}</p>
  if (items === null) return <div className="flex justify-center py-16"><span className="spinner !h-8 !w-8" aria-label="Loading" /></div>

  if (items.length === 0) {
    return (
      <div className="card mx-auto max-w-md text-center">
        <h1 className="font-display text-2xl font-bold">Practise your mistakes</h1>
        <p className="mt-2 text-sm text-ink-500 dark:text-ink-300">
          Nothing saved yet. After a game against the computer, press Quick analysis, run the Stockfish analysis and choose "Save to practice". For online games, open one in <Link to="/archive" className="underline">your archive</Link> and do the same.
        </p>
      </div>
    )
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,560px)_1fr]">
      <section className="space-y-3">
        {current ? (
          <>
            <Board fen={fen} orientation={orientation} movableColor={feedback?.ok || revealed ? null : orientation} checkSquare={checkSquare} onMove={onMove} />
            <div className="card !p-4 text-sm" aria-live="polite">
              <p className="font-semibold">{KIND_LABEL[current.kind]} on move {Math.ceil(current.ply / 2)}: find the better move for {orientation === 'w' ? 'White' : 'Black'}.</p>
              {feedback && <p className={`mt-1 font-medium ${feedback.ok ? 'text-mint-600' : 'text-orange-600 dark:text-orange-400'}`}>{feedback.text}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {!feedback?.ok && !revealed && <button className="btn-secondary" onClick={reveal}>Show answer</button>}
                <button className="btn-primary" onClick={next}>Next position</button>
                {current.game_id && <Link to={`/analysis?game=${current.game_id}`} className="btn-secondary">Open game analysis</Link>}
              </div>
            </div>
          </>
        ) : (
          <div className="card text-center">
            <h1 className="font-display text-2xl font-bold">Practise your mistakes</h1>
            <p className="mt-2 text-sm text-ink-500 dark:text-ink-300">{unsolved.length === 0 ? 'You have solved every saved position. Nice work.' : `${unsolved.length} position${unsolved.length === 1 ? '' : 's'} to practise.`}</p>
            {unsolved.length > 0 && <button className="btn-primary mt-4" onClick={next}>Start</button>}
          </div>
        )}
      </section>

      <section className="card !p-0 overflow-hidden">
        <ul>
          {items.map((m) => (
            <li key={m.id} className={`flex items-center gap-3 border-b border-ink-200/70 px-4 py-2.5 last:border-0 dark:border-white/[.07] ${m.id === id ? 'bg-gold-300/20' : ''}`}>
              <button className="min-w-0 flex-1 text-left" onClick={() => open(m)}>
                <span className="block text-sm font-semibold">{KIND_LABEL[m.kind]} · move {Math.ceil(m.ply / 2)}</span>
                <span className="block text-xs text-ink-400">Lost about {(m.loss_cp / 100).toFixed(1)} pawns, {m.attempts} attempt{m.attempts === 1 ? '' : 's'}{m.source ? `, ${m.source}` : ''}</span>
              </button>
              {m.solved_at ? <span className="text-xs font-semibold text-mint-600">Solved ✓</span> : null}
              <button className="btn-secondary !px-2 !py-1 text-xs" onClick={() => remove(m)} aria-label="Delete saved position">✕</button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

export default function Practice() {
  // positions from computer games are kept in this browser, so the page works without an account
  return <PracticeInner />
}
