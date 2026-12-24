import { join } from 'node:path'
import { app } from 'electron'
import { z } from 'zod'
import { DIFFICULTIES, INSTRUMENTS, type HighScore } from '../shared/types'
import { loadJson, saveJson } from './storage'

const KEEP = 10

const count = z.int().min(0)
const scoresSchema: z.ZodType<HighScore[]> = z.array(z.object({
  songId: z.string(), instrument: z.enum(INSTRUMENTS), difficulty: z.enum(DIFFICULTIES),
  playerName: z.string(), dateIso: z.iso.datetime(),
  score: count, stars: count.max(5), hits: count, misses: count, maxCombo: count,
  accuracy: z.number().min(0).max(1), fullCombo: z.boolean(),
}))

const file = () => join(app.getPath('userData'), 'scores.json')
let scores: Promise<HighScore[]> | null = null

function getAll(): Promise<HighScore[]> {
  scores ??= loadJson(file(), (raw) => scoresSchema.parse(raw)).then(
    (loaded) => loaded ?? [],
    (error: unknown) => { scores = null; throw error }, // sonst würde der nächste Rekord die Datei überschreiben
  )
  return scores
}

/** Alle Rekorde des Lieds, beste zuerst. Bei Gleichstand steht der ältere vorn. */
export async function getScores(songId: string): Promise<HighScore[]> {
  return (await getAll()).filter((score) => score.songId === songId)
}

/** Je Lied, Instrument und Schwierigkeit bleiben die besten 10. */
export async function addScore(added: HighScore): Promise<void> {
  const all = await getAll()
  all.push(scoresSchema.parse([added])[0]!)
  all.sort((a, b) => b.score - a.score || a.dateIso.localeCompare(b.dateIso))
  const sameList = all.filter(({ songId, instrument, difficulty }) =>
    songId === added.songId && instrument === added.instrument && difficulty === added.difficulty)
  for (const dropped of sameList.slice(KEEP)) all.splice(all.indexOf(dropped), 1)
  await saveJson(file(), all)
}
