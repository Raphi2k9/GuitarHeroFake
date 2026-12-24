import type { GameResult, HighScore } from '../../shared/types'
import type { SongChoice } from '../navigation'

export interface Record { scores: HighScore[]; own: HighScore | null; isNew: boolean }

export const sameList = ({ instrument, difficulty }: SongChoice) => (score: HighScore): boolean =>
  score.instrument === instrument && score.difficulty === difficulty

const saved = new WeakMap<GameResult, Promise<Record>>()

/** Trägt das Ergebnis genau einmal ein, auch wenn der Screen mehrfach aufgebaut wird. */
export function saveResult({ result, ...choice }: SongChoice & { result: GameResult }): Promise<Record> {
  let record = saved.get(result)
  if (!record) saved.set(result, record = save(choice, result))
  return record
}

async function save(choice: SongChoice, result: GameResult): Promise<Record> {
  const load = async () => (await window.api.getScores(choice.songId)).filter(sameList(choice))
  const before = await load()
  if (result.score === 0) return { scores: before, own: null, isNew: false }
  const { playerName } = await window.api.getSettings()
  const own: HighScore = { ...result, ...choice, playerName, dateIso: new Date().toISOString() }
  await window.api.addScore(own)
  return { scores: await load(), own, isNew: result.score > (before[0]?.score ?? 0) }
}
