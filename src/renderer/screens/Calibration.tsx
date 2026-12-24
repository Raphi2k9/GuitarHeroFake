import { useEffect, useRef, useState } from 'react'
import type { Settings } from '../../shared/types'
import '../calibration/calibration.css'
import { audioOffsetFrom, OFFSET_LIMIT_MS, videoOffsetFrom, type Evaluation } from '../calibration/evaluate'
import { measureAudio, measureVideo } from '../calibration/measure'
import { t } from '../i18n'
import type { ScreenProps } from '../navigation'
import { Button } from '../ui/Button'
import { messageOf } from '../ui/errors'
import { Panel } from '../ui/Panel'
import { Slider } from '../ui/Slider'
import { showToast } from '../ui/Toast'

const STEPS = ['audio', 'video'] as const
type Step = (typeof STEPS)[number]
const OFFSETS = { audio: 'audioOffsetMs', video: 'videoOffsetMs' } as const
const FROM = { audio: audioOffsetFrom, video: videoOffsetFrom }
const ms = (value: number) => `${value} ms`
const showError = (error: unknown) => showToast(`${t('calibration.failed')} ${messageOf(error)}`, 'error')

export function Calibration({ navigate }: ScreenProps<'calibration'>) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [measuring, setMeasuring] = useState<Step | null>(null)
  const [taps, setTaps] = useState(0)
  const [results, setResults] = useState<Partial<Record<Step, Evaluation>>>({})
  const flash = useRef<HTMLDivElement>(null)

  useEffect(() => { window.api.getSettings().then(setSettings, showError) }, [])
  useEffect(() => {
    if (!measuring || !settings) return
    const abort = new AbortController()
    const options = {
      onTap: setTaps,
      onDone(evaluation: Evaluation) {
        setMeasuring(null)
        setResults((all) => ({ ...all, [measuring]: evaluation }))
        if ('delayMs' in evaluation) setSettings({ ...settings, [OFFSETS[measuring]]: FROM[measuring](evaluation.delayMs) })
      },
    }
    // Escape bricht nur die Messung ab und verlässt nicht den Screen.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Escape') return
      event.preventDefault()
      setMeasuring(null)
    }
    window.addEventListener('keydown', onKeyDown, { capture: true, signal: abort.signal })
    if (measuring === 'video') measureVideo((on) => flash.current?.classList.toggle('on', on), options, abort.signal)
    else measureAudio(settings.volume, options, abort.signal).catch((error: unknown) => { setMeasuring(null); showError(error) })
    return () => abort.abort()
  }, [measuring])

  const start = (step: Step) => { setTaps(0); setMeasuring(step) }
  const apply = async () => {
    try {
      const { audioOffsetMs, videoOffsetMs } = settings!
      await window.api.saveSettings({ ...await window.api.getSettings(), audioOffsetMs, videoOffsetMs })
      navigate('settings')
    } catch (error) { showError(error) }
  }
  if (!settings) return <main className="screen" />
  return (
    <main className="screen calibration">
      <h1>{t('common.calibration')}</h1>
      <p>{t('calibration.intro')}</p>
      <div className="steps">
        {STEPS.map((step) => {
          const result = results[step]
          return (
            <Panel key={step} title={t(`calibration.${step}`)}>
              <p>{t(`calibration.${step}Help`)}</p>
              <Button onClick={() => start(step)}>{t('calibration.measure')}</Button>
              <div role="status">
                {result && ('problem' in result
                  ? <p className="error">{t(`calibration.${result.problem}`)}</p>
                  : <p>{t('calibration.done')} {ms(settings[OFFSETS[step]])}</p>)}
              </div>
              <Slider
                label={t(`calibration.${step}Offset`)} value={settings[OFFSETS[step]]} min={-OFFSET_LIMIT_MS} max={OFFSET_LIMIT_MS} format={ms}
                onChange={(value) => setSettings({ ...settings, [OFFSETS[step]]: value })}
              />
            </Panel>
          )
        })}
      </div>
      <div className="button-row">
        <Button primary onClick={() => void apply()}>{t('calibration.apply')}</Button>
        <Button onClick={() => navigate('settings')}>{t('calibration.discard')}</Button>
      </div>
      {measuring && (
        <div className="measuring">
          {measuring === 'video' && <div ref={flash} className="flash" />}
          <h2>{t(measuring === 'video' ? 'calibration.tapVideo' : 'calibration.tapAudio')}</h2>
          <p role="status">{t('calibration.taps')} {taps}</p>
          <p className="muted">{t('calibration.cancel')}</p>
        </div>
      )}
    </main>
  )
}
