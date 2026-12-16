/**
 * A random identifier made once in this browser. After sign-in it is sent to the server, which stores only a hash, so that
 * moderators can see when several accounts are used from one browser (a signal for win-trading and ban evasion). It holds no
 * personal data, clearing site data makes a new one, and it is deleted with the account. See the privacy policy.
 */
const KEY = 'chessmatey.device.v1'

export function deviceToken(): string | null {
  try {
    let t = localStorage.getItem(KEY)
    if (!t || !/^[A-Za-z0-9_-]{16,128}$/.test(t)) {
      const bytes = new Uint8Array(24)
      crypto.getRandomValues(bytes)
      t = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
      localStorage.setItem(KEY, t)
    }
    return t
  } catch {
    return null // storage blocked: the signal is simply missing
  }
}
