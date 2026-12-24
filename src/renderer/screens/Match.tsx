import { useEffect, useMemo, useRef, useState } from 'react'
import type { GameResult } from '../../shared/types'
import { GameView } from '../game/GameView'
import { t } from '../i18n'
import { createMatch } from '../match'
import { Board } from '../match/Board'
import '../match/match.css'
import type { ScreenProps } from '../navigation'
import { net, problemText } from '../net'
import { saveResult } from '../results/record'
import { messageOf } from '../ui/errors'
import { showToast } from '../ui/Toast'

/** Online-Runde vom Laden bis zum gemeinsamen Ergebnis. */
export function Match({ params, navigate }: ScreenProps<'match'>) {
  const [match] = useState(() => createMatch(net))
  const [waiting, setWaiting] = useState<'waitLoad' | 'waitEnd' | null>(null)
  const [offline, setOffline] = useState(false)
  const own = useRef<GameResult>(null)

  useEffect(() => {
    if (!net.room) navigate('online')
    return match.listen({
      onLeave: ({ name }) => showToast(`${name} ${t('match.hasLeft')}`),
      onLost(problem) {
        if (problem) showToast(problemText(problem), 'error')
        if (own.current) navigate('results', { ...params, result: own.current })
        else if (match.started) setOffline(true)
        else navigate('online')
      },
      onError(code) {
        showToast(problemText(code), 'error')
        if (code === 'TIMED_OUT' && !match.started) navigate('lobby')
      },
      onResults: (results) => navigate('matchResults', { ...params, mode: match.mode, results, own: own.current }),
    })
  }, [])

  const online = useMemo(() => ({
    async whenLoaded() {
      setWaiting('waitLoad')
      const startPerfMs = await match.loaded()
      setWaiting(null)
      return startPerfMs
    },
    onFrame: match.update,
    onGiveUp: () => navigate('online'), // verlässt dabei den Raum
  }), [])

  function end(result: GameResult): void {
    if (net.status !== 'connected') return navigate('results', { ...params, result })
    own.current = result
    setWaiting('waitEnd')
    match.finish(result)
    saveResult({ ...params, result }).catch((error: unknown) => showToast(`${t('results.saveError')} ${messageOf(error)}`, 'error'))
  }

  return (
    <GameView choice={params} online={online} onEnd={end} onQuit={() => navigate('lobby')}>
      {offline ? <p className="match-offline">{t('match.offline')}</p> : <Board match={match} />}
      {waiting && <p className="match-waiting" role="status">{t(`match.${waiting}`)}</p>}
    </GameView>
  )
}
