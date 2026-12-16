import { checkUsername, usernameMessage } from './username'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { DEFAULT_SKILL, isSkillLevel, type SkillLevel } from './skill'
import { deviceToken } from './device'

export const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/

interface AuthCtx {
  user: User | null
  session: Session | null
  loading: boolean
  signUp: (email: string, password: string, username: string, skillLevel?: SkillLevel) => Promise<string | null>
  signIn: (email: string, password: string) => Promise<string | null>
  signInWithProvider: (provider: 'google' | 'github') => Promise<string | null>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthCtx | null>(null)

/** True when the sign-in page is offering a social login, so the hint above is accurate. */
function isProviderHint(): boolean {
  return typeof document !== 'undefined' && /Continue with (Google|GitHub)/.test(document.body.innerText)
}

const NOT_CONFIGURED = 'Accounts are not available: the Supabase environment variables are not set.'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))

  useEffect(() => {
    if (!supabase) return
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  // once per sign-in, tell the server which browser this is (a hash is stored; see device.ts and the privacy policy)
  const uid = session?.user?.id
  useEffect(() => {
    if (!supabase || !uid) return
    const token = deviceToken()
    if (token) void supabase.rpc('touch_device', { p_token: token }).then(() => undefined, () => undefined)
  }, [uid])

  const value = useMemo<AuthCtx>(
    () => ({
      user: session?.user ?? null,
      session,
      loading,
      async signUp(email, password, username, skillLevel = DEFAULT_SKILL) {
        if (!supabase) return NOT_CONFIGURED
        if (!USERNAME_RE.test(username)) return 'Username must be 3-20 letters, numbers or underscores.'
        if (password.length < 8) return 'Password must be at least 8 characters.'
        const nameCheck = await checkUsername(username)
        if (nameCheck && nameCheck !== 'ok') return usernameMessage(nameCheck)
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { username, skill_level: isSkillLevel(skillLevel) ? skillLevel : DEFAULT_SKILL }, emailRedirectTo: window.location.origin },
        })
        if (!error) return null
        if (/sending (confirmation )?email|rate limit|not authorized/i.test(error.message)) {
          return "We couldn't send the confirmation email right now. Please try again in a little while" + (isProviderHint() ? ', or continue with Google.' : '.')
        }
        return error.message
      },
      async signIn(email, password) {
        if (!supabase) return NOT_CONFIGURED
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        return error ? error.message : null
      },
      async signInWithProvider(provider) {
        if (!supabase) return NOT_CONFIGURED
        const { error } = await supabase.auth.signInWithOAuth({
          provider,
          options: { redirectTo: window.location.origin },
        })
        return error ? error.message : null
      },
      async signOut() {
        await supabase?.auth.signOut()
      },
    }),
    [session, loading],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthCtx {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
