import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { noteFlags, noteTypes, parseChartFile, scanChartFolder } from 'scan-chart'
import { afterAll, expect, test } from 'vitest'
import { DIFFICULTIES, INSTRUMENTS } from '../src/shared/types'
import { makeTestSong } from './make-test-song.mjs'

const dir = mkdtempSync(join(tmpdir(), 'testlied-'))
makeTestSong(dir)
const files = readdirSync(dir).map((fileName) => ({ fileName, data: new Uint8Array(readFileSync(join(dir, fileName))) }))
const chart = parseChartFile(files.find((file) => file.fileName === 'notes.chart')!.data, 'chart')
afterAll(() => rmSync(dir, { recursive: true }))

test('scan-chart hält das Testlied für spielbar', () => {
  const song = scanChartFolder(files)
  expect(song.playable).toBe(true)
  expect(song.name).toBe('Metronom')
  expect(song.notesData?.chartIssues.filter((issue) => issue.noteIssue === 'brokenNote')).toEqual([])
})

test('alle Instrumente und Schwierigkeiten mit je 2 Star-Power-Phrasen', () => {
  for (const instrument of INSTRUMENTS) {
    for (const difficulty of DIFFICULTIES) {
      const track = chart.trackData.find((t) => t.instrument === instrument && t.difficulty === difficulty)
      expect(track?.noteEventGroups.length, `${instrument} ${difficulty}`).toBeGreaterThan(40)
      expect(track?.starPowerSections).toHaveLength(2)
    }
  }
})

test('Gitarre hat Akkorde, Hammer-ons und gehaltene Noten, Schlagzeug Kick und Pad gleichzeitig', () => {
  for (const track of chart.trackData) {
    const groups = track.noteEventGroups
    expect(groups.some((group) => group.length === 2)).toBe(true)
    if (track.instrument === 'drums') {
      expect(groups.some((group) => group.some((n) => n.type === noteTypes.kick) && group.length === 2)).toBe(true)
    } else {
      expect(groups.flat().some((n) => n.flags & noteFlags.hopo)).toBe(true)
      expect(groups.flat().some((n) => n.msLength > 0)).toBe(true)
    }
  }
})

test('jede Note liegt genau auf einem Klick', () => {
  const wav = readFileSync(join(dir, 'song.wav'))
  for (const note of chart.trackData.flatMap((track) => track.noteEventGroups.flat())) {
    const sample = 44 + Math.round((note.msTime * 44100) / 1000) * 2
    expect(wav.readInt16LE(sample)).toBe(20000)     // lautester Punkt = Beginn des Klicks
    expect(wav.readInt16LE(sample - 200)).toBe(0)   // direkt davor Stille
  }
})
