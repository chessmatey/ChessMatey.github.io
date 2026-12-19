import { useState } from 'react'
import { EMOTES, emoteLabel, readEmotesMuted, sendEmote, writeEmotesMuted, type EmoteId, type EmoteRow } from '../lib/emotes'
import { friendlyError } from '../lib/online'

/** Preset phrases for players; spectators and players both see what was said. Everything can be muted. */
export function EmotePanel({ gameId, canSend, emotes, names, me }: { gameId: string; canSend: boolean; emotes: EmoteRow[]; names: Record<string, string>; me: string | null }) {
  const [muted, setMuted] = useState(readEmotesMuted)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const recent = emotes.slice(0, 3)
  const send = async (id: EmoteId) => {
    setBusy(true)
    setError(null)
    try {
      await sendEmote(gameId, id)
    } catch (e) {
      setError(friendlyError((e as Error).message))
    } finally {
      window.setTimeout(() => setBusy(false), 800)
    }
  }
  return (
    <div className="card !p-3" data-emote-panel>
      <div className="mb-1.5 flex items-center justify-between">
        <h2 className="text-sm font-bold">Say something</h2>
        <label className="flex items-center gap-1.5 text-xs text-ink-400">
          <input type="checkbox" checked={muted} onChange={(e) => { setMuted(e.target.checked); writeEmotesMuted(e.target.checked) }} /> Mute
        </label>
      </div>
      {muted ? (
        <p className="text-xs text-ink-400">Emotes are muted for you.</p>
      ) : (
        <>
          {canSend && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Emotes">
              {EMOTES.map((e) => (
                <button key={e.id} className="btn-secondary btn-sm" disabled={busy} onClick={() => void send(e.id)} data-emote={e.id}>{e.label}</button>
              ))}
            </div>
          )}
          <ul className="mt-2 space-y-1 text-sm" aria-live="polite" data-emote-log>
            {recent.length === 0 && <li className="text-xs text-ink-400">{canSend ? 'Nothing said yet. Pick a phrase to send.' : 'Nothing said yet.'}</li>}
            {recent.map((r) => (
              <li key={r.id}><strong>{r.sender_id === me ? 'You' : names[r.sender_id] ?? 'Player'}:</strong> {emoteLabel(r.emote)}</li>
            ))}
          </ul>
          {error && <p className="mt-1 text-xs text-red-500" role="alert">{error}</p>}
        </>
      )}
    </div>
  )
}
