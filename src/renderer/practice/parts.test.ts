import { expect, test } from 'vitest'
import type { Chart, Note, Track } from '../../shared/types'
import { cutTrack, partsOf } from './parts'

const chart = (other: Partial<Chart>): Chart => ({ songId: 'a', durationMs: 40_000, beats: [], sections: [], tracks: [], ...other })
const beats = Array.from({ length: 72 }, (_, i) => ({ timeMs: i * 500, measureStart: i % 4 === 0 }))

test('Abschnitte reichen bis zum nächsten, der erste beginnt am Liedanfang', () => {
  expect(partsOf(chart({ beats, sections: [{ timeMs: 900, name: 'Intro' }, { timeMs: 9000, name: 'Solo' }] }), 'Takt')).toEqual([
    { name: 'Intro', startMs: 0, endMs: 9000 }, { name: 'Solo', startMs: 9000, endMs: 40_000 },
  ])
})

test('ohne Abschnitte Stücke zu je 8 Takten, ohne Takte das ganze Lied', () => {
  expect(partsOf(chart({ beats }), 'Takt')).toEqual([
    { name: 'Takt 1–8', startMs: 0, endMs: 16_000 }, { name: 'Takt 9–16', startMs: 16_000, endMs: 32_000 },
    { name: 'Takt 17–18', startMs: 32_000, endMs: 40_000 },
  ])
  expect(partsOf(chart({}), 'Takt')).toEqual([{ name: 'Takt 1', startMs: 0, endMs: 40_000 }])
})

test('schneidet Noten auf den Bereich zu und kürzt gehaltene am Ende', () => {
  const note = (timeMs: number, durationMs = 0): Note => ({ timeMs, durationMs, durationBeats: durationMs / 500, lanes: [0], kind: 'strum', starPhrase: 0 })
  const track: Track = { instrument: 'guitar', difficulty: 'easy', notes: [note(999), note(1000), note(1500, 1000), note(2000)], starPhrases: [{ startMs: 0, endMs: 3000 }] }
  const cut = cutTrack(track, 1000, 2000)
  expect(cut.notes).toMatchObject([{ timeMs: 1000, starPhrase: null }, { timeMs: 1500, durationMs: 500, durationBeats: 1 }])
  expect(cut.starPhrases).toEqual([])
})
