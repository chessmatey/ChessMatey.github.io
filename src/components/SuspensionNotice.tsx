import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { friendlyError, rpc } from '../lib/online'

interface Suspension { until: string; reason: string; appeal: { status: 'open' | 'lifted' | 'upheld'; note: string | null; created_at: string } | null }

const MESSAGES: Record<string, string> = {
  appeal_too_short: 'Please write at least 10 characters.',
  appeal_already_open: 'You already have an appeal waiting for a moderator.',
  appeal_already_decided: 'Your appeal for this suspension was already reviewed.',
  not_suspended: 'Your account is not suspended.',
}

/** Shown at the top of every page while the signed-in account is suspended, with the reason and an appeal form. */
export function SuspensionNotice() {
  const { user } = useAuth()
  const [s, setS] = useState<Suspension | null>(null)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!user) { setS(null); return }
    try { setS(await rpc<Suspension | null>('my_suspension')) } catch { setS(null) }
  }, [user])
  useEffect(() => { void load() }, [load])

  if (!user || !s) return null

  const send = async () => {
    setBusy(true); setError(null)
    try {
      await rpc('submit_appeal', { p_message: text.trim() })
      setOpen(false); setText('')
      await load()
    } catch (e) {
      const m = (e as Error).message
      setError(Object.entries(MESSAGES).find(([k]) => m.includes(k))?.[1] ?? friendlyError(m))
    } finally { setBusy(false) }
  }

  const appeal = s.appeal
  return (
    <div className="border-b border-red-500/30 bg-red-500/10 px-4 py-3 text-sm" role="alert" data-suspension>
      <div className="mx-auto flex max-w-6xl flex-wrap items-start justify-between gap-3">
        <p className="min-w-0 flex-1">
          <strong>Your account is suspended until {new Date(s.until).toLocaleString()}.</strong> {s.reason}
          {' '}You can still finish games in progress, practise, and play the computer.
          {appeal?.status === 'open' && <span className="block text-xs text-ink-500 dark:text-ink-300">Your appeal is waiting for a moderator.</span>}
          {appeal?.status === 'upheld' && <span className="block text-xs text-ink-500 dark:text-ink-300">Your appeal was reviewed and the suspension stays.{appeal.note ? ` Moderator note: ${appeal.note}` : ''}</span>}
        </p>
        {!appeal && <button className="btn-secondary btn-sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>Appeal</button>}
      </div>
      {open && (
        <div className="mx-auto mt-3 max-w-6xl space-y-2">
          <label className="block text-xs font-semibold">Tell a moderator why this is a mistake (10 to 2000 characters)
            <textarea className="input mt-1 min-h-[5rem]" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          {error && <p className="text-sm font-medium text-red-500">{error}</p>}
          <button className="btn-primary btn-sm" onClick={() => void send()} disabled={busy || text.trim().length < 10}>{busy ? 'Sending…' : 'Send appeal'}</button>
        </div>
      )}
    </div>
  )
}
