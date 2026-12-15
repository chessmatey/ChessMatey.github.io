// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FocusMeter } from './focus'

// The meter only needs window/document event targets; stand-ins keep the test in the plain node environment.
function fakeDom() {
  const w = new EventTarget()
  const d = Object.assign(new EventTarget(), { visibilityState: 'visible' as 'visible' | 'hidden' })
  vi.stubGlobal('window', w)
  vi.stubGlobal('document', d)
  return { w, d }
}

describe('FocusMeter', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0) })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('counts a blur and how long the window was away', () => {
    const { w } = fakeDom()
    const m = new FocusMeter()
    m.start()
    w.dispatchEvent(new Event('blur'))
    vi.advanceTimersByTime(2500)
    w.dispatchEvent(new Event('focus'))
    expect(m.take()).toEqual({ blur: 1, hiddenMs: 2500 })
    expect(m.take()).toEqual({ blur: 0, hiddenMs: 0 })
    m.stop()
  })

  it('does not double count blur plus hidden tab, and includes time still away when read', () => {
    const { w, d } = fakeDom()
    const m = new FocusMeter()
    m.start()
    w.dispatchEvent(new Event('blur'))
    d.visibilityState = 'hidden'
    d.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(1000)
    expect(m.take()).toEqual({ blur: 1, hiddenMs: 1000 })
    vi.advanceTimersByTime(500)
    d.visibilityState = 'visible'
    d.dispatchEvent(new Event('visibilitychange'))
    expect(m.take()).toEqual({ blur: 0, hiddenMs: 500 })
    m.stop()
  })

  it('stops listening', () => {
    const { w } = fakeDom()
    const m = new FocusMeter()
    m.start(); m.stop()
    w.dispatchEvent(new Event('blur'))
    expect(m.take().blur).toBe(0)
  })
})
