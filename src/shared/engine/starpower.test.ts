import { describe, expect, test } from 'vitest'
import type { Chart, EngineEvent, GameInput, Note, Track } from '../types.ts'
import { createEngine } from './index.ts'

// Noten liegen auf Spur 0, eine Phrase besteht aus den Noten mit demselben Buchstaben-Index in `phrase`.
interface TestNote { timeMs: number; phrase?: number; beats?: number }

/** 4/4-Takte mit gleichem Tempo, `count` Schläge. */
const steady = (beatMs: number, count = 400, perMeasure = 4): Chart['beats'] =>
  Array.from({ length: count }, (_, i) => ({ timeMs: i * beatMs, measureStart: i % perMeasure === 0 }))
const at120 = steady(500) // ein Takt = 2000 ms, volle Leiste = 16 000 ms

/** `count` Phrasen mit je zwei Noten im Abstand von 200 ms, die erste ab 1000 ms, eine pro Sekunde. */
const phrases = (count: number): TestNote[] => Array.from({ length: count * 2 }, (_, i) =>
  ({ timeMs: 1000 + Math.floor(i / 2) * 1000 + (i % 2) * 200, phrase: Math.floor(i / 2) }))

describe.each(['guitar', 'drums'] as const)('%s', (instrument) => {
  const strike = (timeMs: number): GameInput => ({ action: instrument === 'drums' ? 'pad0' : 'strum', down: true, timeMs })
  const activate = (timeMs: number): GameInput => ({ action: 'starPower', down: true, timeMs })
  const hitAll = (notes: TestNote[]) => notes.map(({ timeMs }) => strike(timeMs))

  function start(testNotes: TestNote[], beats = at120) {
    const notes = testNotes.map(({ timeMs, phrase = null, beats: held = 0 }): Note =>
      ({ timeMs, lanes: [0], kind: 'strum', durationBeats: held, durationMs: held * 500, starPhrase: phrase }))
    const count = Math.max(-1, ...testNotes.map(({ phrase = -1 }) => phrase)) + 1
    const starPhrases = Array.from({ length: count }, (_, phrase) => {
      const times = notes.filter((note) => note.starPhrase === phrase).map((note) => note.timeMs)
      return { startMs: Math.min(...times), endMs: Math.max(...times) + 100 }
    })
    const track: Track = { instrument, difficulty: 'expert', notes, starPhrases }
    const engine = createEngine(track, { songId: 'test', durationMs: 0, beats, sections: [], tracks: [track] })
    engine.input({ action: 'fret0', down: true, timeMs: 0 }) // beim Schlagzeug ohne Wirkung
    return engine
  }
  function play(engine: ReturnType<typeof start>, untilMs: number, ...inputs: GameInput[]): EngineEvent[] {
    inputs.forEach((input) => engine.input(input))
    return engine.update(untilMs)
  }
  const only = (events: EngineEvent[], ...types: EngineEvent['type'][]) => events.filter(({ type }) => types.includes(type))

  test('alle Noten einer Phrase getroffen: +25 %', () => {
    const notes = phrases(1)
    const engine = start(notes)
    expect(only(play(engine, 1100, strike(1000)), 'starPhrase')).toEqual([])
    expect(engine.state.starPower).toBe(0)
    expect(only(play(engine, 1300, strike(1200)), 'starPhrase')).toEqual([{ type: 'starPhrase', timeMs: 1200 }])
    expect(engine.state).toMatchObject({ starPower: 0.25, starPowerActive: false })
  })

  test('eine Note verpasst: Phrase verloren, die nächste zählt wieder', () => {
    const notes = phrases(2)
    const engine = start(notes)
    const events = play(engine, 5000, ...hitAll(notes.slice(1)))
    expect(only(events, 'starPhrase')).toEqual([{ type: 'starPhrase', timeMs: 2200 }])
    expect(engine.state.starPower).toBe(0.25)
  })

  test('Fehlanschlag innerhalb der Phrase: verloren, davor und danach nicht', () => {
    const notes: TestNote[] = [{ timeMs: 1000, phrase: 0 }, { timeMs: 2000, phrase: 0 }]
    const chargeWith = (...extra: GameInput[]) => {
      const engine = start(notes)
      play(engine, 5000, ...hitAll(notes), ...extra)
      return engine.state.starPower
    }
    expect(chargeWith()).toBe(0.25)
    expect(chargeWith(strike(1500))).toBe(0)
    expect(chargeWith(strike(600))).toBe(0.25)
    expect(chargeWith(strike(3000))).toBe(0.25)
  })

  test('Aktivieren geht erst ab 50 %', () => {
    const notes = phrases(2)
    const engine = start(notes)
    expect(only(play(engine, 1900, ...hitAll(notes), activate(1800)), 'starPowerOn')).toEqual([])
    expect(engine.state).toMatchObject({ starPower: 0.25, starPowerActive: false })
    expect(only(play(engine, 3000, activate(3000)), 'starPowerOn')).toEqual([{ type: 'starPowerOn', timeMs: 3000 }])
    expect(engine.state).toMatchObject({ starPower: 0.5, starPowerActive: true, multiplier: 2 })
  })

  test('Multiplikator ×2, höchstens 8×, danach wieder normal', () => {
    const notes = [...phrases(2), ...Array.from({ length: 40 }, (_, i) => ({ timeMs: 3000 + i * 200 }))]
    const engine = start(notes)
    play(engine, 2900, ...hitAll(notes), activate(2900))
    const before = engine.state.score
    engine.update(3000)
    expect(engine.state.score - before).toBe(50 * 2)
    engine.update(10_850)
    expect(engine.state).toMatchObject({ combo: 44, multiplier: 8 })
    // Combo 5–9 mit 2×, 10–19 mit 4×, 20–29 mit 6×, 30–44 mit 8×
    expect(engine.state.score).toBe(4 * 50 + 50 * (5 * 2 + 10 * 4 + 10 * 6 + 15 * 8))
    expect(only(play(engine, 20_000), 'starPowerOff')).toEqual([{ type: 'starPowerOff', timeMs: 10_900 }])
    expect(engine.state).toMatchObject({ multiplier: 4, starPower: 0, starPowerActive: false })
  })

  test('Fehler setzt nur die Combo zurück, Star Power läuft weiter', () => {
    const notes = phrases(2)
    const engine = start(notes)
    play(engine, 4000, ...hitAll(notes), activate(2500), strike(3500))
    expect(engine.state).toMatchObject({ combo: 0, multiplier: 2, starPowerActive: true })
  })

  test('eine volle Leiste hält 8 Takte, eine halbe 4', () => {
    const lastsMs = (count: number, beats?: Chart['beats']) => {
      const notes = phrases(count)
      const last = play(start(notes, beats), 60_000, ...hitAll(notes), activate(10_000)).at(-1)!
      expect(last.type).toBe('starPowerOff')
      return last.timeMs - 10_000
    }
    expect(lastsMs(4)).toBeCloseTo(8 * 2000)
    expect(lastsMs(2)).toBeCloseTo(4 * 2000)
    expect(lastsMs(4, steady(500, 400, 3))).toBeCloseTo(8 * 1500)
    expect(lastsMs(4, [])).toBeCloseTo(8 * 2000)
  })

  test('mehr als 100 % geht nicht, zweimal Aktivieren ändert nichts', () => {
    const notes = phrases(6)
    const engine = start(notes)
    play(engine, 9000, ...hitAll(notes))
    expect(engine.state.starPower).toBe(1)
    const events = play(engine, 60_000, activate(10_000), activate(12_000))
    expect(events).toEqual([{ type: 'starPowerOn', timeMs: 10_000 }, { type: 'starPowerOff', timeMs: 26_000 }])
  })

  test('Tempowechsel während aktiver Star Power', () => {
    // Bis 12 s 120 BPM (Takt = 2 s), danach 60 BPM (Takt = 4 s).
    const beats = [...steady(500, 24), ...steady(1000, 200).map((beat) => ({ ...beat, timeMs: beat.timeMs + 12_000 }))]
    const notes = phrases(2)
    const engine = start(notes, beats)
    play(engine, 12_000, ...hitAll(notes), activate(10_000))
    expect(engine.state.starPower).toBeCloseTo(3 / 8)
    engine.update(16_000)
    expect(engine.state.starPower).toBeCloseTo(2 / 8)
    expect(engine.update(60_000)).toEqual([{ type: 'starPowerOff', timeMs: 12_000 + 3 * 4000 }])
  })

  test('das Ende hinter dem letzten Schlag und in einem abgeschnittenen Takt', () => {
    const notes = phrases(2)
    // Die Schläge enden bei 8500 ms, zwei Schläge nach Beginn des fünften Takts.
    expect(play(start(notes, steady(500, 18)), 60_000, ...hitAll(notes), activate(4000)).at(-1))
      .toEqual({ type: 'starPowerOff', timeMs: 12_000 })
  })

  test('während Star Power laden Phrasen nach, höchstens bis 100 %', () => {
    const notes = [...phrases(2), { timeMs: 5000, phrase: 2 }]
    const engine = start(notes)
    play(engine, 5000, ...hitAll(notes), activate(3000))
    expect(engine.state.starPower).toBeCloseTo(0.5 - 1 / 8 + 0.25)
    expect(engine.update(60_000)).toEqual([{ type: 'starPowerOff', timeMs: 3000 + 6 * 2000 }])

    const full = [...phrases(4), { timeMs: 7000, phrase: 4 }]
    const capped = start(full)
    play(capped, 7000, ...hitAll(full), activate(6000)) // nach 1 s sind erst 6,25 % weg
    expect(capped.state.starPower).toBe(1)
    expect(capped.update(60_000)).toEqual([{ type: 'starPowerOff', timeMs: 7000 + 8 * 2000 }])
  })

  test('gleiches Ergebnis bei 30, 60 und 144 Hz', () => {
    // Krumme Zeiten, damit Beginn und Ende von Star Power nie auf ein Bild fallen.
    const notes = [...phrases(3), ...Array.from({ length: 80 }, (_, i) =>
      ({ timeMs: 4000 + i * 333.3, beats: i % 3 ? 0 : 0.5, ...(i > 9 && i < 14 ? { phrase: 3 } : {}) }))]
    const inputs = [...hitAll(notes).filter((_, i) => i % 23 !== 22), activate(4111.7), activate(17_003.1)]
      .map((input, i) => ({ ...input, timeMs: input.timeMs + ((i * 13) % 40) - 20 })).sort((a, b) => a.timeMs - b.timeMs)
    const run = (hz: number) => {
      const engine = start(notes, steady(437.5))
      const events: EngineEvent[] = []
      const everySecond: unknown[] = []
      let sent = 0
      for (let frame = 0; frame <= 40 * hz; frame++) {
        const timeMs = (frame * 1000) / hz
        while (sent < inputs.length && inputs[sent]!.timeMs <= timeMs) engine.input(inputs[sent++]!)
        events.push(...engine.update(timeMs))
        if (frame % hz === 0) everySecond.push({ ...engine.state })
      }
      return { events, everySecond, result: engine.result() }
    }
    const reference = run(60)
    expect(only(reference.events, 'starPowerOn', 'starPowerOff')).toHaveLength(2)
    for (const hz of [30, 144]) expect(run(hz)).toEqual(reference)
  })
})

test('laufende gehaltene Noten zählen ab dem Aktivieren doppelt und danach wieder einfach', () => {
  const beats = steady(500)
  const note = (timeMs: number, starPhrase: number | null, durationBeats = 0): Note =>
    ({ timeMs, lanes: [0], kind: 'strum', durationBeats, durationMs: durationBeats * 500, starPhrase })
  // Gehalten von 3000 bis 15 000 ms, Star Power von 4000 bis 12 000 ms.
  const notes = [note(1000, 0), note(2000, 1), note(3000, null, 24)]
  const track: Track = {
    instrument: 'guitar', difficulty: 'expert', notes,
    starPhrases: [{ startMs: 1000, endMs: 1100 }, { startMs: 2000, endMs: 2100 }],
  }
  const engine = createEngine(track, { songId: 'test', durationMs: 0, beats, sections: [], tracks: [track] })
  engine.input({ action: 'fret0', down: true, timeMs: 0 })
  for (const { timeMs } of notes) engine.input({ action: 'strum', down: true, timeMs })
  engine.input({ action: 'starPower', down: true, timeMs: 4000 })
  engine.update(20_000)
  expect(engine.state.score).toBe(3 * 50 + 25 * (2 + 16 * 2 + 6))
})
