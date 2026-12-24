import { expect, test } from 'vitest'
import { keyName } from '../ui/keyNames'
import { assignKey } from './Keys'

test('belegt Felder ohne Doppelte, eine Taste bleibt immer', () => {
  expect(assignKey(['KeyA'], 0, 'KeyB')).toEqual(['KeyB'])
  expect(assignKey(['KeyA'], 1, 'KeyB')).toEqual(['KeyA', 'KeyB'])
  expect(assignKey(['KeyA', 'KeyB'], 1, 'KeyA')).toEqual(['KeyA'])
  expect(assignKey(['KeyA', 'KeyB'], 0, null)).toEqual(['KeyB'])
  expect(assignKey(['KeyA'], 0, null)).toEqual(['KeyA'])
})

test('Tastennamen folgen dem Layout', () => {
  const german = new Map([['KeyY', 'z'], ['Minus', 'ß'], ['Semicolon', 'ö']])
  expect(['KeyY', 'Minus', 'Semicolon', 'Space', 'KeyQ', 'Digit3', 'Numpad4', 'F9'].map((code) => keyName(code, german)))
    .toEqual(['Z', 'ß', 'Ö', 'Leertaste', 'Q', '3', 'Num 4', 'F9'])
})
