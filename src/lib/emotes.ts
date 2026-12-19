import { rpc } from './online'

/** The only things a player can say in a game: a short list of friendly phrases, so there is nothing to moderate. */
export const EMOTES = [
  { id: 'hello', label: 'Hello!' },
  { id: 'good_luck', label: 'Good luck' },
  { id: 'good_move', label: 'Good move' },
  { id: 'nice_try', label: 'Nice try' },
  { id: 'oops', label: 'Oops' },
  { id: 'thanks', label: 'Thanks' },
  { id: 'well_played', label: 'Well played' },
  { id: 'good_game', label: 'Good game' },
] as const
export type EmoteId = (typeof EMOTES)[number]['id']

export const emoteLabel = (id: string): string => EMOTES.find((e) => e.id === id)?.label ?? ''

export interface EmoteRow {
  id: number
  sender_id: string
  emote: string
}

export const sendEmote = (game: string, emote: EmoteId) => rpc<void>('send_emote', { p_game: game, p_emote: emote })

const MUTE_KEY = 'chessmatey.emotes.muted'
export function readEmotesMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}
export function writeEmotesMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0')
  } catch { /* the choice then lasts until the page is closed */ }
}
