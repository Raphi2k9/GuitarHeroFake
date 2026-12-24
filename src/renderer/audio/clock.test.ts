import { describe, expect, test } from 'vitest'
import { songTimeAtContext, sourceStart, trackOutput, type OutputClock } from './clock'

describe('songTimeAtContext', () => {
  const held = { contextMs: 0, songMs: 0, rate: 0 }
  const start = { contextMs: 1000, songMs: 0, rate: 1 }

  test('Start: steht still, bis der Ton zu hören ist', () => {
    expect(songTimeAtContext([held, start], 990)).toBe(0)
    expect(songTimeAtContext([held, start], 1000)).toBe(0)
    expect(songTimeAtContext([held, start], 1250)).toBe(250)
  })
  test('geplanter Start: vorher negativ', () => {
    expect(songTimeAtContext([start], 400)).toBe(-600)
    expect(songTimeAtContext([start], 1600)).toBe(600)
  })
  test('Einzähler: beginnt bei der negativen Zeit', () => {
    const from = { songMs: -3000 }
    expect(songTimeAtContext([{ ...held, ...from }, { ...start, ...from }], 900)).toBe(-3000)
    expect(songTimeAtContext([{ ...held, ...from }, { ...start, ...from }], 4500)).toBe(500)
  })
  test('Pause friert ein, Zeitpunkte davor stimmen weiter', () => {
    const paused = { contextMs: 3000, songMs: 2000, rate: 0 }
    expect(songTimeAtContext([held, start, paused], 9000)).toBe(2000)
    expect(songTimeAtContext([held, start, paused], 2900)).toBe(1900)
  })
  test('Weiter nach Pause: ab der alten Stelle', () => {
    const anchors = [{ contextMs: 0, songMs: 2000, rate: 0 }, { contextMs: 9000, songMs: 2000, rate: 1 }] as const
    expect(songTimeAtContext([...anchors], 8990)).toBe(2000)
    expect(songTimeAtContext([...anchors], 9100)).toBe(2100)
  })
  test('Tempo 0,5: halb so schnell, ohne Sprung beim Wechsel', () => {
    const slow = { contextMs: 3000, songMs: 2000, rate: 0.5 }
    expect(songTimeAtContext([held, start, slow], 2999)).toBe(1999)
    expect(songTimeAtContext([held, start, slow], 3000)).toBe(2000)
    expect(songTimeAtContext([held, start, slow], 5000)).toBe(3000)
  })
  test('Pause, bevor ein Tempowechsel hörbar war, bleibt eingefroren', () => {
    const slow = { contextMs: 3000, songMs: 2000, rate: 0.5 }
    const paused = { contextMs: 2980, songMs: 1980, rate: 0 }
    expect(songTimeAtContext([held, start, slow, paused], 5000)).toBe(1980)
  })
})

describe('sourceStart', () => {
  test('geplant in der Zukunft', () => {
    expect(sourceStart({ contextMs: 5000, songMs: 0, rate: 1 }, 0, 1000)).toEqual({ whenMs: 5000, offsetMs: 0 })
  })
  test('Einzähler: Musik beginnt erst bei 0, bei Tempo 0,5 entsprechend später', () => {
    expect(sourceStart({ contextMs: 1000, songMs: -3000, rate: 1 }, 0, 1000)).toEqual({ whenMs: 4000, offsetMs: 0 })
    expect(sourceStart({ contextMs: 1000, songMs: -3000, rate: 0.5 }, 0, 1000)).toEqual({ whenMs: 7000, offsetMs: 0 })
  })
  test('verpasster Zeitpunkt: weiter hinten einsteigen und synchron bleiben', () => {
    expect(sourceStart({ contextMs: 1000, songMs: 0, rate: 1 }, 0, 1400)).toEqual({ whenMs: 1400, offsetMs: 400 })
    expect(sourceStart({ contextMs: 1000, songMs: 0, rate: 0.5 }, 0, 1400)).toEqual({ whenMs: 1400, offsetMs: 200 })
  })
  test('Tempowechsel vor einem geplanten Start mitten im Lied: vorher bleibt es still', () => {
    expect(sourceStart({ contextMs: 1000, songMs: 48000, rate: 0.5 }, 50000, 1000)).toEqual({ whenMs: 5000, offsetMs: 50000 })
  })
})

describe('trackOutput', () => {
  /** 60 Bilder pro Sekunde, reported(ms) ist der gemeldete Abstand. */
  function run(seconds: number, reported: (ms: number) => number): { times: number[]; clock: OutputClock } {
    let clock: OutputClock | null = null
    const times: number[] = []
    for (let ms = 0; ms <= seconds * 1000; ms += 1000 / 60) {
      clock = trackOutput(clock, ms + reported(ms), ms)
      times.push(ms + clock.offsetMs)
    }
    return { times, clock: clock! }
  }
  test('Zittern der gemeldeten Latenz wird geglättet, die Zeit läuft nie rückwärts', () => {
    const { times, clock } = run(30, (ms) => -100 + (Math.round(ms * 60 / 1000) % 2 ? 8 : -8))
    expect(Math.abs(clock.offsetMs + 100)).toBeLessThan(1)
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThan(15)
  })
  test('folgt einer Soundkarte, die 0,01 % falsch geht: nach 3 Minuten unter 1 ms daneben', () => {
    const { clock } = run(180, (ms) => -100 + ms * 0.0001)
    expect(Math.abs(clock.offsetMs - (-100 + 18))).toBeLessThan(1)
  })
  test('echter Sprung wird sofort übernommen', () => {
    expect(trackOutput({ perfMs: 0, offsetMs: -100 }, 16 - 300, 16).offsetMs).toBe(-300)
  })
  test('mehrfach derselbe Messwert ändert nichts', () => {
    const clock = { perfMs: 50, offsetMs: -100 }
    expect(trackOutput(clock, 50 - 90, 50)).toEqual(clock)
  })
})
