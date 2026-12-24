import { expect, test, vi } from 'vitest'
import { areas, onLanguageChange, setLanguage, t } from './index'

test('jeder Text existiert auf Deutsch und Englisch', () => {
  expect(Object.keys(areas)).toContain('common')
  for (const [area, { de, en }] of Object.entries(areas)) {
    expect(Object.keys(en).sort(), area).toEqual(Object.keys(de).sort())
  }
})

test('t übersetzt und zeigt unbekannte Schlüssel an', () => {
  expect(t('common.back')).toBe('Zurück')
  setLanguage('en')
  expect(t('common.back')).toBe('Back')
  expect(t('common.gibtsNicht')).toBe('common.gibtsNicht')
})

test('setLanguage meldet den Wechsel, bis man sich abmeldet', () => {
  const listener = vi.fn()
  const stop = onLanguageChange(listener)
  setLanguage('de')
  stop()
  setLanguage('en')
  expect(listener).toHaveBeenCalledTimes(1)
})
