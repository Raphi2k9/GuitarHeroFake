// Stub ohne Speichern auf der Festplatte, wird in #16 ersetzt.
import type { HighScore } from '../shared/types'

const scores: HighScore[] = []

export async function getScores(songId: string): Promise<HighScore[]> {
  return scores.filter((score) => score.songId === songId)
}
export async function addScore(score: HighScore): Promise<void> { scores.push(score) }
