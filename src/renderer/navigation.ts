import type { Difficulty, GameResult, Instrument } from '../shared/types'

export interface SongChoice { songId: string; instrument: Instrument; difficulty: Difficulty }

/** Alle Screens und die Parameter, die sie beim Öffnen bekommen. */
export interface Routes {
  title: undefined
  songs: undefined
  /** startAtPerfMs: Online beginnt das Lied zu dieser performance.now()-Zeit. */
  game: SongChoice & { startAtPerfMs?: number }
  results: SongChoice & { result: GameResult }
  settings: undefined
  calibration: undefined
  practice: undefined
  online: undefined
  lobby: undefined
}
export type ScreenName = keyof Routes
export type Navigate = <K extends ScreenName>(
  screen: K, ...params: Routes[K] extends undefined ? [] : [Routes[K]]
) => void
export interface ScreenProps<K extends ScreenName> { params: Routes[K]; navigate: Navigate }
