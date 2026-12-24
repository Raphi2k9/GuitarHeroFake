import type { Difficulty, GameResult, Instrument } from '../shared/types'
import type { GameMode } from '../shared/protocol'
import type { MatchResults } from './match'

export interface SongChoice { songId: string; instrument: Instrument; difficulty: Difficulty }

/** Alle Screens und die Parameter, die sie beim Öffnen bekommen. */
export interface Routes {
  title: undefined
  songs: undefined
  game: SongChoice
  results: SongChoice & { result: GameResult }
  settings: undefined
  calibration: undefined
  practice: undefined
  online: undefined
  lobby: undefined
  match: SongChoice
  /** own: null, wenn der Server die Runde ohne diesen PC beendet hat. */
  matchResults: SongChoice & { mode: GameMode; results: MatchResults; own: GameResult | null }
}
export type ScreenName = keyof Routes
export type Navigate = <K extends ScreenName>(
  screen: K, ...params: Routes[K] extends undefined ? [] : [Routes[K]]
) => void
export interface ScreenProps<K extends ScreenName> { params: Routes[K]; navigate: Navigate }
