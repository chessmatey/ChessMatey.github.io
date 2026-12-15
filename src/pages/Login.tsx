import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { Board } from '../components/Board'
import { Icon } from '../components/Icon'
import { LogoMark } from '../components/Logo'
import { USERNAME_RE, useAuth } from '../lib/auth'
import { DEFAULT_SKILL, SKILL_OPTIONS, type SkillLevel } from '../lib/skill'
import { backendConfigured, fetchAuthProviders, type AuthProviders } from '../lib/supabase'
import { checkUsername, usernameMessage, type UsernameStatus } from '../lib/username'

export default function Login() {
  const { user, signIn, signUp, signInWithProvider } = useAuth()
  const [params] = useSearchParams()
  const [mode, setMode] = useState<'signin' | 'signup'>(params.get('mode') === 'signup' ? 'signup' : 'signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [nameStatus, setNameStatus] = useState<UsernameStatus | null>(null)
  // Ask the server (the same rules that apply at sign-up) once the person stops typing.
  useEffect(() => {
    setNameStatus(null)
    if (!USERNAME_RE.test(username)) return
    let stale = false
    const t = window.setTimeout(() => { void checkUsername(username).then((s) => { if (!stale) setNameStatus(s) }) }, 350)
    return () => { stale = true; window.clearTimeout(t) }
  }, [username])
  const [skill, setSkill] = useState<SkillLevel>(DEFAULT_SKILL)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [providers, setProviders] = useState<AuthProviders>({ google: false, github: false })
  useEffect(() => { void fetchAuthProviders().then(setProviders) }, [])

  if (user) return <Navigate to="/" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setNotice(null)
    setBusy(true)
    const err = mode === 'signin' ? await signIn(email.trim(), password) : await signUp(email.trim(), password, username.trim(), skill)
    setBusy(false)
    if (err) setError(err)
    else if (mode === 'signup') setNotice('Check your email for a confirmation link, then sign in.')
  }

  const oauth = async (provider: 'google' | 'github') => {
    setError(null)
    const err = await signInWithProvider(provider)
    if (err) setError(err)
  }

  return (
    <div className="mx-auto grid max-w-5xl items-stretch gap-6 pt-2 lg:grid-cols-[1fr_1.15fr]">
      <aside className="hero-panel relative hidden overflow-hidden rounded-3xl bg-ink-950 p-10 text-white shadow-lift ring-1 ring-white/10 lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="hero-grid absolute inset-0" />
        <div aria-hidden className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-gold-500/25 blur-3xl" />
        <div className="relative">
          <LogoMark size={44} />
          <h2 className="mt-6 font-display text-4xl font-bold leading-tight tracking-tight">
            Your chess,
            <br />
            <span className="bg-gradient-to-r from-gold-300 to-gold-500 bg-clip-text text-transparent">all in one place.</span>
          </h2>
          <p className="mt-3 max-w-sm text-ink-200">A free account saves your games and progress and lets you play rated games against real opponents.</p>
        </div>
        <div className="relative mx-auto my-8 w-full max-w-[260px] -rotate-2 opacity-95" aria-hidden>
          <Board
            fen="r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7"
            orientation="w"
            movableColor={null}
            onMove={() => undefined}
          />
        </div>
        <ul className="relative space-y-3 text-sm text-ink-100">
          {['Rated online games with fair Elo', 'Your starting level, your starting Elo', 'Puzzles, lessons and streaks that save', 'Friends, messages and leaderboards'].map((x) => (
            <li key={x} className="flex items-center gap-3">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-mint-500/20 text-mint-400">
                <Icon name="check" size={14} />
              </span>
              {x}
            </li>
          ))}
        </ul>
      </aside>
      <div className="card fade-up space-y-5 self-start sm:p-8">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="lg:hidden"><LogoMark size={48} /></span>
          <h1 className="font-display text-2xl font-bold">{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h1>
        </div>

        {!backendConfigured && (
          <p role="alert" className="rounded-xl bg-gold-300/30 p-3 text-sm dark:bg-gold-500/15">
            Accounts need a Supabase project. Add the two <code>VITE_SUPABASE_*</code> variables from <code>.env.example</code> and restart.
          </p>
        )}

        {(providers.google || providers.github) && (
          <>
            <div className={`grid gap-2 ${providers.google && providers.github ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {providers.google && (
                <button type="button" className="btn-secondary" onClick={() => oauth('google')}>
                  Continue with Google
                </button>
              )}
              {providers.github && (
                <button type="button" className="btn-secondary" onClick={() => oauth('github')}>
                  Continue with GitHub
                </button>
              )}
            </div>
            <div className="flex items-center gap-3 text-xs text-ink-400">
              <span className="h-px flex-1 bg-ink-200 dark:bg-ink-700" />
              or with email
              <span className="h-px flex-1 bg-ink-200 dark:bg-ink-700" />
            </div>
          </>
        )}

        <form onSubmit={submit} className="space-y-4" noValidate>
          {mode === 'signup' && (
            <div>
              <label className="label" htmlFor="cm-username">
                Username
              </label>
              <input
                id="cm-username"
                className="input"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                aria-invalid={username !== '' && (!USERNAME_RE.test(username) || (nameStatus !== null && nameStatus !== 'ok'))}
                aria-describedby="cm-username-msg"
                placeholder="3-20 letters, numbers, _"
              />
              <p id="cm-username-msg" className="mt-1 min-h-4 text-xs" aria-live="polite">
                {username !== '' && !USERNAME_RE.test(username)
                  ? <span className="text-red-500">{usernameMessage('invalid')}</span>
                  : nameStatus === 'ok'
                    ? <span className="text-grass-600 dark:text-grass-400">Username is available.</span>
                    : nameStatus
                      ? <span className="text-red-500">{usernameMessage(nameStatus)}</span>
                      : null}
              </p>
            </div>
          )}
          <div>
            <label className="label" htmlFor="cm-email">
              Email
            </label>
            <input id="cm-email" type="email" className="input" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="cm-password">
              Password
            </label>
            <input
              id="cm-password"
              type="password"
              className="input"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
            />
          </div>
          {mode === 'signup' && (
            <fieldset>
              <legend className="label">What is your chess level?</legend>
              <p className="mb-2 text-xs text-ink-500 dark:text-ink-300">
                This sets your starting Elo. It adjusts quickly after your first games, so pick the closest fit.
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {SKILL_OPTIONS.map((o) => (
                  <label
                    key={o.id}
                    className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-left transition focus-within:ring-2 focus-within:ring-gold-400 ${
                      skill === o.id
                        ? 'border-gold-500 bg-gold-300/20 dark:bg-gold-500/10'
                        : 'border-ink-200 hover:border-gold-400 dark:border-ink-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="cm-skill"
                      value={o.id}
                      checked={skill === o.id}
                      onChange={() => setSkill(o.id)}
                      className="sr-only"
                    />
                    <span aria-hidden className="text-xl leading-none">{o.icon}</span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{o.label}</span>
                      <span className="block text-xs text-gold-600 dark:text-gold-400">{o.rating} Elo</span>
                      <span className="block text-xs text-ink-500 dark:text-ink-300">{o.blurb}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {error && (
            <p role="alert" className="text-sm font-medium text-red-500">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="text-sm font-medium text-mint-600">
              {notice}
            </p>
          )}
          <button className="btn-primary w-full" disabled={busy || !backendConfigured}>
            {busy ? <span className="spinner" /> : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <p className="text-center text-sm text-ink-500 dark:text-ink-300">
          {mode === 'signin' ? 'New here?' : 'Already have an account?'}{' '}
          <button
            className="font-semibold text-gold-600 dark:text-gold-400"
            onClick={() => {
              setMode(mode === 'signin' ? 'signup' : 'signin')
              setError(null)
              setNotice(null)
            }}
          >
            {mode === 'signin' ? 'Create an account' : 'Sign in'}
          </button>
        </p>
      </div>
    </div>
  )
}
