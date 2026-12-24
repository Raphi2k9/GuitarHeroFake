import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { GAME_MODES, type ClientMessage, type OnlineSong } from '../../shared/protocol'
import { DIFFICULTIES, INSTRUMENTS, type Difficulty, type Instrument, type SongMeta } from '../../shared/types'
import { getLanguage, t } from '../i18n'
import type { ScreenProps } from '../navigation'
import { net, problemText } from '../net'
import { startReason } from '../net/startReason'
import { formatDuration, lastChoice, resolveLoadout, sortSongs, type Loadout } from '../songs/library'
import { SongPicker } from '../songs/SongPicker'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { messageOf } from '../ui/errors'
import { Panel } from '../ui/Panel'
import { Select } from '../ui/Select'
import { showToast } from '../ui/Toast'
import './lobby.css'

const subscribe = (changed: () => void) => {
  const stops = [net.on('room', changed), net.onStatus(changed)]
  return () => stops.forEach((stop) => stop())
}
const showError = (error: unknown) => showToast(messageOf(error), 'error')

export function Lobby({ navigate }: ScreenProps<'lobby'>) {
  const room = useSyncExternalStore(subscribe, () => net.room)
  const [songs, setSongs] = useState<SongMeta[] | null>(null)
  const [choosing, setChoosing] = useState(false)
  const me = room?.players.find(({ id }) => id === net.playerId)
  const isHost = !!room && room.hostId === net.playerId
  const wasHost = useRef(isHost)

  useEffect(() => {
    if (!net.room) navigate('online')
    window.api.listSongs().then(setSongs, (error: unknown) => { showError(error); setSongs([]) })
    /** Lied und eigene Auswahl zu Beginn der Runde. */
    const choice = () => {
      const { instrument, difficulty } = net.room!.players.find(({ id }) => id === net.playerId)!
      return { songId: net.room!.song!.songId, instrument, difficulty }
    }
    const load = async () => {
      const { songId, instrument, difficulty } = choice()
      const { tracks } = await window.api.loadChart(songId)
      if (!tracks.some((track) => track.instrument === instrument && track.difficulty === difficulty)) throw new Error(t('game.noTrack'))
      net.send({ type: 'loaded' })
    }
    const stops = [
      net.on('load', () => {
        setChoosing(false)
        load().catch((error: unknown) => showToast(`${t('lobby.loadError')} ${messageOf(error)}`, 'error'))
      }),
      net.on('startAt', ({ serverMs }) => navigate('game', { ...choice(), startAtPerfMs: net.serverToPerf(serverMs) })),
      net.on('error', ({ code }) => showToast(problemText(code), 'error')),
      net.onStatus((_status, problem) => {
        if (!problem) return
        showToast(problemText(problem), 'error')
        navigate('online')
      }),
    ]
    return () => stops.forEach((stop) => stop())
  }, [])

  const local = songs?.find(({ id }) => id === room?.song?.songId)
  useEffect(() => { // Der Server vergisst die Angabe bei jeder Liedwahl.
    if (songs && me && !!local !== me.hasSong) net.send({ type: 'songStatus', has: !!local })
  }, [songs, local, me?.hasSong, room?.song])
  useEffect(() => {
    if (isHost && !wasHost.current) showToast(t('lobby.nowHost'))
    wasHost.current = isHost
  }, [isHost])

  if (!room || !me) return <main className="screen" />
  const { mode, song, rules, phase } = room
  const inLobby = phase === 'lobby'
  const send = (message: ClientMessage) => { if (inLobby) net.send(message) }
  const rescan = () => {
    setSongs(null)
    window.api.rescanSongs().then(setSongs, (error: unknown) => { showError(error); setSongs([]) })
  }
  const copy = () => navigator.clipboard.writeText(room.code)
    .then(() => showToast(t('lobby.copied')), () => showToast(`${t('lobby.copyFailed')} ${room.code}`, 'error'))

  // Ohne das Lied weiß dieser PC nicht, welche Noten es gibt, dann ist alles wählbar.
  const has = (instrument: Instrument, difficulty?: Difficulty) =>
    !local || !!(difficulty ? local.available[instrument]?.includes(difficulty) : local.available[instrument])
  const fit = (wanted: Loadout) => (local ? resolveLoadout(local, wanted) : wanted)
  const mine: Loadout = { instrument: me.instrument, difficulty: me.difficulty }
  // Im Duell bestimmt der Host beides, bei Teams nur die Schwierigkeit, in der Band jeder für sich.
  const choose = (wanted: Partial<Loadout>, ownRules: boolean) => {
    if (ownRules) send({ type: 'setLoadout', team: me.team, ...(mode === 'band' ? fit({ ...mine, ...wanted }) : { ...mine, ...wanted }) })
    else send({ type: 'setRules', ...(mode === 'duel' ? fit({ ...rules, ...wanted }) : wanted) })
  }
  const instrumentSelect = (value: Instrument, ownRules: boolean) => (
    <Select
      label={t('songs.instrument')} value={value} onChange={(instrument) => choose({ instrument }, ownRules)}
      options={INSTRUMENTS.map((name) =>
        ({ value: name, label: t(`songs.${name}`), disabled: !has(name, mode === 'teams' ? me.difficulty : undefined) }))}
    />
  )
  const difficultySelect = (value: Difficulty, ownRules: boolean) => (
    <Select
      label={t('songs.difficulty')} value={value} onChange={(difficulty) => choose({ difficulty }, ownRules)}
      options={DIFFICULTIES.map((name) =>
        ({ value: name, label: t(`songs.${name}`), disabled: !(mode === 'teams' ? INSTRUMENTS.some((other) => has(other, name)) : has(mine.instrument, name)) }))}
    />
  )
  const ruleTexts = [mode === 'duel' && t(`songs.${rules.instrument}`), mode !== 'band' && t(`songs.${rules.difficulty}`)].filter(Boolean)

  const reason = startReason(room)
  const notReadyBecause = !song ? problemText('NO_SONG')
    : songs && !local ? t('lobby.youMissSong')
      : !has(me.instrument, me.difficulty) ? t('lobby.noNotes') : null
  const canReady = inLobby && !!songs && (me.ready || !notReadyBecause)

  return (
    <main className="screen lobby">
      <header>
        <h1 aria-label={`${t('lobby.code')} ${[...room.code].join(' ')}`}>{room.code}</h1>
        <Button onClick={() => void copy()}>{t('lobby.copy')}</Button>
        <Button onClick={() => navigate('online')}>{t('lobby.leave')}</Button>
      </header>
      <Panel title={t('lobby.players')}>
        <ul className="players">
          {room.players.map((player) => (
            <li key={player.id}>
              <span>
                <b>{player.name}</b>
                {player.id === me.id && <span className="muted"> ({t('lobby.you')})</span>}
                {player.id === room.hostId && <span className="host">{t('lobby.host')}</span>}
              </span>
              {mode === 'teams' && <span>{t(`lobby.team${player.team}`)}</span>}
              <span>{t(`songs.${player.instrument}`)}</span>
              <span>{t(`songs.${player.difficulty}`)}</span>
              {song && !player.hasSong
                ? <span className="error">{t('lobby.songMissing')}</span>
                : <span className={player.ready ? 'is-ready' : 'muted'}>{t(player.ready ? 'lobby.ready' : 'lobby.notReady')}</span>}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title={t('lobby.song')}>
        <div className="song">
          {song ? <SongLine song={song} /> : <p className="muted">{t('lobby.noSong')}</p>}
          {isHost && (
            <Button aria-disabled={!inLobby || !songs?.length} onClick={() => { if (inLobby && songs?.length) setChoosing(true) }}>
              {t('lobby.chooseSong')}
            </Button>
          )}
        </div>
        {song && songs && !local && (
          <>
            <p className="error">{t('lobby.youMissSong')}</p>
            <Button onClick={() => void window.api.openSongsFolder().catch(showError)}>{t('songs.openFolder')}</Button>
            <Button onClick={rescan}>{t('songs.rescan')}</Button>
          </>
        )}
        {!songs && <p role="status">{t('songs.reading')}</p>}
        {isHost && songs?.length === 0 && <p>{t('lobby.noSongs')}</p>}
        {isHost && (
          <div className="choices">
            <Select
              label={t('lobby.mode')} value={mode} onChange={(next) => send({ type: 'setMode', mode: next })}
              options={GAME_MODES.map((value) => ({ value, label: t(`lobby.${value}`) }))}
            />
            {mode === 'duel' && instrumentSelect(rules.instrument, false)}
            {mode !== 'band' && difficultySelect(rules.difficulty, false)}
          </div>
        )}
      </Panel>
      <Panel title={t('lobby.setup')}>
        {!isHost && <p className="muted">{t(`lobby.${mode}`)}</p>}
        {!isHost && ruleTexts.length > 0 && <p className="muted">{t('lobby.rules')} {ruleTexts.join(', ')}</p>}
        {mode !== 'duel' && (
          <div className="choices">
            {instrumentSelect(me.instrument, true)}
            {mode === 'band' && difficultySelect(me.difficulty, true)}
            {mode === 'teams' && (
              <Select
                label={t('lobby.team')} value={`${me.team}`}
                onChange={(team) => send({ type: 'setLoadout', ...mine, team: team === '0' ? 0 : 1 })}
                options={(['0', '1'] as const).map((value) => ({ value, label: t(`lobby.team${value}`) }))}
              />
            )}
          </div>
        )}
        <Button
          primary={!me.ready} aria-disabled={!canReady}
          onClick={() => { if (canReady) send({ type: 'setReady', ready: !me.ready }) }}
        >
          {t(me.ready ? 'lobby.imNotReady' : 'lobby.imReady')}
        </Button>
        {!me.ready && song && local && notReadyBecause && <p className="error">{notReadyBecause}</p>}
        {isHost && (
          <Button primary={me.ready} aria-disabled={!inLobby || !!reason} onClick={() => { if (!reason) send({ type: 'start' }) }}>
            {t('lobby.start')}
          </Button>
        )}
        <p role="status">
          {phase === 'loading' ? t('lobby.loading') : phase === 'playing' ? t('lobby.playing') : reason ?? (isHost ? '' : t('lobby.waitForHost'))}
        </p>
      </Panel>
      {choosing && songs && inLobby && (
        <SongDialog
          songs={songs} currentId={song?.songId ?? lastChoice.songId} onClose={() => setChoosing(false)}
          onChoose={({ id, title, artist, durationMs }) => {
            lastChoice.songId = id
            setChoosing(false)
            send({ type: 'selectSong', songId: id, title, artist, durationMs })
          }}
        />
      )}
    </main>
  )
}

function SongLine({ song }: { song: OnlineSong }) {
  return (
    <p>
      <b>{song.title}</b><br />
      <span className="muted">{song.artist || t('songs.unknownArtist')} · {formatDuration(song.durationMs)}</span>
    </p>
  )
}

function SongDialog({ songs, currentId, onChoose, onClose }: {
  songs: SongMeta[]; currentId: string | null; onChoose: (song: SongMeta) => void; onClose: () => void
}) {
  const [songId, setSongId] = useState(currentId)
  const song = songs.find(({ id }) => id === songId) ?? sortSongs(songs, lastChoice.sort, getLanguage())[0]!
  return (
    <Dialog title={t('lobby.chooseSong')} onClose={onClose}>
      {/* Sonst öffnet derselbe Tastendruck den Dialog gleich wieder: Der Fokus liegt dann schon auf „Lied wählen“. */}
      <div
        className="picker"
        onKeyDown={(event) => { if (event.key === 'Enter' && (event.target as Element).role === 'listbox') event.preventDefault() }}
      >
        <SongPicker songs={songs} selectedId={song.id} onSelect={({ id }) => setSongId(id)} onActivate={onChoose} />
      </div>
      <div className="actions">
        <Button primary onClick={() => onChoose(song)}>{t('lobby.takeSong')}</Button>
        <Button onClick={onClose}>{t('common.back')}</Button>
      </div>
    </Dialog>
  )
}
