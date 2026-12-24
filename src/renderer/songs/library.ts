// Suchen, Sortieren und die gemerkte Auswahl. Reine Funktionen, die Anzeige liegt daneben.
import { DIFFICULTIES, INSTRUMENTS, type Difficulty, type Instrument, type SongMeta } from '../../shared/types'

export const SORT_KEYS = ['title', 'artist', 'durationMs'] as const
export type SortKey = (typeof SORT_KEYS)[number]
export interface Loadout { instrument: Instrument; difficulty: Difficulty }

/** Zuletzt gewählt, gilt bis zum Beenden. */
export const lastChoice: Loadout & { songId: string | null; sort: SortKey } = {
  songId: null, instrument: 'guitar', difficulty: 'medium', sort: 'title',
}

export function sortSongs(songs: readonly SongMeta[], key: SortKey, language: string): SongMeta[] {
  const { compare } = new Intl.Collator(language, { numeric: true, sensitivity: 'base' })
  return [...songs].sort((a, b) =>
    (key === 'durationMs' ? a.durationMs - b.durationMs : compare(a[key], b[key])) || compare(a.title, b.title))
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Jedes Wort muss in Titel, Künstler oder Album vorkommen. Groß-/Kleinschreibung und Akzente sind egal. */
export function searchSongs(songs: readonly SongMeta[], query: string): SongMeta[] {
  const words = plain(query).split(/\s+/).filter(Boolean)
  return songs.filter(({ title, artist, album = '' }) => {
    const text = plain(`${title} ${artist} ${album}`)
    return words.every((word) => text.includes(word))
  })
}

/** Was von der Wunschauswahl bei diesem Lied geht: sonst das erste Instrument und die nächstliegende Schwierigkeit. */
export function resolveLoadout({ available }: SongMeta, wanted: Loadout): Loadout {
  const instrument = available[wanted.instrument] ? wanted.instrument : INSTRUMENTS.find((name) => available[name]) ?? wanted.instrument
  const distance = (difficulty: Difficulty) => Math.abs(DIFFICULTIES.indexOf(difficulty) - DIFFICULTIES.indexOf(wanted.difficulty))
  const [difficulty = wanted.difficulty] = [...(available[instrument] ?? [])].sort((a, b) => distance(a) - distance(b))
  return { instrument, difficulty }
}

export function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
