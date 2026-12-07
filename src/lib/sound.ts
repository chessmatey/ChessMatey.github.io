/** Tiny synthesized sound effects (no audio assets to ship). */
export type SoundName = 'move' | 'capture' | 'check' | 'end' | 'notify'

let enabled = true
let ctx: AudioContext | null = null

export function setSoundEnabled(on: boolean) {
  enabled = on
}

function tone(freq: number, duration: number, when = 0, type: OscillatorType = 'sine', gain = 0.12) {
  if (!ctx) return
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  const t0 = ctx.currentTime + when
  osc.type = type
  osc.frequency.setValueAtTime(freq, t0)
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.005)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
  osc.connect(g).connect(ctx.destination)
  osc.start(t0)
  osc.stop(t0 + duration + 0.02)
}

export function playSound(name: SoundName) {
  if (!enabled || typeof window === 'undefined') return
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    ctx ??= new Ctor()
    if (ctx.state === 'suspended') void ctx.resume()
    switch (name) {
      case 'move':
        tone(220, 0.07, 0, 'triangle', 0.14)
        break
      case 'capture':
        tone(160, 0.1, 0, 'square', 0.1)
        tone(110, 0.12, 0.03, 'triangle', 0.12)
        break
      case 'check':
        tone(660, 0.09, 0, 'square', 0.08)
        tone(880, 0.12, 0.09, 'square', 0.08)
        break
      case 'end':
        tone(392, 0.18, 0, 'sine')
        tone(330, 0.18, 0.16, 'sine')
        tone(262, 0.35, 0.32, 'sine')
        break
      case 'notify':
        tone(740, 0.1, 0, 'sine')
        break
    }
  } catch {
    // Audio is a nicety; never let it break the game.
  }
}
