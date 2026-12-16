// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deviceToken } from './device'

describe('deviceToken', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('makes a token the server accepts and keeps it', () => {
    const a = deviceToken()
    expect(a).toMatch(/^[A-Za-z0-9_-]{16,128}$/)
    expect(deviceToken()).toBe(a)
  })
  it('replaces a damaged stored value', () => {
    localStorage.setItem('chessmatey.device.v1', 'bad value!')
    expect(deviceToken()).toMatch(/^[A-Za-z0-9_-]{16,128}$/)
  })
  it('returns null when storage is blocked', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } })
    expect(deviceToken()).toBeNull()
  })
})
