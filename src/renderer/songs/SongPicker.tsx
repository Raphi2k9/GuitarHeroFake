import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { SongMeta } from '../../shared/types'
import { getLanguage, t } from '../i18n'
import { List } from '../ui/List'
import { Select } from '../ui/Select'
import { TextField } from '../ui/TextField'
import { formatDuration, lastChoice, searchSongs, SORT_KEYS, sortSongs, type SortKey } from './library'
import { startPreview } from './preview'
import './songs.css'

const Row = memo(({ song, extra }: { song: SongMeta; extra?: ReactNode }) => (
  <div className="song-row">
    <Cover song={song} />
    <span><b>{song.title}</b><span className="muted">{song.artist || t('songs.unknownArtist')}</span></span>
    <span>{extra}</span>
    <span className="muted">{formatDuration(song.durationMs)}</span>
  </div>
))

export function Cover({ song }: { song: SongMeta }) {
  return song.coverUrl ? <img className="cover" src={song.coverUrl} alt="" loading="lazy" /> : <span className="cover" aria-hidden>♪</span>
}

/** Liederliste mit Suche, Sortierung und Hörprobe. `extra` steht in der Zeile vor der Länge. */
export function SongPicker({ songs, selectedId, onSelect, onActivate, extra }: {
  songs: readonly SongMeta[]; selectedId: string | null
  onSelect: (song: SongMeta) => void
  /** Enter oder Doppelklick */
  onActivate?: (song: SongMeta) => void
  extra?: (song: SongMeta) => ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState(lastChoice.sort)
  const language = getLanguage()
  const sorted = useMemo(() => sortSongs(songs, sort, language), [songs, sort, language])
  const shown = useMemo(() => searchSongs(sorted, query), [sorted, query])
  const selected = songs.find(({ id }) => id === selectedId)

  useEffect(() => { box.current?.querySelector<HTMLElement>('[role=listbox]')?.focus() }, [])
  useEffect(() => selected && startPreview(selected), [selected])

  const search = (next: string) => {
    setQuery(next)
    const found = searchSongs(sorted, next)
    if (found[0] && !found.some(({ id }) => id === selectedId)) onSelect(found[0])
  }
  const sortBy = (key: SortKey) => {
    lastChoice.sort = key
    setSort(key)
  }
  return (
    <div ref={box} className="song-picker">
      <div className="song-filter">
        <TextField label={t('songs.search')} type="search" value={query} onChange={search} />
        <Select
          label={t('songs.sort')} value={sort} onChange={sortBy}
          options={SORT_KEYS.map((value) => ({ value, label: t(`songs.${value}`) }))}
        />
      </div>
      {shown.length === 0 && <p className="muted" role="status">{t('songs.nothingFound')}</p>}
      <List
        label={t('common.songs')} items={shown} selectedId={selectedId} onSelect={onSelect} onActivate={onActivate}
        renderItem={(song) => <Row song={song} extra={extra?.(song)} />}
      />
    </div>
  )
}
