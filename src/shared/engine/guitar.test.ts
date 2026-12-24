import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { noteFlags, noteTypes, parseChartFile } from 'scan-chart'
import { expect, test } from 'vitest'
import { makeTestSong } from '../../../scripts/make-test-song.mjs'
import { DIFFICULTIES, NOTE_HELD, NOTE_HIT, NOTE_MISSED, NOTE_PENDING } from '../types.ts'
import type { Chart, Difficulty, Engine, EngineEvent, GameInput, InputAction, Note, Track } from '../types.ts'
import { createEngine } from './index.ts'
import { basePoints, multiplierFor, STAR_THRESHOLDS, starsFor } from './scoring.ts'

const BEAT_MS = 500
const chart: Chart = { songId: 'test', durationMs: 0, beats: [], sections: [], tracks: [] }

function note(timeMs: number, lanes: number[], kind: Note['kind'] = 'strum', beats = 0): Note {
  return { timeMs, lanes, kind, durationBeats: beats, durationMs: beats * BEAT_MS, starPhrase: null }
}
const trackOf = (notes: Note[]): Track => ({ instrument: 'guitar', difficulty: 'expert', notes, starPhrases: [] })
const start = (...notes: Note[]) => createEngine(trackOf(notes), chart)

const press = (timeMs: number, ...lanes: number[]): GameInput[] =>
  lanes.map((lane) => ({ action: `fret${lane}` as InputAction, down: true, timeMs }))
const release = (timeMs: number, ...lanes: number[]): GameInput[] =>
  press(timeMs, ...lanes).map((input) => ({ ...input, down: false }))
const strum = (timeMs: number): GameInput[] =>
  [{ action: 'strum', down: true, timeMs }, { action: 'strum', down: false, timeMs: timeMs + 5 }]

function play(engine: Engine, untilMs: number, ...inputs: GameInput[][]): EngineEvent[] {
  inputs.flat().forEach((input) => engine.input(input))
  return engine.update(untilMs)
}
const states = (engine: Engine) => [...engine.noteStates]
const types = (events: EngineEvent[]) => events.map((event) => event.type)

// --- Treffen ---

test.each([[929, false], [930, true], [1070, true], [1071, false]])('Anschlag bei %i ms trifft Note bei 1000 ms: %s', (timeMs, hit) => {
  const engine = start(note(1000, [2]))
  play(engine, 2000, press(500, 2), strum(timeMs))
  expect(states(engine)).toEqual([hit ? NOTE_HIT : NOTE_MISSED])
})

test.each<[string, number[], number[], boolean]>([
  ['Einzelnote', [2], [2], true],
  ['Einzelnote, tiefere Bünde liegen', [2], [0, 1, 2], true],
  ['Einzelnote, höherer Bund liegt', [2], [2, 3], false],
  ['Einzelnote ohne Bund', [2], [], false],
  ['Akkord', [1, 3], [1, 3], true],
  ['Akkord mit zusätzlichem tieferen Bund', [1, 3], [0, 1, 3], false],
  ['Akkord unvollständig', [1, 3], [3], false],
  ['Leersaite', [], [], true],
  ['Leersaite mit Bund', [], [0], false],
])('Griff: %s', (_name, lanes, frets, hit) => {
  const engine = start(note(1000, lanes))
  play(engine, 2000, press(500, ...frets), strum(1000))
  expect(engine.state.hits).toBe(hit ? 1 : 0)
})

test('Anschlagnote ohne Anschlag wird verpasst', () => {
  const engine = start(note(1000, [2]))
  expect(play(engine, 2000, press(1000, 2))).toEqual([{ type: 'miss', noteIndex: 0, timeMs: 1070 }])
})

test('Hammer-on braucht bei Combo > 0 keinen Anschlag, bei Combo 0 schon', () => {
  const withCombo = start(note(1000, [0]), note(1500, [1], 'hopo'))
  play(withCombo, 2000, press(900, 0), strum(1000), press(1480, 1))
  expect(states(withCombo)).toEqual([NOTE_HIT, NOTE_HIT])

  const withoutCombo = start(note(1000, [0]), note(1500, [1], 'hopo'))
  play(withoutCombo, 2000, press(1480, 1))
  expect(states(withoutCombo)).toEqual([NOTE_MISSED, NOTE_MISSED])
})

test('Loslassen auf einen tieferen Bund (Pull-off) trifft auch', () => {
  const engine = start(note(1000, [1]), note(1500, [0], 'hopo'))
  play(engine, 2000, press(900, 0, 1), strum(1000), release(1500, 1))
  expect(engine.state.hits).toBe(2)
})

test('Tap braucht nie einen Anschlag', () => {
  const engine = start(note(1000, [3], 'tap'))
  expect(play(engine, 2000, press(990, 3))).toEqual([{ type: 'hit', noteIndex: 0, timeMs: 990 }])
})

test('liegt der Griff schon vor dem Fenster, trifft er erst zum Zeitpunkt der Note', () => {
  const engine = start(note(1000, [3], 'tap'), note(1200, [3], 'tap'))
  expect(play(engine, 2000, press(500, 3))).toEqual([
    { type: 'hit', noteIndex: 0, timeMs: 1000 }, { type: 'hit', noteIndex: 1, timeMs: 1200 },
  ])
})

test('Hammer-on und Tap dürfen angeschlagen werden', () => {
  const engine = start(note(1000, [1], 'hopo'), note(1500, [2], 'tap'))
  const events = play(engine, 2000, press(500, 1), strum(980), press(1400, 2), strum(1480))
  expect(events).toEqual([{ type: 'hit', noteIndex: 0, timeMs: 980 }, { type: 'hit', noteIndex: 1, timeMs: 1480 }])
})

test.each([[50, true], [51, false]])('Anschlag %i ms vor dem passenden Griff zählt: %s', (gapMs, hit) => {
  const engine = start(note(1000, [2]))
  const events = play(engine, 2000, strum(1000), press(1000 + gapMs, 2))
  expect(types(events)).toEqual(hit ? ['hit'] : ['overstrum', 'miss'])
})

test('der Anschlag muss im Fenster liegen, der späte Griff nicht', () => {
  const engine = start(note(1000, [2]))
  expect(play(engine, 2000, strum(1060), press(1090, 2))).toEqual([{ type: 'hit', noteIndex: 0, timeMs: 1090 }])
})

test('Anschlag kurz vor einem automatisch getroffenen Tap wird nicht bestraft', () => {
  const engine = start(note(1000, [2], 'tap'))
  expect(types(play(engine, 2000, strum(920), press(960, 2)))).toEqual(['hit'])
})

test.each([[50, true], [51, false]])('Anschlag %i ms nach einem automatischen Hammer-on bleibt straffrei: %s', (gapMs, free) => {
  const engine = start(note(1000, [0]), note(1500, [1], 'hopo'))
  const events = play(engine, 2000, press(900, 0), strum(1000), press(1490, 1), strum(1490 + gapMs))
  expect(types(events)).toEqual(free ? ['hit', 'hit'] : ['hit', 'hit', 'overstrum'])
  expect(engine.state.combo).toBe(free ? 2 : 0)
})

test('die früheste offene Note im Fenster gilt zuerst', () => {
  const engine = start(note(1000, [0]), note(1060, [0]))
  play(engine, 1030, press(500, 0), strum(1030))
  expect(states(engine)).toEqual([NOTE_HIT, NOTE_PENDING])
})

test('passt erst eine spätere Note, sind die übersprungenen verfehlt', () => {
  const strummed = start(note(1000, [0]), note(1050, [1]))
  play(strummed, 1040, press(500, 1), strum(1040))
  expect(states(strummed)).toEqual([NOTE_MISSED, NOTE_HIT])
  expect(strummed.state.combo).toBe(1)

  const tapped = start(note(1000, [0], 'tap'), note(1050, [1], 'tap'))
  play(tapped, 1060, press(1050, 1))
  expect(states(tapped)).toEqual([NOTE_MISSED, NOTE_HIT])
})

test('ein Fingerwechsel zieht keinen späteren Tap vor', () => {
  const engine = start(note(1000, [2]), note(1060, [0], 'tap'))
  const events = play(engine, 2000, press(500, 0, 1), release(990, 1), press(998, 2), strum(1000), release(1060, 2))
  expect(types(events)).toEqual(['hit', 'hit'])
})

test('nach einer übersprungenen Note braucht ein Hammer-on wieder einen Anschlag', () => {
  const engine = start(note(500, [0]), note(1000, [0]), note(1060, [1], 'hopo'))
  play(engine, 2000, press(400, 0), strum(500), press(1060, 1))
  expect(states(engine)).toEqual([NOTE_HIT, NOTE_MISSED, NOTE_MISSED])
})

test('ein Tap mit gleichem Griff trifft, sobald die Anschlagnote davor verpasst ist', () => {
  const engine = start(note(1000, [0]), note(1060, [0], 'tap'))
  expect(play(engine, 2000, press(500, 0))).toEqual([
    { type: 'miss', noteIndex: 0, timeMs: 1070 }, { type: 'hit', noteIndex: 1, timeMs: 1070 },
  ])
})

test('Anschlag ohne Note in Reichweite ist sofort ein Fehlanschlag', () => {
  const engine = start(note(1000, [0]))
  expect(play(engine, 500, strum(499))).toEqual([{ type: 'overstrum', timeMs: 499 }])
})

test('Fehlanschlag: Combo 0, laufende gehaltene Noten enden', () => {
  const engine = start(note(1000, [0], 'strum', 4))
  const events = play(engine, 1500, press(900, 0), strum(1000), strum(1500))
  expect(events).toEqual([
    { type: 'hit', noteIndex: 0, timeMs: 1000 }, { type: 'overstrum', timeMs: 1500 }, { type: 'sustainEnd', timeMs: 1500 },
  ])
  expect(engine.state).toMatchObject({ combo: 0, maxCombo: 1, score: 50 + 25 })
  expect(states(engine)).toEqual([NOTE_HIT])
})

test('verpasste Note setzt die Combo auf 0', () => {
  const engine = start(note(1000, [0]), note(1500, [0]))
  play(engine, 1400, press(900, 0), strum(1000))
  expect(engine.state.combo).toBe(1)
  engine.update(2000)
  expect(engine.state).toMatchObject({ combo: 0, maxCombo: 1, hits: 1, misses: 1 })
})

// --- Punkte ---

test('50 Punkte pro Spur, ein Akkord erhöht die Combo um 1', () => {
  const engine = start(note(1000, [0, 2, 4]))
  play(engine, 2000, press(900, 0, 2, 4), strum(1000))
  expect(engine.state).toMatchObject({ score: 150, combo: 1 })
})

test('Leersaite zählt wie eine Spur', () => {
  const engine = start(note(1000, []))
  play(engine, 2000, strum(1000))
  expect(engine.state.score).toBe(50)
})

test('gehaltene Noten: 25 pro Schlag und Spur, anteilig und schon während des Haltens', () => {
  const engine = start(note(1000, [0, 1], 'strum', 4))
  play(engine, 1500, press(900, 0, 1), strum(1000))
  expect(engine.state.score).toBe(100 + 50)
  expect(states(engine)).toEqual([NOTE_HELD])
  expect(engine.update(9000)).toEqual([{ type: 'sustainEnd', timeMs: 3000 }])
  expect(engine.state.score).toBe(100 + 200)
  expect(states(engine)).toEqual([NOTE_HIT])
})

test('zu früh getroffen gibt keine zusätzlichen Haltepunkte', () => {
  const engine = start(note(1000, [0], 'strum', 4))
  play(engine, 9000, press(900, 0), strum(950))
  expect(engine.state.score).toBe(50 + 100)
})

test('Loslassen beendet die gehaltene Note, bricht aber die Combo nicht', () => {
  const engine = start(note(1000, [0], 'strum', 4))
  const events = play(engine, 9000, press(900, 0), strum(1000), release(1500, 0), press(1600, 0))
  expect(events.at(-1)).toEqual({ type: 'sustainEnd', timeMs: 1500 })
  expect(engine.state).toMatchObject({ score: 50 + 25, combo: 1 })
})

test('Multiplikator: 1× ab 0, 2× ab 10, 3× ab 20, 4× ab 30', () => {
  expect([0, 9, 10, 19, 20, 29, 30, 500].map(multiplierFor)).toEqual([1, 1, 2, 2, 3, 3, 4, 4])
  const notes = Array.from({ length: 10 }, (_, i) => note(1000 + i * 200, [0]))
  const engine = start(...notes)
  play(engine, 5000, press(500, 0), ...notes.map((n) => strum(n.timeMs)))
  expect(engine.state).toMatchObject({ multiplier: 2, score: 9 * 50 + 100 })
})

test('steigt der Multiplikator während einer gehaltenen Note, gilt er erst ab dann', () => {
  const before = Array.from({ length: 8 }, (_, i) => note(1000 + i * 200, [0]))
  const engine = start(...before, note(3000, [0], 'strum', 4), note(4000, [1]))
  play(engine, 9000, press(500, 0), ...before.map((n) => strum(n.timeMs)), strum(3000), press(3900, 1), strum(4000))
  expect(engine.state.score).toBe(9 * 50 + 2 * 25 + 2 * 50 + 2 * 25 * 2)
})

test('Sterne aus Punkte ÷ Grundpunkte', () => {
  expect(basePoints([note(0, [0, 1], 'strum', 2), note(2000, [])])).toBe(100 + 100 + 50)
  expect(STAR_THRESHOLDS).toEqual([0.21, 0.46, 0.77, 1.85, 3.08])
  expect([0.2, 0.21, 0.46, 0.77, 1.85, 3.07, 3.08].map((ratio) => starsFor(ratio, 1))).toEqual([0, 1, 2, 3, 4, 4, 5])
  expect(starsFor(0, 0)).toBe(0)
})

test('starPower bleibt 0', () => {
  const engine = start(note(1000, [0]))
  play(engine, 2000, press(900, 0), strum(1000), [{ action: 'starPower', down: true, timeMs: 1100 }])
  expect(engine.state).toMatchObject({ starPower: 0, starPowerActive: false })
})

// --- Testlied und Bildrate ---

/** Kleinster Ersatz für den Adapter aus #3, reicht nur für das Testlied. */
function testSongTrack(difficulty: Difficulty): Track {
  const dir = mkdtempSync(join(tmpdir(), 'engine-'))
  makeTestSong(dir)
  const song = parseChartFile(new Uint8Array(readFileSync(join(dir, 'notes.chart'))), 'chart')
  rmSync(dir, { recursive: true })
  const { noteEventGroups } = song.trackData.find((t) => t.instrument === 'guitar' && t.difficulty === difficulty)!
  return {
    ...trackOf(noteEventGroups.map((group) => ({
      timeMs: group[0]!.msTime,
      durationMs: group[0]!.msLength,
      durationBeats: group[0]!.msLength / BEAT_MS,
      lanes: group.map((n) => n.type - noteTypes.green).sort(),
      kind: group[0]!.flags & noteFlags.tap ? 'tap' : group[0]!.flags & noteFlags.hopo ? 'hopo' : 'strum',
      starPhrase: null,
    }))),
    difficulty,
  }
}

/** Greift und schlägt jede Note genau zu ihrem Zeitpunkt, Hammer-ons ohne Anschlag. */
function perfectBot(notes: Note[]): GameInput[] {
  return notes.flatMap(({ timeMs, lanes, kind }, i) => [
    ...release(timeMs, ...(notes[i - 1]?.lanes ?? []).filter((lane) => !lanes.includes(lane))),
    ...press(timeMs, ...lanes),
    ...(kind === 'strum' ? strum(timeMs) : []),
  ])
}

/** Spielt wie das echte Spiel: pro Bild erst die Eingaben seit dem letzten Bild, dann update(). */
function run(track: Track, inputs: GameInput[], hz: number, endMs: number) {
  const engine = createEngine(track, chart)
  const events: EngineEvent[] = []
  const everySecond: unknown[] = []
  let sent = 0
  const frame = (timeMs: number) => {
    while (sent < inputs.length && inputs[sent]!.timeMs <= timeMs) engine.input(inputs[sent++]!)
    events.push(...engine.update(timeMs))
  }
  for (let i = 0; (i * 1000) / hz < endMs; i++) {
    frame((i * 1000) / hz)
    if (i % hz === 0) everySecond.push({ ...engine.state })
  }
  frame(endMs)
  return { result: engine.result(), events, everySecond, noteStates: states(engine) }
}

test.each(DIFFICULTIES)('perfekter Bot auf dem Testlied (%s): 100 %% und Full Combo', (difficulty) => {
  const track = testSongTrack(difficulty)
  const { result } = run(track, perfectBot(track.notes), 60, 31000)
  // Mehr als 4 Sterne gibt das Testlied nicht her: 49 Noten reichen mit Multiplikator nur für 2,80× der Grundpunkte.
  expect(result).toEqual({
    score: 9563, stars: 4, hits: 49, misses: 0, maxCombo: 49, accuracy: 1, fullCombo: true,
  })
})

test('perfekter Bot erreicht 5 Sterne, wenn das Testlied zweimal hintereinander läuft', () => {
  const { notes } = testSongTrack('expert')
  const track = trackOf([...notes, ...notes.map((n) => ({ ...n, timeMs: n.timeMs + 30000 }))])
  const { result } = run(track, perfectBot(track.notes), 60, 61000)
  expect(result).toMatchObject({ stars: 5, accuracy: 1, fullCombo: true })
})

/** Dichter Track und ein ungenauer Spieler. Fester Startwert, damit der Test immer gleich läuft. */
function messyGame() {
  let seed = 42
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const pick = <T,>(items: T[]) => items[Math.floor(random() * items.length)]!
  const notes: Note[] = []
  for (let timeMs = 1000; timeMs < 60000; timeMs += pick([60, 90, 125, 250, 500])) {
    notes.push(note(timeMs, pick([[], [0], [1], [2], [3], [4], [0, 1], [1, 3]]), pick(['strum', 'hopo', 'tap']), pick([0, 0, 0.7, 3])))
  }
  const inputs = perfectBot(notes)
    .filter(() => random() > 0.02)
    .map((input) => ({ ...input, timeMs: input.timeMs + (random() - 0.5) * 60 }))
  for (let i = 0; i < 20; i++) inputs.push(...strum(random() * 60000))
  return { track: trackOf(notes), inputs: inputs.sort((a, b) => a.timeMs - b.timeMs) }
}

test('gleiches Ergebnis bei 30, 60 und 144 Hz', () => {
  const { track, inputs } = messyGame()
  const reference = run(track, inputs, 60, 62000)
  // Der Test taugt nur, wenn auch wirklich alles vorkommt.
  expect(new Set(types(reference.events))).toEqual(new Set(['hit', 'miss', 'overstrum', 'sustainEnd']))
  expect(reference.result.hits).toBeGreaterThan(50)
  for (const hz of [30, 144]) expect(run(track, inputs, hz, 62000)).toEqual(reference)
  expect(run(track, inputs, 0.001, 62000).events).toEqual(reference.events)
})

test('Schlagzeug kommt erst mit #11', () => {
  expect(() => createEngine({ ...trackOf([]), instrument: 'drums' }, chart)).toThrow('#11')
})
