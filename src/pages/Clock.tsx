import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { playSound } from '../lib/sound'
import {
  createClock, describeConfig, formatClock, isLow, other, pause, press, reset, resume, startClock, tick,
  type ClockConfig, type ClockMode, type ClockState, type Side,
} from '../lib/clock/physicalClock'

const GROUPS: { name: string; items: { label: string; min: number; inc: number }[] }[] = [
  { name: 'Bullet', items: [{ label: '1 min', min: 1, inc: 0 }, { label: '1 | 1', min: 1, inc: 1 }, { label: '2 | 1', min: 2, inc: 1 }] },
  { name: 'Blitz', items: [{ label: '3 min', min: 3, inc: 0 }, { label: '3 | 2', min: 3, inc: 2 }, { label: '5 min', min: 5, inc: 0 }, { label: '5 | 3', min: 5, inc: 3 }] },
  { name: 'Rapid', items: [{ label: '10 min', min: 10, inc: 0 }, { label: '10 | 5', min: 10, inc: 5 }, { label: '15 | 10', min: 15, inc: 10 }, { label: '25 | 10', min: 25, inc: 10 }] },
  { name: 'Classical', items: [{ label: '30 min', min: 30, inc: 0 }, { label: '60 min', min: 60, inc: 0 }, { label: '90 | 30', min: 90, inc: 30 }] },
]

const KEY = 'chessmatey.clock'
interface Saved { minutes: string; mode: ClockMode; extra: string; split: boolean; blackMinutes: string; flip: boolean; sound: boolean }
const DEFAULTS: Saved = { minutes: '5', mode: 'fischer', extra: '3', split: false, blackMinutes: '5', flip: true, sound: true }

function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>
    return {
      minutes: typeof raw.minutes === 'string' ? raw.minutes : DEFAULTS.minutes,
      mode: raw.mode === 'none' || raw.mode === 'delay' || raw.mode === 'fischer' ? raw.mode : DEFAULTS.mode,
      extra: typeof raw.extra === 'string' ? raw.extra : DEFAULTS.extra,
      split: raw.split === true,
      blackMinutes: typeof raw.blackMinutes === 'string' ? raw.blackMinutes : DEFAULTS.blackMinutes,
      flip: raw.flip !== false,
      sound: raw.sound !== false,
    }
  } catch {
    return DEFAULTS
  }
}

function parseConfig(v: Saved): ClockConfig | string {
  const w = Number(v.minutes)
  const b = v.split ? Number(v.blackMinutes) : w
  const extra = v.mode === 'none' ? 0 : Number(v.extra)
  for (const m of [w, b]) if (!Number.isFinite(m) || m < 0.25 || m > 600) return 'Choose a time between 15 seconds (0.25) and 600 minutes.'
  if (!Number.isFinite(extra) || extra < 0 || extra > 600) return 'Increment or delay must be between 0 and 600 seconds.'
  return { baseMs: { w: Math.round(w * 60_000), b: Math.round(b * 60_000) }, mode: v.mode, extraMs: Math.round(extra * 1000) }
}

export default function Clock() {
  const [form, setForm] = useState<Saved>(load)
  const [error, setError] = useState<string | null>(null)
  const [clock, setClock] = useState<ClockState | null>(null)
  const [swapped, setSwapped] = useState(false) // true: White sits at the top of the screen
  const [soundOn, setSoundOn] = useState(form.sound)
  const prevRef = useRef<ClockState | null>(null)

  const patch = (p: Partial<Saved>) => setForm((f) => ({ ...f, ...p }))
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify({ ...form, sound: soundOn })) } catch { /* private mode */ }
  }, [form, soundOn])

  const enter = () => {
    const cfg = parseConfig(form)
    if (typeof cfg === 'string') return setError(cfg)
    setError(null)
    setClock(createClock(cfg))
  }

  // ---- running clock ----
  const running = clock?.status === 'running'
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => setClock((c) => (c ? tick(c, performance.now()) : c)), 50)
    return () => window.clearInterval(id)
  }, [running])

  // keep the screen awake while a game is on
  useEffect(() => {
    if (!running) return
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    const grab = () => { nav.wakeLock?.request('screen').then((l) => { lock = l }).catch(() => undefined) }
    grab()
    const onVis = () => { if (document.visibilityState === 'visible') grab() }
    document.addEventListener('visibilitychange', onVis)
    return () => { document.removeEventListener('visibilitychange', onVis); void lock?.release().catch(() => undefined) }
  }, [running])

  // sounds: a tick for the last ten seconds, and a fall of the flag
  const activeSecs = clock ? Math.ceil(clock.remaining[clock.active] / 1000) : 0
  useEffect(() => {
    if (!clock || !soundOn) return
    if (clock.status === 'running' && activeSecs <= 10 && activeSecs > 0) playSound('notify')
  }, [activeSecs, clock?.active]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (clock?.status === 'over' && prevRef.current?.status !== 'over') {
      if (soundOn) playSound('end')
      try { navigator.vibrate?.([200, 100, 200]) } catch { /* not supported */ }
    }
    prevRef.current = clock
  }, [clock, soundOn])

  const tap = useCallback((side: Side) => {
    setClock((c) => {
      if (!c) return c
      const now = performance.now()
      if (c.status === 'idle') return startClock(c, now, other(side)) // the side that taps hands over the first move
      if (c.status === 'running' && c.active === side) {
        if (soundOn) playSound('move')
        try { navigator.vibrate?.(12) } catch { /* not supported */ }
        return press(c, now)
      }
      return c
    })
  }, [soundOn])

  const togglePause = useCallback(() => {
    setClock((c) => {
      if (!c) return c
      const now = performance.now()
      if (c.status === 'idle') return startClock(c, now, 'w')
      if (c.status === 'running') return pause(c, now)
      if (c.status === 'paused') return resume(c, now)
      return c
    })
  }, [])

  useEffect(() => {
    if (!clock) return
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || (e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        if (clock.status === 'running') tap(clock.active)
        else togglePause()
      } else if (e.key === 'p' || e.key === 'P') togglePause()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [clock, tap, togglePause])

  const fullscreen = () => {
    try {
      if (document.fullscreenElement) void document.exitFullscreen()
      else void document.documentElement.requestFullscreen?.()
    } catch { /* not supported */ }
  }

  const summary = useMemo(() => { const c = parseConfig(form); return typeof c === 'string' ? '' : describeConfig(c) }, [form])

  if (!clock) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div>
          <h1 className="font-display text-3xl font-bold">Chess clock</h1>
          <p className="mt-1 text-ink-500 dark:text-ink-300">
            Playing with a real board? Put your phone or tablet between you and use it as a chess clock. It keeps the screen on and works offline once loaded.
          </p>
        </div>

        <div className="card space-y-5">
          {GROUPS.map((g) => (
            <div key={g.name}>
              <span className="label">{g.name}</span>
              <div className="flex flex-wrap gap-2">
                {g.items.map((p) => {
                  const on = !form.split && Number(form.minutes) === p.min && (p.inc > 0 ? form.mode === 'fischer' && Number(form.extra) === p.inc : form.mode === 'none' || Number(form.extra) === 0)
                  return (
                    <button key={p.label} className={on ? 'btn-primary' : 'btn-secondary'} aria-pressed={on}
                      onClick={() => patch({ minutes: String(p.min), mode: p.inc > 0 ? 'fischer' : 'none', extra: String(p.inc || 3), split: false })}>
                      {p.label}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="card space-y-4">
          <h2 className="font-display text-lg font-bold">Custom time</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="ck-min">{form.split ? 'White minutes' : 'Minutes per player'}</label>
              <input id="ck-min" className="input" inputMode="decimal" value={form.minutes} onChange={(e) => patch({ minutes: e.target.value })} />
            </div>
            {form.split && (
              <div>
                <label className="label" htmlFor="ck-bmin">Black minutes</label>
                <input id="ck-bmin" className="input" inputMode="decimal" value={form.blackMinutes} onChange={(e) => patch({ blackMinutes: e.target.value })} />
              </div>
            )}
          </div>
          <div>
            <span className="label">After each move</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Increment or delay">
              {([['fischer', 'Add time (increment)'], ['delay', 'Delay'], ['none', 'Nothing']] as const).map(([m, label]) => (
                <button key={m} className={form.mode === m ? 'btn-primary' : 'btn-secondary'} aria-pressed={form.mode === m} onClick={() => patch({ mode: m })}>{label}</button>
              ))}
            </div>
          </div>
          {form.mode !== 'none' && (
            <div className="max-w-[220px]">
              <label className="label" htmlFor="ck-extra">{form.mode === 'fischer' ? 'Seconds added per move' : 'Seconds of delay'}</label>
              <input id="ck-extra" className="input" inputMode="numeric" value={form.extra} onChange={(e) => patch({ extra: e.target.value })} />
            </div>
          )}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.split} onChange={(e) => patch({ split: e.target.checked })} /> Different time for Black (handicap games)</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.flip} onChange={(e) => patch({ flip: e.target.checked })} /> Turn the top clock upside down so your opponent can read it (portrait screens)</label>
        </div>

        {error && <p role="alert" className="text-sm font-medium text-red-500">{error}</p>}
        <button className="btn-primary w-full !py-4 text-lg" onClick={enter}>Start clock{summary ? ` · ${summary}` : ''}</button>
        <p className="text-center text-xs text-ink-400">
          Looking for a game on screen instead? <Link to="/computer" className="font-semibold text-gold-600 dark:text-gold-400">Play the computer</Link> or <Link to="/play" className="font-semibold text-gold-600 dark:text-gold-400">play on this device</Link>.
        </p>
      </div>
    )
  }

  const topSide: Side = swapped ? 'w' : 'b'
  const bottomSide: Side = other(topSide)
  const over = clock.status === 'over'
  const idle = clock.status === 'idle'
  const paused = clock.status === 'paused'

  const panel = (side: Side, position: 'top' | 'bottom') => {
    const isActive = clock.status === 'running' && clock.active === side
    const flagged = over && clock.loser === side
    const low = clock.status !== 'idle' && isLow(clock.remaining[side], clock.cfg.baseMs[side])
    const white = side === 'w'
    const name = white ? 'White' : 'Black'
    const time = formatClock(clock.remaining[side])
    const rotate = form.flip && position === 'top' ? 'rotate-180 landscape:rotate-0' : ''
    const tone = flagged
      ? 'bg-red-600 text-white'
      : white
        ? 'bg-[#f6f4ee] text-ink-900'
        : 'bg-ink-900 text-white'
    return (
      <button
        key={side}
        data-clock={side}
        data-active={isActive ? 'true' : 'false'}
        onPointerDown={(e) => { e.preventDefault(); tap(side) }}
        onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') e.stopPropagation() }}
        aria-label={`${name}: ${time}${flagged ? ', time is up' : ''}. ${isActive ? 'Tap to end your turn.' : ''}`}
        className={`relative flex min-h-0 flex-1 select-none flex-col items-center justify-center overflow-hidden transition-[filter,box-shadow] duration-150 ${tone} ${rotate} ${
          isActive ? 'shadow-[inset_0_0_0_10px_#2fbf8f]' : over || paused || idle ? '' : 'brightness-[.72]'
        }`}
        style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
      >
        <span className="absolute left-4 top-3 text-sm font-semibold uppercase tracking-widest opacity-70">{name}</span>
        <span className="absolute right-4 top-3 text-sm font-semibold opacity-70">Moves {clock.moves[side]}</span>
        <span
          className={`font-mono font-bold tabular-nums leading-none ${low && !flagged && clock.status !== 'idle' ? 'text-red-500' : ''} ${isActive && low ? 'animate-pulse' : ''}`}
          style={{ fontSize: 'clamp(3.5rem, 22vmin, 16rem)' }}
        >
          {time}
        </span>
        <span className="mt-2 h-6 text-base font-semibold opacity-80">
          {flagged ? "Time's up" : isActive && clock.delayLeft > 0 ? `Delay ${Math.ceil(clock.delayLeft / 1000)}s` : ''}
        </span>
        {idle && <span className="absolute bottom-4 text-sm font-medium opacity-70">Tap here to start {name === 'White' ? "Black's" : "White's"} clock</span>}
      </button>
    )
  }

  const winnerName = over && clock.loser ? (clock.loser === 'w' ? 'Black' : 'White') : null

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink-950 landscape:flex-row">
      {panel(topSide, 'top')}

      {/* control strip: between the clocks in portrait, between the sides in landscape */}
      <div className="z-10 flex flex-wrap items-center justify-center gap-2 bg-ink-950 px-3 py-2 landscape:flex-col landscape:px-2 landscape:py-3" role="toolbar" aria-label="Clock controls">
        {idle ? (
          <button className="btn-primary" onClick={togglePause}>Start</button>
        ) : (
          <button className="btn-secondary" onClick={togglePause} disabled={over} aria-label={paused ? 'Resume' : 'Pause'}>
            {paused ? '▶' : '❚❚'}<span className="hidden sm:inline landscape:inline">{paused ? 'Resume' : 'Pause'}</span>
          </button>
        )}
        <button className="btn-secondary" onClick={() => setClock(reset(clock))} aria-label="Reset the clock">
          ↺<span className="hidden sm:inline landscape:inline">Reset</span>
        </button>
        <button className="btn-secondary" onClick={() => setSwapped((s) => !s)} disabled={!idle} aria-label="Swap colours" title={idle ? 'Swap which colour is at the top' : 'Swap colours before starting'}>
          ⇅<span className="hidden sm:inline landscape:inline">Swap</span>
        </button>
        <button className="btn-secondary" onClick={() => setSoundOn((s) => !s)} aria-pressed={soundOn} aria-label={soundOn ? 'Mute' : 'Unmute'}>{soundOn ? '🔊' : '🔇'}</button>
        <button className="btn-secondary" onClick={fullscreen} aria-label="Full screen">⛶</button>
        <button className="btn-secondary" onClick={() => setClock(null)} aria-label="Change time control">
          ⚙<span className="hidden sm:inline landscape:inline">Settings</span>
        </button>
      </div>

      {panel(bottomSide, 'bottom')}

      {(over || paused || idle) && (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 z-20 flex -translate-y-1/2 justify-center landscape:inset-y-0 landscape:left-1/2 landscape:top-0 landscape:-translate-y-0 landscape:items-center">
          {over && winnerName && (
            <div className="pointer-events-auto rounded-2xl bg-ink-950/90 px-5 py-3 text-center text-white shadow-card ring-1 ring-white/10 backdrop-blur" role="status">
              <p className="font-display text-xl font-bold">{winnerName} wins on time</p>
              <p className="text-xs opacity-70">{describeConfig(clock.cfg)}</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
