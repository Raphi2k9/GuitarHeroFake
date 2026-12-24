import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { makeTestSong } from '../../../scripts/make-test-song.mjs'
import type { Difficulty, Instrument } from '../../shared/types'
import { toChart, type SongFile } from './index'

// Alle .chart-Dateien: 192 Ticks pro Schlag, ohne eigene Angabe 120 BPM = 500 ms pro Schlag.
const file = (fileName: string, text: string): SongFile => ({ fileName, data: new TextEncoder().encode(text) })
const ini = (...lines: string[]) => file('song.ini', ['[song]', ...lines].join('\n'))
function chartFile(sections: Record<string, string[]>, song: string[] = []): SongFile {
  const all = { Song: ['Resolution = 192', ...song], ...sections }
  return file('notes.chart', Object.entries(all).map(([name, lines]) => `[${name}]\n{\n${lines.join('\n')}\n}\n`).join(''))
}
function track(files: SongFile[], instrument: Instrument = 'guitar', difficulty: Difficulty = 'expert') {
  return toChart(files, 'id').tracks.find((t) => t.instrument === instrument && t.difficulty === difficulty)!
}

test('Akkord, Leersaite, Hammer-on und Tap', () => {
  const { notes } = track([chartFile({
    ExpertSingle: ['0 = N 4 0', '0 = N 0 0', '192 = N 7 0', '384 = N 1 0', '384 = N 5 0', '576 = N 2 0', '576 = N 6 0'],
  })])
  expect(notes).toEqual([
    { timeMs: 0, durationMs: 0, durationBeats: 0, lanes: [0, 4], kind: 'strum', starPhrase: null },
    { timeMs: 500, durationMs: 0, durationBeats: 0, lanes: [], kind: 'strum', starPhrase: null },
    { timeMs: 1000, durationMs: 0, durationBeats: 0, lanes: [1], kind: 'hopo', starPhrase: null },
    { timeMs: 1500, durationMs: 0, durationBeats: 0, lanes: [2], kind: 'tap', starPhrase: null },
  ])
})

test('gehaltene Note über einen Tempowechsel', () => {
  const chart = toChart([chartFile({
    SyncTrack: ['0 = TS 4', '0 = B 120000', '192 = B 60000'],
    ExpertSingle: ['0 = N 0 384'],
  })], 'id')
  expect(chart.tracks[0]!.notes[0]).toMatchObject({ durationMs: 500 + 1000, durationBeats: 2 })
  expect(chart.durationMs).toBe(1500)
  expect(chart.beats.map((beat) => beat.timeMs)).toEqual([0, 500, 1500])
})

test('Star Power: Start gehört dazu, Ende nicht', () => {
  const { notes, starPhrases } = track([chartFile({
    ExpertSingle: ['0 = N 0 0', '192 = S 2 192', '192 = N 0 0', '383 = N 1 0', '384 = N 0 0', '576 = S 2 192', '576 = N 0 0'],
  })])
  expect(starPhrases).toEqual([{ startMs: 500, endMs: 1000 }, { startMs: 1500, endMs: 2000 }])
  expect(notes.map((note) => note.starPhrase)).toEqual([null, 0, 0, null, 1])
})

test('7/8-Takt, danach Wechsel auf 4/4', () => {
  const { beats } = toChart([chartFile({
    SyncTrack: ['0 = TS 7 3', '0 = B 120000', '1344 = TS 4'], // 1344 = zwei Takte 7/8
    ExpertSingle: ['2112 = N 0 0'],
  })], 'id')
  expect(beats.slice(0, 3).map((beat) => beat.timeMs)).toEqual([0, 250, 500])
  expect(beats.filter((beat) => beat.measureStart).map((beat) => beat.timeMs)).toEqual([0, 1750, 3500, 5500])
  expect(beats).toHaveLength(14 + 5)
})

test('Schlagzeug: Kick + Pad gleichzeitig, doppelte Pads einmal, Double Kick entfällt', () => {
  const { notes } = track([chartFile({
    ExpertDrums: ['0 = N 0 0', '0 = N 1 96', '0 = N 1 0', '192 = N 32 0', '384 = N 2 0', '384 = N 3 0', '384 = N 4 0'],
  })], 'drums')
  expect(notes.map((note) => [note.timeMs, note.lanes, note.durationMs])).toEqual([
    [0, [0], 0], [0, [1], 0], [1000, [2], 0], [1000, [3], 0], [1000, [4], 0],
  ])
})

// Clone-Hero-Wiki zu delay: "Positive numbers will make the chart start later"
// https://wiki.clonehero.net/books/guides-and-tutorials/page/songini-guide
test('delay: positiv = später, gilt für alle Zeiten, delay vor Offset', () => {
  const sections = {
    Events: ['192 = E "section Refrain"'],
    ExpertSingle: ['192 = S 2 192', '192 = N 0 192'],
  }
  const chart = toChart([chartFile(sections), ini('delay = 300')], 'id')
  expect(chart.tracks[0]!.notes[0]).toMatchObject({ timeMs: 800, durationMs: 500 })
  expect(chart.tracks[0]!.starPhrases).toEqual([{ startMs: 800, endMs: 1300 }])
  expect(chart.sections).toEqual([{ timeMs: 800, name: 'Refrain' }])
  expect(chart.beats.map((beat) => beat.timeMs)).toEqual([300, 800, 1300])
  expect(chart.durationMs).toBe(1300)

  const withOffset = chartFile(sections, ['Offset = 0.1']) // Sekunden
  const start = (...files: SongFile[]) => track(files).notes[0]!.timeMs
  expect(start(chartFile(sections), ini('delay = -300'))).toBe(200)
  expect(start(withOffset)).toBe(600)
  expect(start(withOffset, ini('name = Test'))).toBe(600)
  expect(start(withOffset, ini('delay = 300'))).toBe(800)
})

test('Rhythmus: rhythm vor guitarcoop vor bass, leere Spuren zählen nicht', () => {
  const bass = { ExpertDoubleBass: ['0 = N 2 0'] }
  const coop = { ExpertDoubleGuitar: ['0 = N 1 0'], ...bass }
  const lanes = (sections: Record<string, string[]>) => track([chartFile(sections)], 'rhythm').notes[0]!.lanes
  expect(lanes({ ExpertDoubleRhythm: ['0 = N 0 0'], ...coop })).toEqual([0])
  expect(lanes({ ExpertDoubleRhythm: [], ...coop })).toEqual([1])
  expect(lanes(bass)).toEqual([2])
})

type MidiEvent = [tick: number, ...bytes: number[]]
function midi(...tracks: MidiEvent[][]): Uint8Array {
  const uint32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
  const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0))
  const chunks = tracks.flatMap((events) => {
    let last = 0
    const bytes = [...events, [events.at(-1)![0], 0xff, 0x2f, 0] as MidiEvent].flatMap(([tick, ...data]) => {
      const delta = tick - last
      last = tick
      return [(delta >> 7) | 128, delta & 127, ...data]
    })
    return [...ascii('MTrk'), ...uint32(bytes.length), ...bytes]
  })
  return Uint8Array.from([...ascii('MThd'), ...uint32(6), 0, 1, 0, tracks.length, 480 >> 8, 480 & 255, ...chunks])
}
const trackName = (name: string): MidiEvent => [0, 0xff, 3, name.length, ...[...name].map((c) => c.charCodeAt(0))]
const on = (tick: number, note: number): MidiEvent => [tick, 0x90, note, 100]
const off = (tick: number, note: number): MidiEvent => [tick, 0x80, note, 0]

// 480 Ticks pro Schlag, 100 BPM = 600 ms pro Schlag
const notesMid: SongFile = {
  fileName: 'notes.mid',
  data: midi(
    [trackName('Tempo'), [0, 0xff, 0x51, 3, 0x09, 0x27, 0xc0], [0, 0xff, 0x58, 4, 3, 2, 24, 8]],
    [
      trackName('PART GUITAR'),
      on(0, 96), on(0, 98), off(60, 96), off(60, 98), // Akkord grün + gelb
      on(480, 116), on(480, 97), off(960, 97), off(960, 116), // rot, einen Schlag gehalten, Star Power
      on(1080, 98), on(1080, 101), off(1140, 98), off(1140, 101), // gelb, als Hammer-on markiert
    ],
    [trackName('PART DRUMS'), on(960, 95), off(1020, 95), on(1440, 96), on(1440, 97), off(1500, 96), off(1500, 97)],
  ),
}

test('.mid mit und ohne song.ini', () => {
  for (const files of [[notesMid], [notesMid, ini('name = Test')]]) {
    expect(track(files)).toEqual({
      instrument: 'guitar', difficulty: 'expert', starPhrases: [{ startMs: 600, endMs: 1200 }],
      notes: [
        { timeMs: 0, durationMs: 0, durationBeats: 0, lanes: [0, 2], kind: 'strum', starPhrase: null },
        { timeMs: 600, durationMs: 600, durationBeats: 1, lanes: [1], kind: 'strum', starPhrase: 0 },
        { timeMs: 1350, durationMs: 0, durationBeats: 0, lanes: [2], kind: 'hopo', starPhrase: null },
      ],
    })
    expect(track(files, 'drums').notes.map((note) => [note.timeMs, note.lanes])).toEqual([[1800, [0]], [1800, [1]]])
    expect(toChart(files, 'id').beats).toEqual([
      { timeMs: 0, measureStart: true }, { timeMs: 600, measureStart: false },
      { timeMs: 1200, measureStart: false }, { timeMs: 1800, measureStart: true },
    ])
  }
})

test('Werte aus song.ini wirken: hopo_frequency', () => {
  const kinds = (...files: SongFile[]) => track([
    { fileName: 'notes.mid', data: midi([trackName('Tempo')], [trackName('PART GUITAR'), on(0, 96), off(60, 96), on(240, 97), off(300, 97)]) },
    ...files,
  ]).notes.map((note) => note.kind)
  expect(kinds()).toEqual(['strum', 'strum'])
  expect(kinds(ini('hopo_frequency = 250'))).toEqual(['strum', 'hopo'])
})

test('kaputte, leere oder fehlende Datei → verständlicher Fehler', () => {
  const note = { ExpertSingle: ['0 = N 0 0', '19200 = N 0 0'] }
  const load = (...files: SongFile[]) => () => toChart(files, 'id')
  expect(load(ini('name = Test'))).toThrow('fehlt notes.chart oder notes.mid')
  expect(load(file('notes.chart', ''))).toThrow('notes.chart ist beschädigt oder leer')
  expect(load(file('notes.chart', 'kein Lied'))).toThrow('notes.chart ist beschädigt oder leer')
  expect(load(file('notes.mid', ''))).toThrow('notes.mid ist beschädigt oder leer')
  expect(load({ fileName: 'notes.mid', data: notesMid.data.slice(0, 60) })).toThrow(/^notes\.mid /)
  expect(load(chartFile({ ExpertSingle: [], ExpertKeyboard: ['0 = N 0 0'] }))).toThrow('keine Noten')
  // Schlagabstand 0 darf keine Endlosschleife werden
  expect(load(chartFile({ SyncTrack: ['0 = TS 4 9999'], ...note }))).toThrow('ungültige Takt- oder Tempoangaben')
  expect(load(chartFile({ ExpertSingle: [`${'9'.repeat(400)} = N 0 0`] }))).toThrow('ungültige Zeitangaben')
})

test('Testlied: alle Instrumente und Schwierigkeiten, Dauer und Schläge', () => {
  const dir = mkdtempSync(join(tmpdir(), 'testlied-'))
  try {
    makeTestSong(dir)
    const durationMs = Number(/song_length = (\d+)/.exec(readFileSync(join(dir, 'song.ini'), 'utf8'))![1])
    const chart = toChart(readdirSync(dir).map((fileName) => ({ fileName, data: readFileSync(join(dir, fileName)) })), 'abc')
    expect(chart).toMatchObject({ songId: 'abc', durationMs })
    expect(chart.tracks).toHaveLength(12)
    expect(chart.sections).toHaveLength(4)
    expect(chart.beats).toHaveLength(durationMs / 500 + 1) // 120 BPM, der letzte Schlag liegt genau auf dem Ende
    expect(chart.tracks.every((t) => t.notes.every((note) => note.timeMs % 500 === 0))).toBe(true)
  } finally {
    rmSync(dir, { recursive: true })
  }
})
