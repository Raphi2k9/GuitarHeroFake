import { beforeEach, expect, test, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Chart, type GameInput, type Note, type Stem, type Track } from '../../shared/types'
import { createGameSession, LEAD_IN_MS, type GameFrame, type GameOptions } from './index'

const audio = vi.hoisted(() => ({
  timeMs: 0, ended: () => {},
  load: vi.fn(), setRate: vi.fn(), play: vi.fn(), pause: vi.fn(), setStemGain: vi.fn(), setVolume: vi.fn(), playEffect: vi.fn(), dispose: vi.fn(),
  songTimeAt: (ms: number) => ms,
  onEnded(cb: () => void) { audio.ended = cb; return () => {} },
}))
const fake = vi.hoisted(() => ({ send: (_: GameInput) => {}, render: vi.fn(), frames: [] as (() => void)[] }))
vi.mock('../audio', () => ({ createAudioPlayer: () => audio }))
vi.mock('../highway', () => ({ createHighway: () => ({ render: fake.render, resize() {}, dispose() {} }) }))
vi.mock('../input', () => ({
  createInput: (_k: unknown, _i: unknown, _t: unknown, onInput: (input: GameInput) => void) => {
    fake.send = onInput
    return { held: [], dispose() {} }
  },
}))
vi.stubGlobal('requestAnimationFrame', (cb: () => void) => fake.frames.push(cb))
vi.stubGlobal('cancelAnimationFrame', () => { fake.frames = [] })
vi.stubGlobal('matchMedia', () => ({ matches: false }))
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })

const note = (timeMs: number): Note => ({ timeMs, durationMs: 0, durationBeats: 0, lanes: [0], kind: 'strum', starPhrase: null })
const track: Track = { instrument: 'guitar', difficulty: 'easy', notes: [note(1000), note(2000)], starPhrases: [] }
const chart: Chart = { songId: 'a', durationMs: 5000, beats: [], sections: [], tracks: [track] }
const stem = (name: Stem['name']): Stem => ({ name, url: name })

let frame: GameFrame
const onEnd = vi.fn()
const onPause = vi.fn()
/** Lässt die Audio-Uhr auf `timeMs` springen und zeichnet ein Bild. */
function at(timeMs: number): void {
  audio.timeMs = timeMs
  for (const run of fake.frames.splice(0)) run()
}
function strum(timeMs: number): void {
  fake.send({ action: 'fret0', down: true, timeMs })
  fake.send({ action: 'strum', down: true, timeMs })
}
const open = (options: Partial<GameOptions> = {}) => createGameSession({
  canvas: {} as HTMLCanvasElement, chart, track, stems: [stem('song'), stem('guitar')], settings: DEFAULT_SETTINGS,
  onFrame: (next) => { frame = next }, onEnd, onPause, ...options,
})
beforeEach(() => {
  vi.clearAllMocks()
  fake.frames = []
})

test('Einzähler: Anschläge zählen noch nicht, Griffe schon', () => {
  open().start()
  at(-LEAD_IN_MS)
  expect(frame.waitMs).toBe(LEAD_IN_MS)
  strum(-1500)
  at(-1000)
  expect(audio.playEffect).not.toHaveBeenCalled()
  fake.send({ action: 'strum', down: true, timeMs: 1000 }) // der Bund liegt noch
  at(1010)
  expect(frame).toMatchObject({ waitMs: 0, state: { hits: 1 } })
})

test('Pause hält an, danach läuft derselbe Punkt mit neuem Einzähler, auch bei Pause im Einzähler', () => {
  const session = open()
  session.start()
  at(1500)
  fake.send({ action: 'pause', down: true, timeMs: 1500 })
  fake.send({ action: 'pause', down: true, timeMs: 1500 }) // Fokusverlust, wenn schon Pause ist
  expect(onPause).toHaveBeenCalledTimes(1)
  session.resume()
  expect(audio.play).toHaveBeenLastCalledWith(1500, expect.any(Number))
  at(1500 - LEAD_IN_MS)
  strum(0) // im Einzähler
  at(0)
  expect(audio.playEffect).not.toHaveBeenCalled()
  session.pause()
  session.resume()
  expect(audio.play).toHaveBeenLastCalledWith(1500, expect.any(Number))
})

test('online lässt sich nicht pausieren und startet zum vereinbarten Zeitpunkt', () => {
  const session = open({ pausable: false })
  session.start(12345)
  session.pause()
  expect(audio.play).toHaveBeenCalledExactlyOnceWith(0, 12345)
  expect(audio.pause).not.toHaveBeenCalled()
  expect(onPause).not.toHaveBeenCalled()
})

test('verpasst: eigene Spur leise bis zum nächsten Treffer', () => {
  open().start()
  at(1100)
  expect(audio.setStemGain).toHaveBeenLastCalledWith('guitar', 0.1)
  expect(audio.playEffect).not.toHaveBeenCalled()
  strum(2000)
  at(2000.5)
  expect(audio.setStemGain).toHaveBeenLastCalledWith('guitar', 1)
})

test('ohne eigene Spur bleibt die Musik an und es kommt der Fehlton', () => {
  open({ stems: [stem('song')] }).start()
  at(1100)
  expect(audio.setStemGain).not.toHaveBeenCalled()
  expect(audio.playEffect).toHaveBeenCalledExactlyOnceWith('miss')
})

test('Ende erst, wenn Musik und Noten vorbei sind, und nur einmal', () => {
  open().start()
  audio.ended()
  at(2100)
  expect(onEnd).not.toHaveBeenCalled()
  at(2600)
  at(2700)
  expect(onEnd).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ hits: 0, misses: 2 }))
})

test('Neustart beginnt bei null und macht die Spur wieder laut', () => {
  const session = open()
  session.start()
  at(1100)
  session.restart()
  at(-LEAD_IN_MS)
  expect(frame.state).toMatchObject({ misses: 0, score: 0 })
  expect(audio.setStemGain).toHaveBeenLastCalledWith('guitar', 1)
})

test('Kalibrierung verschiebt Spielzeit und Bildzeit', () => {
  open({ settings: { ...DEFAULT_SETTINGS, audioOffsetMs: 100, videoOffsetMs: 30 } }).start()
  at(1000)
  expect(frame.timeMs).toBe(900)
  expect(fake.render).toHaveBeenLastCalledWith(expect.objectContaining({ timeMs: 870 }))
})

test('Übung: Ausschnitt, halbes Tempo und Verzögerung in echter Zeit', () => {
  const session = open({
    settings: { ...DEFAULT_SETTINGS, audioOffsetMs: 100 }, track: { ...track, notes: [note(2000)] },
    section: { startMs: 1500, endMs: 3000 }, rate: 0.5, leadInMs: 1000,
  })
  session.start()
  expect(audio.setRate).toHaveBeenCalledWith(0.5)
  expect(audio.play).toHaveBeenLastCalledWith(1500, expect.any(Number))
  at(1000)
  expect(frame).toMatchObject({ waitMs: 1000, timeMs: 950 }) // 500 ms Lied = 1000 ms warten
  strum(2000)
  at(3100)
  expect(onEnd).not.toHaveBeenCalled()
  at(3121)
  expect(onEnd).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ hits: 1, misses: 0, accuracy: 1 }))
})
