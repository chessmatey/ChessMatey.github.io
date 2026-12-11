import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { LogoMark } from '../components/Logo'
import { USERNAME_RE, useAuth } from '../lib/auth'
import { DEFAULT_SKILL, SKILL_OPTIONS, type SkillLevel } from '../lib/skill'
import { backendConfigured, fetchAuthProviders, type AuthProviders } from '../lib/supabase'

export default function Login() {
  const { user, signIn, signUp, signInWithProvider } = useAuth()
  const [params] = useSearchParams()
  const [mode, setMode] = useState<'signin' | 'signup'>(params.get('mode') === 'signup' ? 'signup' : 'signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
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
    <div className="mx-auto max-w-md pt-6">
      <div className="card fade-up space-y-5">
        <div className="flex flex-col items-center gap-2 text-center">
          <LogoMark size={48} />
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
                  Google
                </button>
              )}
              {providers.github && (
                <button type="button" className="btn-secondary" onClick={() => oauth('github')}>
                  GitHub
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
                aria-invalid={username !== '' && !USERNAME_RE.test(username)}
                placeholder="3-20 letters, numbers, _"
              />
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
