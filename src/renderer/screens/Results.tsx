import { useEffect, useRef, useState } from 'react'
import { getLanguage, t } from '../i18n'
import type { ScreenProps } from '../navigation'
import { saveResult, type Record } from '../results/record'
import '../results/results.css'
import { Button } from '../ui/Button'
import { messageOf } from '../ui/errors'
import { Panel } from '../ui/Panel'
import { Stars } from '../ui/Stars'
import { showToast } from '../ui/Toast'

// Wer am Liedende noch anschlägt (Enter), soll nicht aus Versehen „Nochmal“ drücken.
const LOCK_MS = 1000

export function Results({ params, navigate }: ScreenProps<'results'>) {
  const { result, ...choice } = params
  const [record, setRecord] = useState<Record | null>(null)
  const [title, setTitle] = useState('')
  const [locked, setLocked] = useState(true)
  const again = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    saveResult(params).then(setRecord, (error: unknown) => showToast(`${t('results.saveError')} ${messageOf(error)}`, 'error'))
    window.api.listSongs().then((songs) => setTitle(songs.find(({ id }) => id === choice.songId)?.title ?? ''), console.error)
    const unlock = setTimeout(() => setLocked(false), LOCK_MS)
    return () => clearTimeout(unlock)
  }, [params])
  useEffect(() => { if (!locked) again.current?.focus() }, [locked])

  const number = new Intl.NumberFormat(getLanguage())
  const percent = new Intl.NumberFormat(getLanguage(), { style: 'percent', minimumFractionDigits: 1, roundingMode: 'floor' })
  const date = new Intl.DateTimeFormat(getLanguage(), { dateStyle: 'medium' })
  return (
    <main className="screen results">
      <header>
        <h1>{title || t('common.results')}</h1>
        <p className="muted">{t(`songs.${choice.instrument}`)}, {t(`songs.${choice.difficulty}`)}</p>
      </header>
      <Panel>
        <Stars count={result.stars} />
        <p className="result-score">{number.format(result.score)}</p>
        <div className="badges" role="status">
          {record?.isNew && <span>{t('results.newRecord')}</span>}
          {result.fullCombo && <span>{t('results.fullCombo')}</span>}
        </div>
        <dl>
          <dt>{t('results.accuracy')}</dt><dd>{percent.format(result.accuracy)}</dd>
          <dt>{t('results.hits')}</dt><dd>{result.hits} / {result.hits + result.misses}</dd>
          <dt>{t('results.maxCombo')}</dt><dd>{result.maxCombo}</dd>
        </dl>
      </Panel>
      <Panel title={t('results.highScores')}>
        {record?.scores.length === 0 && <p className="muted">{t('results.noScores')}</p>}
        {record && record.scores.length > 0 && (
          <table className="high-scores">
            <thead>
              <tr>
                <th>{t('results.rank')}</th><th>{t('results.name')}</th><th className="number">{t('results.score')}</th>
                <th>{t('results.stars')}</th><th>{t('results.date')}</th>
              </tr>
            </thead>
            <tbody>
              {record.scores.map((score, i) => (
                <tr key={i} className={score.dateIso === record.own?.dateIso ? 'own' : ''}>
                  <td>{i + 1}</td><td>{score.playerName}</td><td className="number">{number.format(score.score)}</td>
                  <td><Stars count={score.stars} /></td><td>{date.format(new Date(score.dateIso))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <nav onKeyDown={(event) => { if (event.repeat && event.key === 'Enter') event.preventDefault() }}>
        <Button ref={again} primary disabled={locked} onClick={() => navigate('game', choice)}>{t('results.again')}</Button>
        <Button disabled={locked} onClick={() => navigate('songs')}>{t('results.songs')}</Button>
        <Button disabled={locked} onClick={() => navigate('title')}>{t('results.title')}</Button>
      </nav>
    </main>
  )
}
