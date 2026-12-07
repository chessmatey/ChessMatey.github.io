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
