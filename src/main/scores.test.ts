import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { HighScore } from '../shared/types'

const electron = vi.hoisted(() => ({ dir: '' }))
vi.mock('electron', () => ({ app: { getPath: () => electron.dir } }))

const file = () => join(electron.dir, 'scores.json')
/** Wie ein Neustart: Nur die Datei bleibt. */
async function start() {
  vi.resetModules()
  return import('./scores')
}
const entry = (score: number, other: Partial<HighScore> = {}): HighScore => ({
  songId: 'a', instrument: 'guitar', difficulty: 'easy', playerName: 'Ada', dateIso: '2026-12-24T12:00:00.000Z',
  score, stars: 3, hits: 5, misses: 1, maxCombo: 4, accuracy: 5 / 6, fullCombo: false, ...other,
})
beforeEach(() => {
  electron.dir = mkdtempSync(join(tmpdir(), 'rekorde-'))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(electron.dir, { recursive: true })
})

test('sortiert, behält die besten 10 und überlebt den Neustart', async () => {
  const { addScore } = await start()
  await Promise.all([5, 11, 3, 9, 1, 12, 7, 2, 10, 4, 8, 6].map((score) => addScore(entry(score))))
  expect((await (await start()).getScores('a')).map(({ score }) => score)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3])
})

test('bei Gleichstand bleibt der ältere Rekord vorn', async () => {
  const { addScore, getScores } = await start()
  await addScore(entry(5, { playerName: 'neu', dateIso: '2026-12-24T13:00:00.000Z' }))
  await addScore(entry(5, { playerName: 'alt' }))
  expect((await getScores('a')).map(({ playerName }) => playerName)).toEqual(['alt', 'neu'])
})

test('jedes Lied, Instrument und jede Schwierigkeit hat eigene 10 Plätze', async () => {
  const { addScore, getScores } = await start()
  await addScore(entry(1, { songId: 'b' }))
  await addScore(entry(1, { instrument: 'drums' }))
  await addScore(entry(1, { difficulty: 'expert' }))
  for (let score = 100; score < 112; score++) await addScore(entry(score))
  expect(await getScores('b')).toHaveLength(1)
  expect(await getScores('a')).toHaveLength(12)
  expect((await getScores('a')).filter(({ score }) => score === 1).map(({ instrument, difficulty }) => instrument + difficulty).sort())
    .toEqual(['drumseasy', 'guitarexpert'])
})

test('eine kaputte Datei bleibt als .bak erhalten', async () => {
  const text = JSON.stringify([entry(5), { ...entry(6), stars: 9 }])
  writeFileSync(file(), text)
  const { addScore, getScores } = await start()
  expect(await getScores('a')).toEqual([])
  await addScore(entry(7))
  expect(readFileSync(`${file()}.bak`, 'utf8')).toBe(text)
  expect(await (await start()).getScores('a')).toHaveLength(1)
})

test('ein ungültiger Eintrag wird abgelehnt und verdirbt die Datei nicht', async () => {
  const { addScore, getScores } = await start()
  await expect(addScore(entry(NaN))).rejects.toThrow()
  await addScore(entry(1))
  expect(await getScores('a')).toHaveLength(1)
})
