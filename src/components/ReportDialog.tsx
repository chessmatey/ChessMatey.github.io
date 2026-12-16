import { useEffect, useRef, useState } from 'react'
import { friendlyError, rpc } from '../lib/online'

export const REPORT_CATEGORIES = [
  { id: 'cheating', label: 'Cheating (engine or outside help)' },
  { id: 'abuse', label: 'Abusive or hateful behaviour' },
  { id: 'username', label: 'Offensive name or profile' },
  { id: 'stalling', label: 'Stalling or abandoning games' },
  { id: 'other', label: 'Something else' },
] as const

const MESSAGES: Record<string, string> = {
  already_reported: 'You already reported this player for this game. A moderator will look at it.',
  not_in_game: 'You can only report players from games you played with them.',
  cannot_report_self: 'You cannot report yourself.',
}

/** Report a player (optionally from a specific game). Goes through the report_user function, which checks you really played them. */
export function ReportDialog({ userId, username, gameId, onClose, onDone }: { userId: string; username: string; gameId?: string; onClose: () => void; onDone: (message: string) => void }) {
  const [category, setCategory] = useState<string>(gameId ? 'cheating' : 'abuse')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const first = useRef<HTMLSelectElement>(null)

  useEffect(() => {
    first.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const submit = async () => {
    setBusy(true); setError(null)
    try {
      await rpc('report_user', { p_user: userId, p_game: gameId ?? null, p_category: category, p_reason: reason.trim() })
      onDone('Report sent. A moderator will review it and you will get a notification when they have.')
      onClose()
    } catch (e) {
      const m = (e as Error).message
      setError(Object.entries(MESSAGES).find(([k]) => m.includes(k))?.[1] ?? friendlyError(m))
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-ink-950/70 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-label={`Report ${username}`}>
      <div className="fade-up card w-full max-w-md space-y-3">
        <h2 className="font-display text-xl font-bold">Report {username}</h2>
        <p className="text-xs text-ink-500 dark:text-ink-300">
          {gameId ? 'The game is attached to your report so a moderator can replay it.' : 'Reports are reviewed by a moderator.'} Reporting is for real problems: false reports can lead to action against your own account.
        </p>
        <label className="block text-sm font-semibold">What happened?
          <select ref={first} className="input mt-1" value={category} onChange={(e) => setCategory(e.target.value)}>
            {REPORT_CATEGORIES.filter((c) => gameId || c.id !== 'stalling').map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold">Details (3 to 1000 characters)
          <textarea className="input mt-1 min-h-[6rem]" maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm font-medium text-red-500">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={() => void submit()} disabled={busy || reason.trim().length < 3}>{busy ? 'Sending…' : 'Send report'}</button>
        </div>
      </div>
    </div>
  )
}
