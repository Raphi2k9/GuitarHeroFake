import { expect, test } from 'vitest'
import type { SongMeta } from '../../shared/types'
import { formatDuration, resolveLoadout, searchSongs, sortSongs } from './library'

const song = (title: string, artist = '', durationMs = 0, available: SongMeta['available'] = { guitar: ['easy'] }): SongMeta =>
  ({ id: title, title, artist, durationMs, previewStartMs: 0, stems: [], available })
const titles = (songs: SongMeta[]) => songs.map(({ title }) => title)

test('sortiert nach Titel, Künstler und Länge, Umlaute und Zahlen wie erwartet', () => {
  const songs = [song('Song 10', 'B', 3), song('Äpfel', 'C', 2), song('song 2', 'B', 9), song('Zoo', 'A', 2)]
  expect(titles(sortSongs(songs, 'title', 'de'))).toEqual(['Äpfel', 'song 2', 'Song 10', 'Zoo'])
  expect(titles(sortSongs(songs, 'artist', 'de'))).toEqual(['Zoo', 'song 2', 'Song 10', 'Äpfel'])
  expect(titles(sortSongs(songs, 'durationMs', 'de'))).toEqual(['Äpfel', 'Zoo', 'Song 10', 'song 2'])
})

test('sucht jedes Wort in Titel und Künstler, ohne Akzente und Groß-/Kleinschreibung', () => {
  const songs = [song('Déjà Vu', 'Motörhead'), song('Vulkan', 'Nena')]
  expect(titles(searchSongs(songs, 'motor DEJA'))).toEqual(['Déjà Vu'])
  expect(titles(searchSongs(songs, 'vu'))).toHaveLength(2)
  expect(searchSongs(songs, '  ')).toHaveLength(2)
  expect(searchSongs(songs, 'nena deja')).toEqual([])
})

test('nimmt die Wunschauswahl oder das Nächstliegende', () => {
  const only = song('a', '', 0, { rhythm: ['easy', 'expert'], drums: ['hard'] })
  expect(resolveLoadout(only, { instrument: 'drums', difficulty: 'hard' })).toEqual({ instrument: 'drums', difficulty: 'hard' })
  expect(resolveLoadout(only, { instrument: 'guitar', difficulty: 'hard' })).toEqual({ instrument: 'rhythm', difficulty: 'expert' })
  expect(resolveLoadout(only, { instrument: 'rhythm', difficulty: 'medium' })).toEqual({ instrument: 'rhythm', difficulty: 'easy' })
})

test('Länge als Minuten und Sekunden', () => {
  expect(formatDuration(0)).toBe('0:00')
  expect(formatDuration(65_400)).toBe('1:05')
  expect(formatDuration(59_900)).toBe('1:00')
})
