/**
 * Counts how often the browser window loses focus (and for how long) between moves of an online game. The numbers are
 * sent with the move as advisory fair-play telemetry: a person switching to another window is normal, so this never
 * affects a game by itself. It only gives moderators context when other signals already point at a game.
 */
export class FocusMeter {
  private blur = 0
  private hiddenMs = 0
  private awaySince: number | null = null
  private listening = false

  private away = () => {
    if (this.awaySince === null) { this.awaySince = Date.now(); this.blur++ }
  }
  private back = () => {
    if (this.awaySince !== null) { this.hiddenMs += Date.now() - this.awaySince; this.awaySince = null }
  }
  private onVisibility = () => { if (document.visibilityState === 'hidden') this.away(); else this.back() }

  start() {
    if (this.listening || typeof window === 'undefined') return
    this.listening = true
    window.addEventListener('blur', this.away)
    window.addEventListener('focus', this.back)
    document.addEventListener('visibilitychange', this.onVisibility)
  }

  stop() {
    if (!this.listening) return
    this.listening = false
    window.removeEventListener('blur', this.away)
    window.removeEventListener('focus', this.back)
    document.removeEventListener('visibilitychange', this.onVisibility)
  }

  /** The totals since the last call (including a window that is still away right now), then starts again from zero. */
  take(): { blur: number; hiddenMs: number } {
    const now = Date.now()
    const out = {
      blur: this.blur,
      hiddenMs: this.hiddenMs + (this.awaySince !== null ? now - this.awaySince : 0),
    }
    this.blur = 0
    this.hiddenMs = 0
    if (this.awaySince !== null) this.awaySince = now
    return out
  }
}
