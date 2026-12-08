import { describe, expect, it } from 'vitest'
import { DICTS, translate } from './i18n'

describe('i18n', () => {
  it('every language defines exactly the English keys', () => {
    const keys = Object.keys(DICTS.en).sort()
    for (const lang of ['es', 'fr', 'de'] as const) {
      expect(Object.keys(DICTS[lang]).sort()).toEqual(keys)
    }
  })
  it('falls back to English and then to the key', () => {
    expect(translate('es', 'nav.play')).toBe('Jugar')
    expect(translate('de', 'does.not.exist')).toBe('does.not.exist')
  })
})
