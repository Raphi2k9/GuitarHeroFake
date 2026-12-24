import { readdirSync, readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { makeTestSong } from '../../../scripts/make-test-song.mjs'
import { toChart } from '../../main/chart/index.ts'
import { DIFFICULTIES, NOTE_HIT, NOTE_MISSED, NOTE_PENDING } from '../types.ts'
import type { Chart, Engine, EngineEvent, GameInput, InputAction, Note, Track } from '../types.ts'
import { createEngine } from './index.ts'

const chart: Chart = { songId: 'test', durationMs: 0, beats: [], sections: [], tracks: [] }

const note = (timeMs: number, lane: number): Note =>
  ({ timeMs, lanes: [lane], kind: 'strum', durationMs: 0, durationBeats: 0, starPhrase: null })
const trackOf = (notes: Note[]): Track => ({ instrument: 'drums', difficulty: 'expert', notes, starPhrases: [] })
const start = (...notes: Note[]) => createEngine(trackOf(notes), chart)
const strike = (timeMs: number, lane: number): GameInput => ({ action: `pad${lane}` as InputAction, down: true, timeMs })

function play(engine: Engine, untilMs: number, ...inputs: GameInput[]): EngineEvent[] {
  inputs.forEach((input) => engine.input(input))
  return engine.update(untilMs)
}
const states = (engine: Engine) => [...engine.noteStates]

test.each([[929, false], [930, true], [1070, true], [1071, false]])('Schlag bei %i ms trifft Note bei 1000 ms: %s', (timeMs, hit) => {
  const engine = start(note(1000, 2))
  play(engine, 2000, strike(timeMs, 2))
  expect(states(engine)).toEqual([hit ? NOTE_HIT : NOTE_MISSED])
})

test('die früheste offene Note der Spur gilt zuerst', () => {
  const engine = start(note(1000, 1), note(1060, 1))
  play(engine, 1055, strike(1050, 1))
  expect(states(engine)).toEqual([NOTE_HIT, NOTE_PENDING])
})

test('ein Schlag lässt offene Noten anderer Spuren in Ruhe', () => {
  const engine = start(note(1000, 1), note(1040, 2))
  expect(play(engine, 2000, strike(1030, 2), strike(1050, 1))).toEqual([
    { type: 'hit', noteIndex: 1, timeMs: 1030 }, { type: 'hit', noteIndex: 0, timeMs: 1050 },
  ])
  expect(engine.state.combo).toBe(2)
})

test('Loslassen ist egal', () => {
  const engine = start(note(1000, 1), note(1500, 1))
  play(engine, 2000, strike(1000, 1), { ...strike(1200, 1), down: false }, { ...strike(1500, 1), down: false })
  expect(states(engine)).toEqual([NOTE_HIT, NOTE_MISSED])
})

test('Kick und Pad gleichzeitig sind zwei unabhängige Treffer', () => {
  const both = start(note(1000, 0), note(1000, 3))
  play(both, 2000, strike(1000, 3), strike(1000, 0))
  expect(both.state).toMatchObject({ hits: 2, combo: 2, score: 100 })

  const onlyKick = start(note(1000, 0), note(1000, 3))
  play(onlyKick, 2000, strike(1000, 0))
  expect(states(onlyKick)).toEqual([NOTE_HIT, NOTE_MISSED])
})

test.each([['falsches Pad', 1100, 4], ['zu früh', 1300, 2]])('Schlag ohne passende Note (%s): Combo 0, die Note bleibt offen', (_name, timeMs, lane) => {
  const engine = start(note(1000, 1), note(1400, 2))
  const events = play(engine, 1320, strike(1000, 1), strike(timeMs, lane))
  expect(events.at(-1)).toEqual({ type: 'overstrum', timeMs })
  expect(engine.state).toMatchObject({ combo: 0, maxCombo: 1, score: 50, misses: 0 })
  expect(states(engine)).toEqual([NOTE_HIT, NOTE_PENDING])
})

test('verpasste Note: Combo 0', () => {
  const engine = start(note(1000, 1), note(1500, 1))
  expect(play(engine, 2000, strike(1000, 1)).at(-1)).toEqual({ type: 'miss', noteIndex: 1, timeMs: 1570 })
  expect(engine.state).toMatchObject({ combo: 0, hits: 1, misses: 1 })
})

test('Gitarrentasten zählen beim Schlagzeug nicht', () => {
  const engine = start(note(1000, 1))
  expect(play(engine, 1050, { action: 'strum', down: true, timeMs: 1000 }, { action: 'fret1', down: true, timeMs: 1000 })).toEqual([])
})

/** Pro Bild erst die Eingaben seit dem letzten Bild, dann update(). */
function run(notes: Note[], inputs: GameInput[], hz: number, endMs: number) {
  const engine = start(...notes)
  const events: EngineEvent[] = []
  let sent = 0
  for (let frame = 0; ; frame++) {
    const timeMs = Math.min((frame * 1000) / hz, endMs)
    while (sent < inputs.length && inputs[sent]!.timeMs <= timeMs) engine.input(inputs[sent++]!)
    events.push(...engine.update(timeMs))
    if (timeMs === endMs) return { events, result: engine.result() }
  }
}

// 16tel bei 200 BPM = 75 ms Abstand, also überlappen sich die Fenster benachbarter Noten.
test.each([-30, 0, 30])('Wirbel: 16tel bei 200 BPM auf einem Pad, Spieler liegt %i ms daneben', (offsetMs) => {
  const roll = Array.from({ length: 64 }, (_, i) => note(1000 + i * 75, 1))
  const { result } = run(roll, roll.map((n) => strike(n.timeMs + offsetMs, 1)), 60, 8000)
  expect(result).toMatchObject({ hits: 64, misses: 0, fullCombo: true, accuracy: 1 })
})

test('gleiches Ergebnis bei 30, 60 und 144 Hz', () => {
  const notes = Array.from({ length: 400 }, (_, i) => note(1000 + i * 75, (i * 7) % 5))
  const inputs = notes.filter((_, i) => i % 11 !== 0)
    .map((n, i) => strike(n.timeMs + ((i * 37) % 160) - 80, n.lanes[0]!)).sort((a, b) => a.timeMs - b.timeMs)
  const reference = run(notes, inputs, 60, 32000)
  expect(new Set(reference.events.map((event) => event.type))).toEqual(new Set(['hit', 'miss', 'overstrum']))
  for (const hz of [30, 144]) expect(run(notes, inputs, hz, 32000)).toEqual(reference)
})

test.each(DIFFICULTIES)('perfekter Bot auf dem Testlied (%s): 100 %% und 5 Sterne', (difficulty) => {
  const dir = mkdtempSync(join(tmpdir(), 'drums-'))
  makeTestSong(dir)
  const files = readdirSync(dir).map((fileName) => ({ fileName, data: new Uint8Array(readFileSync(join(dir, fileName))) }))
  rmSync(dir, { recursive: true })
  const { notes } = toChart(files, 'test').tracks.find((t) => t.instrument === 'drums' && t.difficulty === difficulty)!
  const { result } = run(notes, notes.map((n) => strike(n.timeMs, n.lanes[0]!)), 60, 41000)
  expect(result).toMatchObject({ hits: 114, misses: 0, maxCombo: 114, accuracy: 1, fullCombo: true, stars: 5 })
})
