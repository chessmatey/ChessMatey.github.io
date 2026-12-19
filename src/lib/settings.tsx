import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { setSoundEnabled } from './sound'

export type ThemeMode = 'light' | 'dark' | 'system'
export type PieceStyle = 'classic' | 'outline' | 'ivory' | 'steel' | 'gilt'
export const PIECE_STYLES: readonly PieceStyle[] = ['classic', 'outline', 'ivory', 'steel', 'gilt']
export type Lang = 'en' | 'es' | 'fr' | 'de'
export const LANGS: Record<Lang, string> = { en: 'English', es: 'Español', fr: 'Français', de: 'Deutsch' }

export const BOARD_THEMES = {
  emerald: { label: 'Emerald', light: '#eeeed2', dark: '#769656' },
  walnut: { label: 'Walnut', light: '#f0d9b5', dark: '#b58863' },
  ocean: { label: 'Ocean', light: '#dee3e6', dark: '#8ca2ad' },
  slate: { label: 'Slate', light: '#c9d1e3', dark: '#4a5878' },
  violet: { label: 'Violet', light: '#e8e0f5', dark: '#8b72be' },
  sand: { label: 'Sand', light: '#f1e8d0', dark: '#bda877' },
  coral: { label: 'Coral', light: '#f8e4d8', dark: '#d58b6e' },
  midnight: { label: 'Midnight', light: '#7d8bab', dark: '#2c3558' },
} as const
export type BoardThemeId = keyof typeof BOARD_THEMES

export interface Settings {
  theme: ThemeMode
  boardTheme: BoardThemeId
  pieceStyle: PieceStyle
  sound: boolean
  animations: boolean
  showLegalMoves: boolean
  language: Lang
}

const DEFAULTS: Settings = {
  theme: 'dark',
  boardTheme: 'emerald',
  pieceStyle: 'classic',
  sound: true,
  animations: true,
  showLegalMoves: true,
  language: 'en',
}

const KEY = 'chessmatey.settings'

function load(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>
    return {
      theme: ['light', 'dark', 'system'].includes(raw.theme as string) ? (raw.theme as ThemeMode) : DEFAULTS.theme,
      boardTheme: raw.boardTheme && raw.boardTheme in BOARD_THEMES ? raw.boardTheme : DEFAULTS.boardTheme,
      pieceStyle: PIECE_STYLES.includes(raw.pieceStyle as PieceStyle) ? (raw.pieceStyle as PieceStyle) : 'classic',
      sound: typeof raw.sound === 'boolean' ? raw.sound : DEFAULTS.sound,
      animations: typeof raw.animations === 'boolean' ? raw.animations : DEFAULTS.animations,
      showLegalMoves: typeof raw.showLegalMoves === 'boolean' ? raw.showLegalMoves : DEFAULTS.showLegalMoves,
      language: raw.language && raw.language in LANGS ? raw.language : DEFAULTS.language,
    }
  } catch {
    return DEFAULTS
  }
}

interface Ctx {
  settings: Settings
  update: (patch: Partial<Settings>) => void
  isDark: boolean
}

const SettingsContext = createContext<Ctx | null>(null)

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(load)
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const isDark = settings.theme === 'dark' || (settings.theme === 'system' && systemDark)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark)
  }, [isDark])

  useEffect(() => {
    setSoundEnabled(settings.sound)
    try {
      localStorage.setItem(KEY, JSON.stringify(settings))
    } catch {
      /* storage may be unavailable (private mode); settings then last for the session only */
    }
  }, [settings])

  const update = useCallback((patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })), [])
  const value = useMemo(() => ({ settings, update, isDark }), [settings, update, isDark])
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings(): Ctx {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings must be used inside <SettingsProvider>')
  return ctx
}
