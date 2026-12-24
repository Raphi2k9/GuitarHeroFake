import { useEffect, useRef, useState } from 'react'
import { MAX_NAME_LENGTH } from '../../shared/protocol'
import type { Settings as Values } from '../../shared/types'
import { createAudioPlayer, type AudioPlayer } from '../audio'
import { setLanguage, t } from '../i18n'
import type { ScreenProps } from '../navigation'
import { KeyBindings } from '../settings/Keys'
import '../settings/settings.css'
import { Button } from '../ui/Button'
import { messageOf } from '../ui/errors'
import { Panel } from '../ui/Panel'
import { Select } from '../ui/Select'
import { Slider } from '../ui/Slider'
import { TextField } from '../ui/TextField'
import { showToast } from '../ui/Toast'

const LANGUAGES = [{ value: 'de', label: 'Deutsch' }, { value: 'en', label: 'English' }] as const
const VOLUMES = ['master', 'music', 'effects'] as const
const percent = (value: number) => `${Math.round(value * 100)} %`

const nameProblem = (name: string) => (name.trim() ? undefined : t('settings.nameMissing'))
const serverProblem = (url: string) => (!url.trim() || (/^wss?:\/\/\S/.test(url.trim()) && URL.canParse(url)) ? undefined : t('settings.serverInvalid'))

/** Speichert nur gültige Eingaben, der Rest bleibt mit Hinweis im Feld stehen. */
function SavedText({ label, saved, problem, onSave, ...props }: {
  label: string; saved: string; problem: (text: string) => string | undefined; onSave: (text: string) => void
  maxLength?: number; placeholder?: string
}) {
  const [text, setText] = useState(saved)
  const change = (next: string) => {
    setText(next)
    if (!problem(next)) onSave(next.trim())
  }
  return <TextField label={label} value={text} error={problem(text)} onChange={change} {...props} />
}

export function Settings({ navigate }: ScreenProps<'settings'>) {
  const [settings, setSettings] = useState<Values | null>(null)
  const audio = useRef<AudioPlayer>(null)

  useEffect(() => {
    window.api.getSettings().then(setSettings, (error: unknown) => showToast(`${t('settings.loadError')} ${messageOf(error)}`, 'error'))
    return () => {
      audio.current?.dispose()
      audio.current = null
    }
  }, [])

  const save = (change: Partial<Values>) => {
    const next = { ...settings!, ...change }
    setSettings(next)
    window.api.saveSettings(next).catch((error: unknown) => showToast(`${t('settings.saveError')} ${messageOf(error)}`, 'error'))
  }
  const changeVolume = (name: (typeof VOLUMES)[number], value: number) => {
    const volume = { ...settings!.volume, [name]: value }
    save({ volume })
    if (name === 'music') return
    audio.current ??= createAudioPlayer()
    audio.current.setVolume(volume)
    audio.current.playEffect('click')
  }
  const chooseDir = async () => {
    const songsDir = await window.api.chooseSongsFolder()
    if (songsDir) save({ songsDir })
  }
  return (
    <main className="screen settings">
      <header>
        <h1>{t('common.settings')}</h1>
        <Button onClick={() => navigate('title')}>{t('common.back')}</Button>
      </header>
      {settings && (
        <>
          <div>
            <Panel title={t('settings.general')}>
              <Select
                label={t('settings.language')} value={settings.language} options={LANGUAGES}
                onChange={(language) => { setLanguage(language); save({ language }) }}
              />
              <SavedText
                label={t('settings.playerName')} saved={settings.playerName} maxLength={MAX_NAME_LENGTH}
                problem={nameProblem} onSave={(playerName) => save({ playerName })}
              />
              <div className="folder">
                <span>{t('settings.songsDir')}</span>
                <p className="muted">{settings.songsDir || t('settings.standardDir')}</p>
                <div className="buttons">
                  <Button onClick={() => void chooseDir()}>{t('settings.chooseDir')}</Button>
                  {settings.songsDir && <Button onClick={() => save({ songsDir: '' })}>{t('settings.useStandardDir')}</Button>}
                </div>
              </div>
            </Panel>
            <Panel title={t('settings.sound')}>
              {VOLUMES.map((name) => (
                <Slider
                  key={name} label={t(`settings.${name}`)} value={settings.volume[name]} min={0} max={1} step={0.05} format={percent}
                  onChange={(value) => changeVolume(name, value)}
                />
              ))}
            </Panel>
            <Panel title={t('settings.play')}>
              <Slider label={t('settings.noteSpeed')} value={settings.noteSpeed} min={1} max={10} onChange={(noteSpeed) => save({ noteSpeed })} />
              <Select
                label={t('settings.reduceEffects')} value={settings.reduceEffects} onChange={(reduceEffects) => save({ reduceEffects })}
                options={(['auto', 'on', 'off'] as const).map((value) => ({ value, label: t(`settings.reduce_${value}`) }))}
              />
              <p className="muted">{t('settings.calibrateHelp')}</p>
              <Button onClick={() => navigate('calibration')}>{t('settings.calibrate')}</Button>
            </Panel>
            <Panel title={t('common.online')}>
              <SavedText
                label={t('settings.server')} saved={settings.serverUrl} placeholder="wss://…"
                problem={serverProblem} onSave={(serverUrl) => save({ serverUrl })}
              />
            </Panel>
          </div>
          <Panel title={t('settings.keys')}>
            <KeyBindings keys={settings.keys} onChange={(keys) => save({ keys })} />
          </Panel>
        </>
      )}
    </main>
  )
}
