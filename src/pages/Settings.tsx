import { profileErrorMessage } from '../lib/username'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Chess } from 'chess.js'
import { Board } from '../components/Board'
import { USERNAME_RE, useAuth } from '../lib/auth'
import { useT } from '../lib/i18n'
import { PIECE_PALETTES, PieceSvg } from '../components/PieceSvg'
import { BOARD_THEMES, LANGS, PIECE_STYLES, useSettings, type BoardThemeId, type Lang, type ThemeMode } from '../lib/settings'
import { playSound } from '../lib/sound'
import { backendConfigured, supabase } from '../lib/supabase'

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-2">
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {hint && <span className="block text-xs text-ink-400">{hint}</span>}
      </span>
      <input type="checkbox" className="h-5 w-5 accent-[#f2ad1c]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

function ProfileCard() {
  const { user } = useAuth()
  const [username, setUsername] = useState('')
  const [bio, setBio] = useState('')
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!supabase || !user) return
    supabase
      .from('profiles')
      .select('username,bio')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setUsername(data.username as string)
          setBio((data.bio as string) ?? '')
        }
        setLoaded(true)
      })
  }, [user])

  if (!user) return null

  const save = async () => {
    if (!supabase) return
    if (!USERNAME_RE.test(username)) {
      setStatus({ kind: 'err', text: 'Username must be 3-20 letters, numbers or underscores.' })
      return
    }
    setSaving(true)
    const { error } = await supabase.from('profiles').update({ username, bio: bio.slice(0, 300) }).eq('id', user.id)
    setSaving(false)
    if (error) {
      setStatus({ kind: 'err', text: profileErrorMessage(error) })
    } else {
      setStatus({ kind: 'ok', text: 'Profile saved.' })
    }
  }

  return (
    <section className="card space-y-4" aria-label="Profile">
      <h2 className="font-display text-lg font-bold">Profile</h2>
      {!loaded ? (
        <span className="spinner" />
      ) : (
        <>
          <div>
            <label className="label" htmlFor="cm-pf-username">
              Username
            </label>
            <input id="cm-pf-username" className="input" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={20} />
          </div>
          <div>
            <label className="label" htmlFor="cm-pf-bio">
              Bio ({bio.length}/300)
            </label>
            <textarea id="cm-pf-bio" className="input min-h-24" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={300} />
          </div>
          {status && (
            <p role="status" className={`text-sm font-medium ${status.kind === 'ok' ? 'text-mint-600' : 'text-red-500'}`}>
              {status.text}
            </p>
          )}
          <button className="btn-primary" onClick={save} disabled={saving}>
            Save profile
          </button>
        </>
      )}
    </section>
  )
}

interface ServerPrefs {
  language?: Lang
  allow_challenges?: 'everyone' | 'friends' | 'none'
  allow_messages?: 'friends' | 'none'
  show_online?: boolean
  show_stats?: boolean
  notify_friend_requests?: boolean
  notify_challenges?: boolean
  notify_messages?: boolean
  notify_achievements?: boolean
}

/** Privacy and notification choices live on the server because they affect what OTHER people can do. */
function ServerPrefsCards() {
  const { user } = useAuth()
  const t = useT()
  const [prefs, setPrefs] = useState<ServerPrefs | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase || !user) return
    void supabase.from('user_settings').select('settings').eq('user_id', user.id).maybeSingle()
      .then(({ data, error: err }) => {
        if (err) setError(err.message)
        else setPrefs(((data?.settings as ServerPrefs | undefined) ?? {}))
      })
  }, [user])

  if (!user || !supabase) return null
  if (!prefs) return error ? <p role="alert" className="card text-sm text-red-500">{error}</p> : null

  const save = async (patch: Partial<ServerPrefs>) => {
    const next = { ...prefs, ...patch }
    setPrefs(next) // optimistic; reverted if the server refuses it
    setError(null)
    const { error: err } = await supabase!.from('user_settings').update({ settings: next }).eq('user_id', user.id)
    if (err) { setPrefs(prefs); setError(`Could not save: ${err.message}`) }
  }
  const on = (v: boolean | undefined) => v !== false // unset means "on"
  const seg = <T extends string>(key: 'allow_challenges' | 'allow_messages', options: [T, string][], fallback: T) => (
    <div className="flex flex-wrap gap-2" role="group" aria-label={t(`settings.${key}`)}>
      {options.map(([v, label]) => {
        const current = (prefs[key] as T | undefined) ?? fallback
        return <button key={v} className={`${current === v ? 'btn-primary' : 'btn-secondary'} !px-3 !py-1.5`} aria-pressed={current === v} onClick={() => void save({ [key]: v } as Partial<ServerPrefs>)}>{label}</button>
      })}
    </div>
  )

  return (
    <>
      <section className="card space-y-4" aria-label={t('settings.privacy')}>
        <h2 className="font-display text-lg font-bold">{t('settings.privacy')}</h2>
        <div><span className="label">{t('settings.allow_challenges')}</span>
          {seg('allow_challenges', [['everyone', t('settings.everyone')], ['friends', t('settings.friends')], ['none', t('settings.nobody')]], 'everyone')}</div>
        <div><span className="label">{t('settings.allow_messages')}</span>
          {seg('allow_messages', [['friends', t('settings.friends')], ['none', t('settings.nobody')]], 'friends')}</div>
        <div className="divide-y divide-ink-100 dark:divide-ink-800">
          <Toggle label={t('settings.show_online')} hint="Off: your friends will not see the green dot." checked={on(prefs.show_online)} onChange={(v) => void save({ show_online: v })} />
          <Toggle label={t('settings.show_stats')} hint="Off: only you can open your statistics." checked={on(prefs.show_stats)} onChange={(v) => void save({ show_stats: v })} />
        </div>
      </section>
      <section className="card divide-y divide-ink-100 dark:divide-ink-800" aria-label={t('settings.notifications')}>
        <h2 className="pb-2 font-display text-lg font-bold">{t('settings.notifications')}</h2>
        {(['notify_friend_requests', 'notify_challenges', 'notify_messages', 'notify_achievements'] as const).map((k) => (
          <Toggle key={k} label={t(`settings.${k}`)} checked={on(prefs[k])} onChange={(v) => void save({ [k]: v })} />
        ))}
        <p className="pt-2 text-xs text-ink-400">Muted kinds are simply not delivered to your inbox.</p>
      </section>
      {error && <p role="alert" className="text-sm font-medium text-red-500">{error}</p>}
    </>
  )
}

function LanguageCard() {
  const { settings, update } = useSettings()
  const t = useT()
  const { user } = useAuth()
  const choose = (lang: Lang) => {
    update({ language: lang })
    // keep a copy on the account too (best effort; the browser copy is what the UI reads)
    if (supabase && user) {
      void supabase.from('user_settings').select('settings').eq('user_id', user.id).maybeSingle()
        .then(({ data }) => supabase!.from('user_settings').update({ settings: { ...((data?.settings as object) ?? {}), language: lang } }).eq('user_id', user.id))
    }
  }
  return (
    <section className="card space-y-2" aria-label={t('settings.language')}>
      <h2 className="font-display text-lg font-bold">{t('settings.language')}</h2>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('settings.language')}>
        {(Object.keys(LANGS) as Lang[]).map((l) => (
          <button key={l} lang={l} className={settings.language === l ? 'btn-primary' : 'btn-secondary'} aria-pressed={settings.language === l} onClick={() => choose(l)}>{LANGS[l]}</button>
        ))}
      </div>
      <p className="text-xs text-ink-400">{t('settings.language.hint')}</p>
    </section>
  )
}

function DangerZone() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!user || !supabase) return null

  const remove = async () => {
    if (!supabase) return
    setBusy(true)
    setError(null)
    const { error: err } = await supabase.rpc('delete_my_account')
    if (err) {
      setBusy(false)
      setError(err.message)
      return
    }
    await signOut()
    navigate('/')
  }

  return (
    <section className="card space-y-3 !border-red-500/40" aria-label="Delete account">
      <h2 className="font-display text-lg font-bold text-red-500">Delete account</h2>
      <p className="text-sm text-ink-500 dark:text-ink-300">
        Permanently deletes your account, Elo, friends, messages and progress. Games you played stay in your opponents' history without your name. This cannot be undone.
      </p>
      <label className="label" htmlFor="cm-del">
        Type DELETE to confirm
      </label>
      <input id="cm-del" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      {error && (
        <p role="alert" className="text-sm font-medium text-red-500">
          {error}
        </p>
      )}
      <button className="btn-danger" disabled={confirm !== 'DELETE' || busy} onClick={remove}>
        Delete my account
      </button>
    </section>
  )
}

export default function Settings() {
  const { settings, update } = useSettings()
  const { user } = useAuth()
  // A fixed demo position for the preview (Italian Game after 1.e4 e5 2.Nf3 Nc6 3.Bc4).
  const [previewFen] = useState(() => {
    const c = new Chess()
    ;['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'].forEach((m) => c.move(m))
    return c.fen()
  })

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className="font-display text-3xl font-bold">Settings</h1>
      <div className="grid gap-6 md:grid-cols-[1fr_280px]">
        <div className="space-y-6">
          <section className="card space-y-4" aria-label="Appearance">
            <h2 className="font-display text-lg font-bold">Appearance</h2>
            <div>
              <span className="label">Theme</span>
              <div className="flex gap-2" role="group" aria-label="Theme">
                {(['light', 'dark', 'system'] as ThemeMode[]).map((t) => (
                  <button key={t} className={settings.theme === t ? 'btn-primary capitalize' : 'btn-secondary capitalize'} onClick={() => update({ theme: t })}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="label">Board colours</span>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Board colours">
                {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => (
                  <button
                    key={id}
                    onClick={() => update({ boardTheme: id })}
                    aria-pressed={settings.boardTheme === id}
                    className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-sm font-semibold transition ${
                      settings.boardTheme === id ? 'border-gold-500' : 'border-transparent bg-ink-100 dark:bg-ink-800'
                    }`}
                  >
                    <span className="h-5 w-5 rounded" style={{ background: `linear-gradient(135deg, ${BOARD_THEMES[id].light} 50%, ${BOARD_THEMES[id].dark} 50%)` }} />
                    {BOARD_THEMES[id].label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="label">Piece style</span>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Piece style">
                {PIECE_STYLES.map((id) => (
                  <button
                    key={id}
                    onClick={() => update({ pieceStyle: id })}
                    aria-pressed={settings.pieceStyle === id}
                    className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-sm font-semibold transition ${settings.pieceStyle === id ? 'border-gold-500' : 'border-transparent bg-ink-100 dark:bg-ink-800'}`}
                  >
                    {id === 'outline' ? (
                      <span className="flex h-7 w-7 items-center justify-center text-xl leading-none" aria-hidden>♘</span>
                    ) : (
                      <span className="flex h-7 w-12 items-center" aria-hidden>
                        <PieceSvg type="n" color="w" palette={id} shadow={false} className="h-7 w-7" />
                        <PieceSvg type="n" color="b" palette={id} shadow={false} className="-ml-1 h-7 w-7" />
                      </span>
                    )}
                    {id === 'outline' ? 'Outline' : PIECE_PALETTES[id].label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="card divide-y divide-ink-100 dark:divide-ink-800" aria-label="Gameplay and sound">
            <h2 className="pb-2 font-display text-lg font-bold">Gameplay and sound</h2>
            <Toggle
              label="Sound effects"
              checked={settings.sound}
              onChange={(v) => {
                update({ sound: v })
                if (v) window.setTimeout(() => playSound('move'), 50)
              }}
            />
            <Toggle label="Piece animations" hint="Smooth sliding when pieces move" checked={settings.animations} onChange={(v) => update({ animations: v })} />
            <Toggle label="Show legal moves" hint="Dots on squares the selected piece can reach" checked={settings.showLegalMoves} onChange={(v) => update({ showLegalMoves: v })} />
          </section>

          <LanguageCard />
          {user && backendConfigured && <ServerPrefsCards />}
          {user && backendConfigured && <ProfileCard />}
          {user && backendConfigured && <DangerZone />}
        </div>

        <aside className="md:sticky md:top-24 md:self-start">
          <div className="card !p-3">
            <p className="label !mb-2 px-1">Preview</p>
            <Board fen={previewFen} orientation="w" movableColor={null} lastMove={{ from: 'f1', to: 'c4' }} onMove={() => {}} />
          </div>
          <p className="mt-3 text-xs text-ink-400">Display settings are saved in this browser.</p>
        </aside>
      </div>
    </div>
  )
}
