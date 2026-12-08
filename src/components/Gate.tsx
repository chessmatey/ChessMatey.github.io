import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { backendConfigured } from '../lib/supabase'

/** Shows children only when Supabase is configured and (optionally) the visitor is signed in. */
export function Gate({ title, children, needsUser = true }: { title: string; children: ReactNode; needsUser?: boolean }) {
  const { user, loading } = useAuth()
  if (!backendConfigured) {
    return (
      <div className="card mx-auto max-w-md text-center">
        <h1 className="font-display text-2xl font-bold">{title}</h1>
        <p className="mt-2 text-sm text-ink-500 dark:text-ink-300">This feature needs a Supabase connection. See the README.</p>
      </div>
    )
  }
  if (needsUser && loading) return <div className="flex justify-center py-24"><span className="spinner !h-8 !w-8" aria-label="Loading" /></div>
  if (needsUser && !user) {
    return (
      <div className="card mx-auto max-w-md text-center">
        <h1 className="font-display text-2xl font-bold">{title}</h1>
        <p className="mt-2 text-sm text-ink-500 dark:text-ink-300">Sign in to use this. It is saved to your account.</p>
        <Link to="/login" className="btn-primary mt-4">Sign in</Link>
      </div>
    )
  }
  return <>{children}</>
}
