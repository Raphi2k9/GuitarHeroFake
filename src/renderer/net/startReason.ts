import { startProblem } from '../../shared/lobby'
import type { PlayerState, RoomState } from '../../shared/protocol'
import { t } from '../i18n'
import { problemText } from './index'

/** Text neben dem Startknopf, mit den Namen, auf die alle warten. null = es kann losgehen. */
export function startReason(room: RoomState): string | null {
  const problem = startProblem(room)
  if (!problem) return null
  const names = (waitingFor: (player: PlayerState) => boolean) => room.players.filter(waitingFor).map(({ name }) => name).join(', ')
  if (problem === 'SONG_MISSING') return `${t('lobby.whoMissesSong')} ${names(({ hasSong }) => !hasSong)}`
  if (problem === 'NOT_READY') return `${t('lobby.whoNotReady')} ${names(({ ready }) => !ready)}`
  return problemText(problem)
}
