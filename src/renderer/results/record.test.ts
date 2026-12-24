import { expect, test, vi } from 'vitest'
import { DEFAULT_SETTINGS, type GameResult, type HighScore } from '../../shared/types'
import { saveResult } from './record'

const stored: HighScore[] = []
vi.stubGlobal('window', {
  api: {
    getScores: async () => [...stored].sort((a, b) => b.score - a.score),
    addScore: async (score: HighScore) => { stored.push(score) },
    getSettings: async () => DEFAULT_SETTINGS,
  },
})
const choice = { songId: 'a', instrument: 'guitar', difficulty: 'easy' } as const
const result = (score: number): GameResult => ({ score, stars: 1, hits: 1, misses: 0, maxCombo: 1, accuracy: 1, fullCombo: true })

test('trägt jedes Ergebnis einmal ein und erkennt neue Rekorde', async () => {
  const first = result(100)
  const [a, b] = await Promise.all([saveResult({ ...choice, result: first }), saveResult({ ...choice, result: first })])
  expect(a).toBe(b)
  expect(a).toMatchObject({ isNew: true, own: { score: 100, playerName: DEFAULT_SETTINGS.playerName } })
  expect((await saveResult({ ...choice, result: result(100) })).isNew).toBe(false)
  expect((await saveResult({ ...choice, result: result(101) })).isNew).toBe(true)
  // eigene Liste je Schwierigkeit
  expect(await saveResult({ ...choice, difficulty: 'hard', result: result(5) })).toMatchObject({ isNew: true, scores: [{ score: 5 }] })
})

test('null Punkte sind kein Rekord', async () => {
  const count = stored.length
  expect(await saveResult({ ...choice, instrument: 'drums', result: result(0) })).toEqual({ scores: [], own: null, isNew: false })
  expect(stored).toHaveLength(count)
})
