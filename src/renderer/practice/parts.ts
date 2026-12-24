// Abschnitte zum Üben: reine Funktionen, alle Zeiten in Millisekunden.
import type { Chart, Track } from '../../shared/types'

const MEASURES = 8

export interface Part { name: string; startMs: number; endMs: number }

/** Abschnitte des Lieds, ohne Abschnitte gleich lange Stücke zu je 8 Takten. */
export function partsOf({ sections, beats, durationMs }: Chart, barsLabel: string): Part[] {
  const starts = sections.length > 0
    ? sections.map(({ name, timeMs }) => ({ name, startMs: timeMs }))
    : beats.filter(({ measureStart }) => measureStart).flatMap(({ timeMs }, i, { length }) =>
      i % MEASURES === 0 ? [{ name: `${barsLabel} ${i + 1}–${Math.min(i + MEASURES, length)}`, startMs: timeMs }] : [])
  if (starts.length === 0) starts.push({ name: `${barsLabel} 1`, startMs: 0 })
  starts[0]!.startMs = 0 // sonst ließe sich ein Auftakt nicht üben
  return starts
    .map((start, i) => ({ ...start, endMs: starts[i + 1]?.startMs ?? Math.max(durationMs, start.startMs) }))
    .filter(({ startMs, endMs }) => endMs > startMs)
}

/** Nur die Noten zwischen Start und Ende. Star Power gibt es beim Üben nicht. */
export function cutTrack(track: Track, startMs: number, endMs: number): Track {
  const notes = track.notes.filter(({ timeMs }) => timeMs >= startMs && timeMs < endMs).map((note) => {
    const durationMs = Math.min(note.durationMs, endMs - note.timeMs)
    const durationBeats = note.durationMs > 0 ? note.durationBeats * durationMs / note.durationMs : note.durationBeats
    return { ...note, durationMs, durationBeats, starPhrase: null }
  })
  return { ...track, notes, starPhrases: [] }
}
