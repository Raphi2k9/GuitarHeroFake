// Erzeugt ein Testlied: 40 s, 120 BPM, Klick auf jedem Schlag, Noten genau auf den Klicks.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SECONDS = 40
const BEAT_MS = 500
const TICKS = 192 // pro Schlag
const RATE = 44100
const BEATS = (SECONDS * 1000) / BEAT_MS
const FIRST = 4
const PHRASES = [8, 32] // Star Power: je 4 Schläge ab hier

function wav() {
  const samples = RATE * SECONDS
  const buffer = Buffer.alloc(44 + samples * 2)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + samples * 2, 4)
  buffer.write('WAVEfmt ', 8)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20) // PCM
  buffer.writeUInt16LE(1, 22) // mono
  buffer.writeUInt32LE(RATE, 24)
  buffer.writeUInt32LE(RATE * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(samples * 2, 40)
  for (let beat = 0; beat < BEATS; beat++) {
    const start = (beat * BEAT_MS * RATE) / 1000
    const pitch = beat % 4 === 0 ? 1760 : 880
    for (let i = 0; i < RATE * 0.05; i++) {
      const value = Math.cos((2 * Math.PI * pitch * i) / RATE) * Math.exp(-i / (RATE * 0.01))
      buffer.writeInt16LE(Math.round(value * 20000), 44 + (start + i) * 2)
    }
  }
  return buffer
}

/** Muster über 8 Schläge: 3 einzelne, Hammer-on, Akkord, gehalten (2 Schläge), Akkord. */
function guitar(lanes) {
  const lines = []
  for (let beat = FIRST; beat < BEATS; beat++) {
    const note = (lane, length = 0) => lines.push(`${beat * TICKS} = N ${lane % lanes} ${length}`)
    const step = beat % 8
    if (step < 3) note(step)
    else if (step === 3) { note(1); lines.push(`${beat * TICKS} = N 5 0`) } // 5 macht aus Anschlag einen Hammer-on
    else if (step === 4 || step === 7) { note(0); note(lanes - 1) }
    else if (step === 5) note(2, TICKS * 1.5)
  }
  return lines
}

function drums(lanes) {
  const lines = []
  for (let beat = FIRST; beat < BEATS; beat++) {
    if (beat % 2 === 0) lines.push(`${beat * TICKS} = N 0 0`)
    lines.push(`${beat * TICKS} = N ${1 + (beat % lanes)} 0`)
  }
  return lines
}

function chart() {
  const section = (name, lines) => `[${name}]\n{\n${lines.map((line) => `  ${line}\n`).join('')}}\n`
  const byTick = (a, b) => parseInt(a) - parseInt(b)
  const phrases = PHRASES.map((beat) => `${beat * TICKS} = S 2 ${4 * TICKS}`)
  const tracks = [['Easy', 3], ['Medium', 4], ['Hard', 5], ['Expert', 5]].flatMap(([difficulty, lanes]) => [
    section(`${difficulty}Single`, [...guitar(lanes), ...phrases].sort(byTick)),
    section(`${difficulty}DoubleRhythm`, [...guitar(lanes), ...phrases].sort(byTick)),
    section(`${difficulty}Drums`, [...drums(Math.min(lanes, 4)), ...phrases].sort(byTick)),
  ])
  return [
    section('Song', ['Name = "Metronom"', 'Artist = "GuitarHeroFake"', `Resolution = ${TICKS}`]),
    section('SyncTrack', ['0 = TS 4', '0 = B 120000']),
    section('Events', [0, 16, 32, 48].map((beat, i) => `${beat * TICKS} = E "section Teil ${i + 1}"`)),
    ...tracks,
  ].join('')
}

export function makeTestSong(dir) {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'song.wav'), wav())
  writeFileSync(join(dir, 'notes.chart'), chart())
  writeFileSync(join(dir, 'song.ini'), [
    '[song]', 'name = Metronom', 'artist = GuitarHeroFake', 'charter = make-test-song',
    `song_length = ${SECONDS * 1000}`, 'preview_start_time = 0', '',
  ].join('\n'))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fileURLToPath(new URL('../test-songs/metronom/', import.meta.url))
  makeTestSong(dir)
  console.log(`Testlied erzeugt: ${dir}`)
}
