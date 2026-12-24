import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { DEFAULT_SETTINGS, type GameInput, type Instrument } from '../../shared/types'
import { createInput, findKeyConflicts, type Input } from './index'

const { keys } = DEFAULT_SETTINGS
let sent: GameInput[]
let input: Input

/** `insideOf`: Selektor, auf den das Zielelement passt, z. B. ein Textfeld. */
function fire(type: string, code: string, { timeStamp = 0, repeat = false, insideOf = '' } = {}): Event {
  const event = new Event(type, { cancelable: true })
  const target = { closest: (selector: string) => (insideOf && selector.split(', ').includes(insideOf) ? {} : null) }
  for (const [name, value] of Object.entries({ code, repeat, timeStamp, target })) Object.defineProperty(event, name, { value })
  window.dispatchEvent(event)
  return event
}
const down = (code: string, options = {}) => fire('keydown', code, options)
const up = (code: string, options = {}) => fire('keyup', code, options)
const log = () => sent.map(({ action, down }) => `${action} ${down ? 'down' : 'up'}`)

function start(instrument: Instrument, customKeys = keys) {
  input?.dispose()
  sent = []
  input = createInput(customKeys, instrument, (perfMs) => perfMs - 1000, (gameInput) => sent.push(gameInput))
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  start('guitar')
})
afterEach(() => {
  input.dispose()
  vi.unstubAllGlobals()
})

test('Es zählt die Tastenposition (code), nicht der Buchstabe', () => {
  start('guitar', { ...keys, fret0: ['KeyZ'] })
  const event = new Event('keydown')
  Object.assign(event, { code: 'KeyZ', key: 'y' }) // deutsche Tastatur
  window.dispatchEvent(event)
  expect(log()).toEqual(['fret0 down'])
})

test('Die Liedzeit kommt aus event.timeStamp', () => {
  down('KeyA', { timeStamp: 1234.5 })
  up('KeyA', { timeStamp: 1300 })
  expect(sent).toEqual([
    { action: 'fret0', down: true, timeMs: 234.5 }, { action: 'fret0', down: false, timeMs: 300 },
  ])
})

test('Tastenwiederholung löst nichts aus, scrollt aber auch nicht', () => {
  down('ArrowDown')
  expect(down('ArrowDown', { repeat: true }).defaultPrevented).toBe(true)
  expect(log()).toEqual(['strum down'])
})

test('Eine Taste, die schon vor dem Start gedrückt war, zählt nicht', () => {
  down('Enter', { repeat: true })
  up('Enter')
  expect(log()).toEqual([])
})

test('Standardaktionen von belegten, Scroll- und Alt-Tasten sind unterdrückt, andere nicht', () => {
  for (const code of ['KeyA', 'Enter', 'Space', 'ArrowUp', 'PageDown', 'AltLeft']) {
    expect(down(code).defaultPrevented, code).toBe(true)
    expect(up(code).defaultPrevented, code).toBe(true)
  }
  expect(down('F11').defaultPrevented).toBe(false)
})

test.each(['input', 'textarea', 'select', '[contenteditable]', 'dialog', '[role="dialog"]'])(
  'Tasten in %s bleiben dort', (insideOf) => {
    expect(down('Enter', { insideOf }).defaultPrevented).toBe(false)
    expect(up('Enter', { insideOf }).defaultPrevented).toBe(false)
    expect(log()).toEqual([])
  })

test('Ein Bund, der beim Öffnen eines Dialogs gedrückt war, wird dort losgelassen', () => {
  down('KeyA')
  up('KeyA', { insideOf: 'dialog' })
  expect(log()).toEqual(['fret0 down', 'fret0 up'])
  expect(input.held[0]).toBe(false)
})

test.each<[Instrument, string[]]>([
  ['guitar', ['fret0 down', 'strum down', 'starPower down', 'pause down']],
  ['rhythm', ['fret0 down', 'strum down', 'starPower down', 'pause down']],
  ['drums', ['pad1 down', 'pad0 down', 'starPower down', 'pause down']],
])('%s wertet nur die eigenen Aktionen aus', (instrument, expected) => {
  start(instrument)
  for (const code of ['KeyA', 'Enter', 'Space', 'ShiftRight', 'Escape']) down(code)
  expect(log()).toEqual(expected)
})

test('held zeigt die Spuren, bei Gitarre und Schlagzeug', () => {
  const { held } = input
  down('KeyS'); down('KeyG'); down('Enter'); down('Escape')
  expect(held).toEqual([false, true, false, false, true])
  up('KeyS')
  expect(held).toEqual([false, false, false, false, true])
  start('drums')
  down('Space'); down('KeyL'); down('ShiftRight')
  expect(input.held).toEqual([true, false, false, false, true])
})

test('Zwei Tasten für einen Bund: losgelassen erst, wenn beide oben sind', () => {
  start('guitar', { ...keys, fret0: ['KeyA', 'KeyQ'] })
  down('KeyA'); down('KeyQ'); up('KeyA')
  expect(input.held[0]).toBe(true)
  expect(log()).not.toContain('fret0 up')
  up('KeyQ')
  expect(input.held[0]).toBe(false)
  expect(log().filter((entry) => entry === 'fret0 up')).toHaveLength(1)
})

test('Zwei Anschlagtasten überlappend sind zwei Anschläge', () => {
  down('Enter'); down('ArrowDown'); up('Enter'); down('Enter'); up('ArrowDown'); up('Enter')
  expect(log()).toEqual(['strum down', 'strum down', 'strum down', 'strum up'])
})

test('Fokus verloren: alles loslassen, dann Pause', () => {
  down('KeyA'); down('KeyS'); down('Enter')
  sent = []
  const event = new Event('blur')
  Object.defineProperty(event, 'timeStamp', { value: 1500 })
  window.dispatchEvent(event)
  expect(log()).toEqual(['fret0 up', 'fret1 up', 'strum up', 'pause down'])
  expect(sent.every(({ timeMs }) => timeMs === 500)).toBe(true)
  expect(input.held).toEqual([false, false, false, false, false])
  up('KeyA')
  expect(sent).toHaveLength(4)
})

test('Nach dispose kommt nichts mehr', () => {
  input.dispose()
  expect(down('KeyA').defaultPrevented).toBe(false)
  up('KeyA')
  window.dispatchEvent(new Event('blur'))
  expect(sent).toEqual([])
})

test('findKeyConflicts meldet Doppelbelegungen nur innerhalb des Instruments', () => {
  for (const instrument of ['guitar', 'rhythm', 'drums'] as const) expect(findKeyConflicts(keys, instrument)).toEqual([])
  const doubled = { ...keys, fret1: ['KeyA'], pause: ['Escape', 'Space'] }
  expect(findKeyConflicts(doubled, 'guitar')).toEqual([{ code: 'KeyA', actions: ['fret0', 'fret1'] }])
  expect(findKeyConflicts(doubled, 'drums')).toEqual([{ code: 'Space', actions: ['pad0', 'pause'] }])
})
