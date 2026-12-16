import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Chess } from 'chess.js'
import { friendlyError, rpc } from '../lib/online'
import { StockfishClient } from '../lib/engine/stockfish'
import { summariseEngine, type AnalysedMove, type EngineSummary } from '../lib/fairplay'

interface Reason { code: string; points: number; detail: string }
interface Flag {
  id: number; game_id: string; user_id: string; username: string; score: number; reasons: Reason[]; engine: EngineSummary | null
  status: 'open' | 'cleared' | 'confirmed'; source: string; note: string | null; created_at: string; suspended: boolean
  confirmed_before: number; flags_total: number; reports_30d: number; linked_accounts: number; time_kind: string; base_seconds: number; increment_seconds: number
  rating_before: number | null; account_created: string
}
interface GameReview {
  white: string; black: string; white_id: string; black_id: string; result: string | null; end_reason: string | null
  rated: boolean; voided: boolean
  moves: { ply: number; uci: string; san: string; fen_after: string }[]
  times: { ply: number; think_ms: number | null; reflex: boolean; blur: number; hidden_ms: number }[]
}

const START_FEN = new Chess().fen()
const DEPTH = 14

/** Moderators' fair-play queue: server-generated flags, the evidence behind each one, an optional Stockfish check run in this browser, and the human decision. */
export function FairPlayPanel({ onChanged }: { onChanged: () => void }) {
  const [status, setStatus] = useState<'open' | 'cleared' | 'confirmed'>('open')
  const [flags, setFlags] = useState<Flag[]>([])
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [review, setReview] = useState<GameReview | null>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const [engineResult, setEngineResult] = useState<EngineSummary | null>(null)
  const [note, setNote] = useState('')
  const [linked, setLinked] = useState<{ id: string; username: string; created_at: string; shared_browsers: number; suspended: boolean }[] | null>(null)
  const cancelled = useRef(false)

  const load = useCallback(async () => {
    try { setFlags(await rpc<Flag[]>('mod_fp_list', { p_status: status, p_limit: 100 })); setError(null) } catch (e) { setError((e as Error).message) }
  }, [status])
  useEffect(() => { void load() }, [load])
  useEffect(() => () => { cancelled.current = true }, [])

  const open = async (f: Flag) => {
    if (openId === f.id) { setOpenId(null); return }
    setLinked(null); setOpenId(f.id); setReview(null); setEngineResult(f.engine); setNote(''); setProgress(null); setError(null)
    try { setReview(await rpc<GameReview>('mod_fp_game', { p_game: f.game_id, p_user: f.user_id })) } catch (e) { setError((e as Error).message) }
  }

  const analyse = async (f: Flag) => {
    if (!review) return
    setError(null)
    let engine: StockfishClient | null = null
    try {
      setProgress('Starting Stockfish…')
      engine = await StockfishClient.create()
      const fens = [START_FEN, ...review.moves.map((m) => m.fen_after)]
      const tops: { uci: string; cp: number }[][] = []
      for (let i = 0; i < fens.length; i++) {
        if (cancelled.current) return
        setProgress(`Analysing position ${i + 1} of ${fens.length} (depth ${DEPTH})…`)
        const over = i > 0 && new Chess(fens[i]).isGameOver()
        tops.push(over ? [] : await engine.topMoves(fens[i], DEPTH, 3))
      }
      const analysed: AnalysedMove[] = review.moves.map((m, i) => ({
        ply: m.ply, mover: m.ply % 2 === 1 ? 'w' : 'b', uci: m.uci, lines: tops[i],
        afterCp: tops[i + 1]?.[0]?.cp ?? null,
      }))
      const color = review.white_id === f.user_id ? 'w' : 'b'
      const summary = summariseEngine(analysed, color)
      setEngineResult(summary)
      if (summary.moves < 20) {
        setProgress(`Only ${summary.moves} moves could be analysed (20 are needed), so this game adds no engine points.`)
      } else {
        setProgress(null)
      }
      await rpc('mod_fp_record_engine', { p_game: f.game_id, p_user: f.user_id, p_engine: summary })
      void load()
    } catch (e) {
      setError(friendlyError((e as Error).message)); setProgress(null)
    } finally {
      engine?.terminate()
    }
  }

  const decide = async (f: Flag, decision: 'clear' | 'confirm') => {
    if (decision === 'confirm' && !window.confirm(`Suspend ${f.username} for one year and reverse the rating changes of this game?`)) return
    setError(null)
    try { await rpc('mod_fp_decide', { p_flag: f.id, p_decision: decision, p_note: note }); setOpenId(null); await load(); onChanged() } catch (e) { setError(friendlyError((e as Error).message)) }
  }

  const fmtTime = (ms: number | null) => (ms === null ? '–' : ms < 10_000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms / 1000)}s`)

  return (
    <div className="space-y-4">
      <p className="card text-sm text-ink-500 dark:text-ink-300">
        Flags are raised automatically from server-measured move times, focus telemetry and results, and daily for win-trading. A flag is a reason to look, not a verdict:
        nothing here suspends anyone until a moderator confirms it. Ask for the engine check (it runs Stockfish in this browser) before deciding on engine-use cases.
      </p>
      <div className="flex gap-2" role="group" aria-label="Flag status">
        {(['open', 'cleared', 'confirmed'] as const).map((t) => <button key={t} className={`${status === t ? 'btn-primary' : 'btn-secondary'} capitalize`} aria-pressed={status === t} onClick={() => { setStatus(t); setOpenId(null) }}>{t}</button>)}
      </div>
      {error && <p role="alert" className="card !border-red-500/40 text-sm font-medium text-red-500">{error}</p>}
      {flags.length === 0 && <p className="card text-sm text-ink-500 dark:text-ink-300">No {status} flags.</p>}
      {flags.map((f) => (
        <div key={f.id} className="card space-y-3 text-sm">
          <button className="flex w-full flex-wrap items-baseline justify-between gap-2 text-left" onClick={() => void open(f)} aria-expanded={openId === f.id}>
            <span><strong>{f.username}</strong> · score <strong>{f.score}</strong>/100 · {f.source === 'sweep' ? 'daily sweep' : 'game'} · {f.time_kind}{f.rating_before ? ` · ${Math.round(f.rating_before)} Elo` : ''}</span>
            <span className="text-xs text-ink-400">{new Date(f.created_at).toLocaleString()}</span>
          </button>
          <p className="text-xs text-ink-400">
            {f.flags_total} flag{f.flags_total === 1 ? '' : 's'} in total · {f.confirmed_before} confirmed · {f.reports_30d} player report{f.reports_30d === 1 ? '' : 's'} in 30 days · account created {new Date(f.account_created).toLocaleDateString()}{f.suspended ? ' · currently suspended' : ''}
            {f.linked_accounts > 0 && <> · <strong>{f.linked_accounts} other account{f.linked_accounts === 1 ? '' : 's'} used in the same browser</strong></>}
          </p>
          <ul className="list-disc space-y-1 pl-5">
            {f.reasons.map((r, i) => <li key={i}>{r.detail} <span className="text-xs text-ink-400">(+{r.points})</span></li>)}
          </ul>
          {openId === f.id && (
            <div className="space-y-3 border-t border-ink-200 pt-3 dark:border-ink-700">
              {!review ? <span className="spinner" aria-label="Loading" /> : (
                <>
                  <p>
                    <Link className="font-semibold underline" to={`/game/${f.game_id}`}>{review.white} vs {review.black}</Link>
                    {' '}· {review.result ?? 'unfinished'}{review.end_reason ? ` (${review.end_reason})` : ''}{review.voided ? ' · rating changes already reversed' : ''}
                  </p>
                  <div className="max-h-48 overflow-auto rounded-lg bg-ink-100 p-2 font-mono text-xs dark:bg-ink-800">
                    <table className="w-full"><thead><tr className="text-left text-ink-400"><th>Ply</th><th>Move</th><th>Think</th><th>Window away</th></tr></thead>
                      <tbody>{review.times.map((t) => {
                        const mv = review.moves.find((m) => m.ply === t.ply)
                        return <tr key={t.ply}><td>{t.ply}</td><td>{mv?.san}{t.reflex ? ' (reply)' : ''}</td><td>{fmtTime(t.think_ms)}</td><td>{t.blur ? `${t.blur}× / ${fmtTime(t.hidden_ms)}` : ''}</td></tr>
                      })}</tbody></table>
                  </div>
                  {engineResult && engineResult.moves > 0 && (
                    <p>Engine check: {engineResult.moves} moves analysed · top move {Math.round(engineResult.top1 * 100)}% · top three {Math.round(engineResult.top3 * 100)}% · average loss {engineResult.acpl.toFixed(1)} cp</p>
                  )}
                  {progress && <p className="text-xs text-ink-500" role="status">{progress}</p>}
                  {linked && (
                    <div className="rounded-lg bg-ink-100 p-2 text-xs dark:bg-ink-800">
                      <p className="mb-1 font-semibold">Accounts used in the same browser (families, schools and libraries share computers: context only)</p>
                      <ul className="list-disc pl-5">{linked.map((l) => <li key={l.id}>{l.username} · joined {new Date(l.created_at).toLocaleDateString()}{l.suspended ? ' · suspended' : ''}</li>)}</ul>
                    </div>
                  )}
                  <div className="flex flex-wrap items-end gap-2">
                    <button className="btn-secondary" disabled={!!progress && progress.startsWith('Analysing')} onClick={() => void analyse(f)}>Run engine check</button>
                    {f.linked_accounts > 0 && <button className="btn-secondary" onClick={() => void rpc<NonNullable<typeof linked>>('mod_linked_accounts', { p_user: f.user_id }).then(setLinked).catch((e) => setError((e as Error).message))}>Show shared-browser accounts</button>}
                    {f.status === 'open' && (
                      <>
                        <label className="min-w-[12rem] flex-1 text-xs font-semibold">Decision note (required to confirm)
                          <input className="input mt-1" maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} />
                        </label>
                        <button className="btn-secondary" onClick={() => void decide(f, 'clear')}>Clear flag</button>
                        <button className="btn-danger" disabled={note.trim().length < 3} onClick={() => void decide(f, 'confirm')}>Confirm and suspend</button>
                      </>
                    )}
                  </div>
                  {f.status !== 'open' && f.note && <p className="text-xs text-ink-400">Decision note: {f.note}</p>}
                </>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
