import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Gate } from '../components/Gate'
import { friendlyError, rpc } from '../lib/online'
import { FairPlayPanel } from './FairPlayPanel'

interface Report {
  id: string; reason: string; game_id: string | null; created_at: string; resolved: boolean; resolution: string | null
  reporter: string; reported: string; reported_id: string; reports_against: number; suspended: boolean
}
interface Action { id: number; action: string; detail: string | null; created_at: string; admin: string | null; target_name: string | null }

function ModerationInner() {
  const [allowed, setAllowed] = useState<boolean | null>(null)
  const [section, setSection] = useState<'reports' | 'fairplay'>('reports')
  const [tab, setTab] = useState<'open' | 'resolved'>('open')
  const [reports, setReports] = useState<Report[]>([])
  const [actions, setActions] = useState<Action[]>([])
  const [note, setNote] = useState<Record<string, string>>({})
  const [hours, setHours] = useState<Record<string, number>>({})
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [r, a] = await Promise.all([rpc<Report[]>('mod_list_reports', { p_resolved: tab === 'resolved', p_limit: 100 }), rpc<Action[]>('mod_recent_actions', { p_limit: 30 })])
      setReports(r); setActions(a); setAllowed(true)
    } catch (e) {
      const m = (e as Error).message
      if (m.includes('do not have access')) setAllowed(false)
      else { setError(m); setAllowed(true) }
    }
  }, [tab])
  useEffect(() => { void load() }, [load])

  const run = async (fn: () => Promise<unknown>) => {
    setError(null)
    try { await fn() } catch (e) { setError(friendlyError((e as Error).message)) }
    void load()
  }

  if (allowed === null) return <div className="flex justify-center py-16"><span className="spinner !h-8 !w-8" aria-label="Loading" /></div>
  if (!allowed) return <div className="card mx-auto max-w-md text-center"><h1 className="font-display text-xl font-bold">Moderators only</h1><p className="mt-2 text-sm text-ink-500">Your account is not an administrator.</p><Link to="/" className="btn-primary mt-4">Home</Link></div>

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <h1 className="font-display text-3xl font-bold">Moderation</h1>
      <div className="flex gap-2" role="tablist" aria-label="Moderation sections">
        <button role="tab" aria-selected={section === 'reports'} className={section === 'reports' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSection('reports')}>Reports</button>
        <button role="tab" aria-selected={section === 'fairplay'} className={section === 'fairplay' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSection('fairplay')}>Fair play</button>
      </div>
      {section === 'fairplay' && <FairPlayPanel onChanged={() => void load()} />}
      {section === 'reports' && <>
      <div className="flex gap-2" role="group" aria-label="Report status">
        {(['open', 'resolved'] as const).map((t) => <button key={t} className={`${tab === t ? 'btn-primary' : 'btn-secondary'} capitalize`} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {error && <p role="alert" className="card !border-red-500/40 text-sm font-medium text-red-500">{error}</p>}
      {reports.length === 0 && <p className="card text-sm text-ink-500 dark:text-ink-300">No {tab} reports.</p>}
      {reports.map((r) => (
        <div key={r.id} className="card space-y-3 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p><strong>{r.reporter}</strong> reported <Link className="font-semibold underline" to={`/u/${r.reported}`}>{r.reported}</Link></p>
            <p className="text-xs text-ink-400">{new Date(r.created_at).toLocaleString()} · {r.reports_against} report{r.reports_against === 1 ? '' : 's'} against this user{r.suspended ? ' · currently suspended' : ''}</p>
          </div>
          {/* the reason is user-written text: React escapes it, and it is never rendered as HTML */}
          <p className="whitespace-pre-wrap rounded-lg bg-ink-100 px-3 py-2 dark:bg-ink-800">{r.reason}</p>
          {r.game_id && <Link to={`/game/${r.game_id}`} className="text-gold-600 underline dark:text-gold-400">View the game</Link>}
          {r.resolved ? <p className="text-xs text-ink-400">Resolved{r.resolution ? `: ${r.resolution}` : ''}</p> : (
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex-1 text-xs font-semibold">Note (also used as the suspension reason)
                <input className="input mt-1" maxLength={400} value={note[r.id] ?? ''} onChange={(e) => setNote((n) => ({ ...n, [r.id]: e.target.value }))} />
              </label>
              <label className="text-xs font-semibold">Hours
                <input type="number" min={1} max={8760} className="input mt-1 !w-24" value={hours[r.id] ?? 24} onChange={(e) => setHours((h) => ({ ...h, [r.id]: Number(e.target.value) }))} />
              </label>
              <button className="btn-secondary" onClick={() => run(() => rpc('mod_resolve_report', { p_report: r.id, p_note: note[r.id] ?? '' }))}>Dismiss / resolve</button>
              <button className="btn-danger" disabled={(note[r.id] ?? '').trim().length < 3}
                onClick={() => { if (window.confirm(`Suspend ${r.reported} for ${hours[r.id] ?? 24} hours?`)) void run(async () => { await rpc('mod_suspend', { p_user: r.reported_id, p_hours: hours[r.id] ?? 24, p_reason: note[r.id] }); await rpc('mod_resolve_report', { p_report: r.id, p_note: `Suspended ${hours[r.id] ?? 24}h: ${note[r.id]}` }) }) }}>
                Suspend and resolve
              </button>
              {r.suspended && <button className="btn-secondary" onClick={() => run(() => rpc('mod_unsuspend', { p_user: r.reported_id }))}>Lift suspension</button>}
            </div>
          )}
        </div>
      ))}
      </>}
      <div className="card text-sm">
        <h2 className="mb-2 font-display text-lg font-bold">Recent actions</h2>
        {actions.length === 0 ? <p className="text-ink-400">Nothing yet.</p> : (
          <ul className="space-y-1">{actions.map((a) => <li key={a.id}><span className="text-ink-400">{new Date(a.created_at).toLocaleString()}</span> {a.admin ?? 'admin'} · {a.action}{a.target_name ? ` · ${a.target_name}` : ''}{a.detail ? ` · ${a.detail}` : ''}</li>)}</ul>
        )}
      </div>
    </div>
  )
}

export default function Moderation() {
  return <Gate title="Moderation"><ModerationInner /></Gate>
}
