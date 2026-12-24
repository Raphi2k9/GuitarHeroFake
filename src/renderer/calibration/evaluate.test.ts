import { expect, test } from 'vitest'
import { createEngine } from '../../shared/engine'
import type { Chart, Track } from '../../shared/types'
import { audioOffsetFrom, BEAT_TIMES, evaluateTaps, videoOffsetFrom } from './evaluate'

const wobble = [12, -9, 4, -15, 8, 0, -6, 11, -3, 7]
/** Drückt zu jedem Schlag, `delayMs` verzögert und menschlich ungenau. */
const taps = (delayMs: number) => BEAT_TIMES.map((beat, i) => beat + delayMs + wobble[i % wobble.length]!)

test.each([0, 100, 340, -60])('findet %i ms Verzögerung', (delayMs) => {
  const evaluation = evaluateTaps(taps(delayMs))
  expect(evaluation).toHaveProperty('delayMs')
  expect(Math.abs((evaluation as { delayMs: number }).delayMs - delayMs)).toBeLessThanOrEqual(5)
})

test('Ausreißer, doppelte Drücke und die ersten 4 Schläge ändern nichts', () => {
  const clean = taps(100)
  const messy = [...clean]
  for (const i of [0, 1, 2, 3]) messy[i]! += 200
  messy[7]! += 250
  messy[12]! -= 200
  messy.splice(15, 0, messy[14]! + 90)
  const { delayMs } = evaluateTaps(messy) as { delayMs: number }
  expect(Math.abs(delayMs - 100)).toBeLessThanOrEqual(6)
})

test('zu wenige Schläge und starke Streuung führen zum Wiederholen', () => {
  expect(evaluateTaps([])).toEqual({ problem: 'tooFew' })
  expect(evaluateTaps(taps(0).slice(0, 13))).toEqual({ problem: 'tooFew' })
  expect(evaluateTaps(BEAT_TIMES.map((beat, i) => beat + (i % 2 ? 90 : -90)))).toEqual({ problem: 'tooSpread' })
})

test('Vorzeichen: 100 ms verzögerte Drücke treffen mit dem Ergebnis wieder mittig', () => {
  const { delayMs } = evaluateTaps(taps(100)) as { delayMs: number }
  const audioOffsetMs = audioOffsetFrom(delayMs)
  const notes = [1000, 2000, 3000].map((timeMs) => ({ timeMs, durationMs: 0, durationBeats: 0, lanes: [0], kind: 'strum' as const, starPhrase: null }))
  const track: Track = { instrument: 'guitar', difficulty: 'easy', notes, starPhrases: [] }
  const chart: Chart = { songId: 'a', durationMs: 4000, beats: [], sections: [], tracks: [track] }
  // 60 ms früher und später passen nur dann noch ins Fenster von ±70 ms, wenn die Mitte stimmt.
  for (const early of [-60, 0, 60]) {
    const engine = createEngine(track, chart)
    for (const { timeMs } of notes) {
      const inputMs = timeMs + 100 + early - audioOffsetMs // wie game/index.ts
      engine.input({ action: 'fret0', down: true, timeMs: inputMs - 1 })
      engine.input({ action: 'strum', down: true, timeMs: inputMs })
      engine.update(inputMs)
      engine.input({ action: 'fret0', down: false, timeMs: inputMs + 50 })
    }
    engine.update(4000)
    expect(engine.state.hits, `${early} ms`).toBe(3)
  }
})

test('ein verzögertes Bild läuft voraus, die Grenzen sind ±500 ms', () => {
  expect(videoOffsetFrom(80)).toBe(-80)
  expect(videoOffsetFrom(0)).toBe(0)
  expect(videoOffsetFrom(900)).toBe(-500)
  expect(audioOffsetFrom(900)).toBe(500)
})
