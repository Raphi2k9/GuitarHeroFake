import { useEffect, useState } from 'react'
import type { HighScore, SongMeta } from '../../shared/types'
import { getLanguage, t } from '../i18n'
import type { ScreenProps } from '../navigation'
import { sameList } from '../results/record'
import { lastChoice, resolveLoadout, sortSongs, type Loadout } from '../songs/library'
import { LoadoutPicker } from '../songs/LoadoutPicker'
import { Cover, SongPicker } from '../songs/SongPicker'
import { Button } from '../ui/Button'
import { messageOf } from '../ui/errors'
import { Panel } from '../ui/Panel'
import { Stars } from '../ui/Stars'
import { showToast } from '../ui/Toast'

const showError = (error: unknown) => showToast(`${t('songs.failed')} ${messageOf(error)}`, 'error')

export function Songs({ navigate }: ScreenProps<'songs'>) {
  const [songs, setSongs] = useState<SongMeta[] | null>(null)
  const [songId, setSongId] = useState(lastChoice.songId)
  const [scores, setScores] = useState<HighScore[]>([])
  const [wanted, setWanted] = useState<Loadout>(lastChoice)

  useEffect(() => {
    window.api.listSongs().then(setSongs, (error: unknown) => { showError(error); setSongs([]) })
  }, [])

  const rescan = async () => {
    setSongs(null)
    try {
      const found = await window.api.rescanSongs()
      setSongs(found)
      showToast(`${t('songs.rescanned')} ${found.length}`)
    } catch (error) {
      showError(error)
      setSongs([])
    }
  }
  // Das gemerkte Lied kann inzwischen fehlen.
  const song = songs && (songs.find(({ id }) => id === songId) ?? sortSongs(songs, lastChoice.sort, getLanguage())[0])
  const loadout = song && resolveLoadout(song, wanted)
  const shownId = song?.id
  const best = shownId && loadout && scores.find((score) => score.songId === shownId && sameList({ songId: shownId, ...loadout })(score))
  useEffect(() => { if (shownId) window.api.getScores(shownId).then(setScores, showError) }, [shownId])

  const select = ({ id }: SongMeta) => { lastChoice.songId = id; setSongId(id) }
  const choose = (next: Loadout) => { Object.assign(lastChoice, next); setWanted(next) }
  const play = (chosen: SongMeta) => {
    lastChoice.songId = chosen.id
    navigate('game', { songId: chosen.id, ...resolveLoadout(chosen, wanted) })
  }
  return (
    <main className="screen songs">
      <header>
        <h1>{t('common.songs')}</h1>
        <Button onClick={() => void window.api.openSongsFolder().catch(showError)}>{t('songs.openFolder')}</Button>
        <Button onClick={() => void rescan()} aria-disabled={!songs}>{t('songs.rescan')}</Button>
        <Button onClick={() => navigate('title')}>{t('common.back')}</Button>
      </header>
      {!songs && <p role="status">{t('songs.reading')}</p>}
      {songs?.length === 0 && (
        <div>
          <h2>{t('songs.empty')}</h2>
          <ol className="how-to">{['step1', 'step2', 'step3'].map((step) => <li key={step}>{t(`songs.${step}`)}</li>)}</ol>
        </div>
      )}
      {songs && song && loadout && (
        <>
          <SongPicker songs={songs} selectedId={song.id} onSelect={select} onActivate={play} />
          <Panel>
            <Cover song={song} />
            <div>
              <h2>{song.title}</h2>
              <p>{song.artist || t('songs.unknownArtist')}</p>
              {song.album && <p className="muted">{song.album}</p>}
              {song.charter && <p className="muted">{t('songs.charter')} {song.charter}</p>}
            </div>
            <LoadoutPicker song={song} value={loadout} onChange={choose} />
            {best && (
              <p>{t('results.best')}: <b>{best.score.toLocaleString(getLanguage())}</b> <Stars count={best.stars} /></p>
            )}
            <Button primary onClick={() => play(song)}>{t('songs.play')}</Button>
          </Panel>
        </>
      )}
    </main>
  )
}
