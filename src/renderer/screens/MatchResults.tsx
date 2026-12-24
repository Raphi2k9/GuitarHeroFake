import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { getLanguage, t } from '../i18n'
import { bandStars, bestPlayers, outcome } from '../match'
import '../match/match.css'
import type { ScreenProps } from '../navigation'
import { net, problemText } from '../net'
import { saveResult, type Record } from '../results/record'
import '../results/results.css'
import { Button } from '../ui/Button'
import { Panel } from '../ui/Panel'
import { Stars } from '../ui/Stars'
import { showToast } from '../ui/Toast'

// Wie nach einem Solo-Lied: Der letzte Anschlag (Enter) soll nicht aus Versehen einen Knopf drücken.
const LOCK_MS = 1000

const subscribe = (changed: () => void) => net.onStatus((_status, problem) => {
  if (problem) showToast(problemText(problem), 'error')
  changed()
})

export function MatchResults({ params, navigate }: ScreenProps<'matchResults'>) {
  const { mode, results, own, ...choice } = params
  const connected = useSyncExternalStore(subscribe, () => net.status === 'connected')
  const [record, setRecord] = useState<Record | null>(null)
  const [title, setTitle] = useState('')
  const [locked, setLocked] = useState(true)
  const rematch = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    // Gespeichert ist schon seit dem Liedende, hier kommt nur die Antwort. Fehler sind dort schon gemeldet.
    if (own) saveResult({ ...choice, result: own }).then(setRecord, () => {})
    window.api.listSongs().then((songs) => setTitle(songs.find(({ id }) => id === choice.songId)?.title ?? ''), console.error)
    const unlock = setTimeout(() => setLocked(false), LOCK_MS)
    return () => clearTimeout(unlock)
  }, [params])
  useEffect(() => { if (!locked) rematch.current?.focus() }, [locked])

  const number = new Intl.NumberFormat(getLanguage())
  const percent = new Intl.NumberFormat(getLanguage(), { style: 'percent', minimumFractionDigits: 1, roundingMode: 'floor' })
  const share = new Intl.NumberFormat(getLanguage(), { style: 'percent' })
  const ending = outcome(results, net.playerId)
  const teams = mode === 'teams'
  const best = teams ? bestPlayers(results) : []
  const bandScore = ending ? null : results.teams[0]!.score
  return (
    <main className="screen match-results">
      <header>
        <h1>{t(ending ? `match.${ending}` : 'common.results')}</h1>
        <p className="muted">{title}</p>
      </header>
      <Panel>
        {bandScore !== null && (
          <div className="band">
            <p><span className="muted">{t('match.band')}</span><br /><span className="result-score">{number.format(bandScore)}</span></p>
            <Stars count={bandStars(results)} />
          </div>
        )}
        {teams && (
          <div className="teams">
            {results.teams.map(({ team, score }) => (
              <p key={team}>
                <b className={`team${team}`}>{t(`lobby.team${team}`)}</b>
                {team === results.winner && <span className="winner"> {t('match.winner')}</span>}<br />
                <span className="result-score">{number.format(score)}</span>
              </p>
            ))}
          </div>
        )}
        <table className="high-scores">
          <thead>
            <tr>
              <th>{t('results.name')}</th>{teams && <th>{t('lobby.team')}</th>}<th>{t('songs.instrument')}</th><th className="number">{t('results.score')}</th>
              {bandScore !== null && <th className="number">{t('match.share')}</th>}
              <th>{t('results.stars')}</th><th className="number">{t('results.accuracy')}</th><th className="number">{t('results.maxCombo')}</th>
            </tr>
          </thead>
          <tbody>
            {results.players.toSorted((a, b) => (teams ? a.team - b.team : 0) || b.score - a.score).map(({ id, name, instrument, difficulty, team, score, result }) => (
              <tr key={id} className={id === net.playerId ? 'own' : ''}>
                <td>
                  {name}{id === net.playerId && ` (${t('match.you')})`}
                  {!teams && team === results.winner && <span className="winner"> {t('match.winner')}</span>}
                </td>
                {teams && <td><span className={`team${team}`}>{t(`lobby.team${team}`)}</span></td>}
                <td>{t(`songs.${instrument}`)}, {t(`songs.${difficulty}`)}</td>
                <td className="number">{number.format(score)}</td>
                {bandScore !== null && <td className="number">{share.format(score / (bandScore || 1))}</td>}
                {result
                  ? (
                    <>
                      <td><Stars count={result.stars} /></td>
                      <td className="number">{percent.format(result.accuracy)}</td>
                      <td className="number">{result.maxCombo}</td>
                    </>
                  )
                  : <td colSpan={3} className="muted">{t('match.left')}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        {best.length > 0 && (
          <p>{t('match.best')} <b>{best.map(({ name, score }) => `${name} (${number.format(score)})`).join(', ')}</b></p>
        )}
        <div className="badges" role="status">
          {record?.isNew && <span>{t('results.newRecord')}</span>}
          {own?.fullCombo && <span>{t('results.fullCombo')}</span>}
        </div>
      </Panel>
      <nav onKeyDown={(event) => { if (event.repeat && event.key === 'Enter') event.preventDefault() }}>
        <Button ref={rematch} primary disabled={locked || !connected} onClick={() => navigate('lobby')}>{t(ending ? 'match.rematch' : 'results.again')}</Button>
        <Button disabled={locked} onClick={() => navigate('online')}>{t('match.leave')}</Button>
      </nav>
    </main>
  )
}
