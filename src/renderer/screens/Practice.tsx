import { useEffect, useMemo, useState } from 'react'
import type { Chart, SongMeta } from '../../shared/types'
import { GameView } from '../game/GameView'
import { getLanguage, t } from '../i18n'
import type { ScreenProps } from '../navigation'
import { cutTrack, partsOf } from '../practice/parts'
import '../practice/practice.css'
import { lastChoice, resolveLoadout, sortSongs, type Loadout } from '../songs/library'
import { LoadoutPicker } from '../songs/LoadoutPicker'
import { SongPicker } from '../songs/SongPicker'
import { Button } from '../ui/Button'
import { messageOf } from '../ui/errors'
import { Panel } from '../ui/Panel'
import { Select } from '../ui/Select'
import { Slider } from '../ui/Slider'
import { showToast } from '../ui/Toast'

const showError = (error: unknown) => showToast(`${t('practice.failed')} ${messageOf(error)}`, 'error')
/** Beim Blättern durch die Liste nicht jedes Lied einlesen. */
const DWELL_MS = 200

interface Range { startMs: number; endMs: number; rate: number }

export function Practice({ navigate }: ScreenProps<'practice'>) {
  const [songs, setSongs] = useState<SongMeta[] | null>(null)
  const [songId, setSongId] = useState(lastChoice.songId)
  const [wanted, setWanted] = useState<Loadout>(lastChoice)
  const [chart, setChart] = useState<Chart | null>(null)
  const [range, setRange] = useState({ from: 0, to: 0 })
  const [tempo, setTempo] = useState(100)
  const [playing, setPlaying] = useState<Range | null>(null)
  const [rounds, setRounds] = useState({ count: 0, last: 0, best: 0 })

  const song = songs && (songs.find(({ id }) => id === songId) ?? sortSongs(songs, lastChoice.sort, getLanguage())[0])
  const shownId = song?.id
  useEffect(() => {
    window.api.listSongs().then(setSongs, (error: unknown) => { showError(error); setSongs([]) })
  }, [])
  useEffect(() => {
    if (!shownId) return
    let left = false
    setChart(null)
    setRange({ from: 0, to: 0 })
    const timer = setTimeout(() => {
      window.api.loadChart(shownId).then((loaded) => { if (!left) setChart(loaded) }, (error: unknown) => { if (!left) showError(error) })
    }, DWELL_MS)
    return () => { left = true; clearTimeout(timer) }
  }, [shownId])
  const parts = useMemo(() => (chart ? partsOf(chart, t('practice.bars')) : []), [chart])

  if (!songs) return <main className="screen" />
  const loadout = song && resolveLoadout(song, wanted)
  if (playing && song && loadout) {
    const percent = (accuracy: number) => `${Math.floor(accuracy * 100)} %`
    return (
      <GameView
        choice={{ songId: song.id, ...loadout }} practice={playing} onQuit={() => setPlaying(null)}
        onEnd={({ accuracy }) => setRounds(({ count, best }) => ({ count: count + 1, last: accuracy, best: Math.max(best, accuracy) }))}
      >
        <dl className="practice-score">
          <dt>{t('practice.round')}</dt><dd>{rounds.count + 1}</dd>
          <dt>{t('practice.last')}</dt><dd>{rounds.count ? percent(rounds.last) : '–'}</dd>
          <dt>{t('practice.best')}</dt><dd>{rounds.count ? percent(rounds.best) : '–'}</dd>
        </dl>
      </GameView>
    )
  }

  const track = chart?.tracks.find((other) => other.instrument === loadout?.instrument && other.difficulty === loadout.difficulty)
  const [first, last] = [parts[range.from], parts[range.to]]
  const hasNotes = !!track && !!first && !!last && cutTrack(track, first.startMs, last.endMs).notes.length > 0
  const start = () => {
    if (!hasNotes) return
    setRounds({ count: 0, last: 0, best: 0 })
    setPlaying({ startMs: first.startMs, endMs: last.endMs, rate: tempo / 100 })
  }
  const options = (isDisabled: (index: number) => boolean) =>
    parts.map(({ name }, i) => ({ value: String(i), label: name, disabled: isDisabled(i) }))
  return (
    <main className="screen songs">
      <header>
        <h1>{t('common.practice')}</h1>
        <Button onClick={() => navigate('title')}>{t('common.back')}</Button>
      </header>
      {song && loadout ? (
        <>
          <SongPicker songs={songs} selectedId={song.id} onSelect={({ id }) => { lastChoice.songId = id; setSongId(id) }} onActivate={start} />
          <Panel title={song.title}>
            <LoadoutPicker song={song} value={loadout} onChange={(next) => { Object.assign(lastChoice, next); setWanted(next) }} />
            {chart ? (
              <>
                <Select
                  label={t('practice.from')} value={String(range.from)} options={options(() => false)}
                  onChange={(value) => setRange(({ to }) => ({ from: Number(value), to: Math.max(Number(value), to) }))}
                />
                <Select
                  label={t('practice.to')} value={String(range.to)} options={options((i) => i < range.from)}
                  onChange={(value) => setRange(({ from }) => ({ from, to: Number(value) }))}
                />
              </>
            ) : <p className="muted">{t('practice.loading')}</p>}
            <Slider label={t('practice.tempo')} value={tempo} min={50} max={100} step={10} format={(value) => `${value} %`} onChange={setTempo} />
            {tempo < 100 && <p className="muted">{t('practice.pitch')}</p>}
            <Button primary aria-disabled={!hasNotes} onClick={start}>{t('practice.start')}</Button>
            <p className="muted">{chart && !hasNotes ? t('practice.noNotes') : t('practice.noRecords')}</p>
          </Panel>
        </>
      ) : <p>{t('songs.empty')}</p>}
    </main>
  )
}
