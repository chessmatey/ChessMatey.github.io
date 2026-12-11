import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** True when the environment variables are present. Local play works without them. */
export const backendConfigured = Boolean(url && anonKey)

/** `null` when Supabase is not configured; callers must handle that and show an empty state. */
export const supabase: SupabaseClient | null = backendConfigured
  ? createClient(url as string, anonKey as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null

export interface AuthProviders {
  google: boolean
  github: boolean
}

/**
 * Asks the project which social sign-in providers are switched on, so the sign-in page only offers buttons
 * that can actually work. (A provider that is off in the Supabase dashboard answers with an error page.)
 * Resolves to "none" on any failure.
 */
export async function fetchAuthProviders(): Promise<AuthProviders> {
  const none = { google: false, github: false }
  if (!backendConfigured) return none
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey as string } })
    if (!res.ok) return none
    const body = (await res.json()) as { external?: Record<string, boolean> }
    return { google: body.external?.google === true, github: body.external?.github === true }
  } catch {
    return none
  }
}
