import { useEffect, useState } from 'react'
import { GAME_MODES, MAX_NAME_LENGTH, ROOM_CODE_LENGTH, type ClientMessage, type GameMode } from '../../shared/protocol'
import type { Settings } from '../../shared/types'
import { t } from '../i18n'
import type { ScreenProps } from '../navigation'
import { net, problemText, type NetProblem } from '../net'
import { Button } from '../ui/Button'
import { messageOf } from '../ui/errors'
import { Panel } from '../ui/Panel'
import { Select } from '../ui/Select'
import { TextField } from '../ui/TextField'
import { showToast } from '../ui/Toast'
import './lobby.css'

const cleanCode = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH)

export function Online({ navigate }: ScreenProps<'online'>) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [mode, setMode] = useState<GameMode>('duel')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<NetProblem | null>(null)

  useEffect(() => {
    net.close() // wer hierher zurückkommt, hat seinen Raum verlassen
    window.api.getSettings().then(setSettings, (error: unknown) => showToast(messageOf(error), 'error'))
    const fail = (next: NetProblem | null) => { setBusy(false); setProblem(next) }
    const stops = [
      net.on('room', () => navigate('lobby')),
      net.on('error', (message) => fail(message.code)),
      net.onStatus((status, reason) => { if (status === 'disconnected') fail(reason) }),
    ]
    return () => {
      stops.forEach((stop) => stop())
      if (!net.room) net.close()
    }
  }, [])

  if (!settings) return <main className="screen" />
  const enter = (message: ClientMessage) => {
    if (busy) return
    setProblem(null)
    setBusy(true)
    window.api.saveSettings(settings).catch((error: unknown) => showToast(messageOf(error), 'error'))
    // Scheitert die Verbindung, meldet onStatus den Grund.
    net.connect(settings.serverUrl, settings.playerName).then(() => net.send(message), () => {})
  }
  const complete = code.length === ROOM_CODE_LENGTH
  return (
    <main className="screen online">
      <header>
        <h1>{t('common.online')}</h1>
        <Button onClick={() => navigate('title')}>{t('common.back')}</Button>
      </header>
      {settings.serverUrl ? (
        <>
          <TextField
            label={t('lobby.name')} value={settings.playerName} maxLength={MAX_NAME_LENGTH}
            onChange={(playerName) => setSettings({ ...settings, playerName })}
          />
          <div className="ways">
            <Panel title={t('lobby.create')}>
              <Select
                label={t('lobby.mode')} value={mode} onChange={setMode}
                options={GAME_MODES.map((value) => ({ value, label: t(`lobby.${value}`) }))}
              />
              <Button primary aria-disabled={busy} onClick={() => enter({ type: 'createRoom', mode })}>{t('lobby.create')}</Button>
            </Panel>
            <Panel title={t('lobby.join')}>
              <form onSubmit={(event) => { event.preventDefault(); if (complete) enter({ type: 'joinRoom', code }) }}>
                <TextField label={t('lobby.code')} className="code" value={code} onChange={(text) => setCode(cleanCode(text))} />
                <Button type="submit" aria-disabled={busy || !complete}>{t('lobby.join')}</Button>
              </form>
            </Panel>
          </div>
          <p role="status">{busy && t('lobby.connecting')}</p>
          <p role="alert" className="error">{problem && problemText(problem)}</p>
        </>
      ) : (
        <>
          <p>{t('lobby.noServer')}</p>
          <Button primary onClick={() => navigate('settings')}>{t('common.settings')}</Button>
        </>
      )}
    </main>
  )
}
