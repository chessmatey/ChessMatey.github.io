import { supabase } from './supabase'

export type UsernameStatus = 'ok' | 'invalid' | 'taken' | 'offensive' | 'reserved'

/** What to tell the person for each status ('ok' needs no message). */
export function usernameMessage(status: UsernameStatus): string | null {
  switch (status) {
    case 'ok': return null
    case 'invalid': return 'Use 3-20 letters, numbers or underscores.'
    case 'taken': return 'That username is taken.'
    case 'offensive': return "That username isn't allowed. Please choose a different one."
    case 'reserved': return "That username is reserved. Please choose a different one."
  }
}

const KNOWN: UsernameStatus[] = ['ok', 'invalid', 'taken', 'offensive', 'reserved']

/** Asks the server whether a username can be used (the same check that runs when the account is created). Returns null if it could not be checked. */
export async function checkUsername(name: string): Promise<UsernameStatus | null> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('username_status', { p_name: name })
  if (error || typeof data !== 'string') return null
  return (KNOWN as string[]).includes(data) ? (data as UsernameStatus) : null
}

/** Friendly text for database errors raised by the profile guards. */
export function profileErrorMessage(error: { code?: string; message: string }): string {
  if (/username_not_allowed/.test(error.message)) return "That username isn't allowed. Please choose a different one."
  if (/bio_not_allowed/.test(error.message)) return "Your bio contains language that isn't allowed."
  if (error.code === '23505') return 'That username is taken.'
  return error.message
}
