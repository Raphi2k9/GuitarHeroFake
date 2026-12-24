import { useImperativeHandle, useRef, type Ref } from 'react'
import type { Chart, SongMeta } from '../../shared/types'
import { t } from '../i18n'
import type { GameFrame } from './index'

export interface HudHandle { update(frame: GameFrame, chart: Chart): void }

const COMBO_STEP = 10
const FULL_COMBO_STEPS = 30

/** Anzeige im Spiel. Ändert sich pro Bild und wird deshalb an React vorbei direkt beschrieben. */
export function Hud({ song, ref }: { song: SongMeta; ref: Ref<HudHandle> }) {
  const root = useRef<HTMLDivElement>(null)
  const last = useRef<Record<string, string | number>>({})

  useImperativeHandle(ref, () => {
    const part = (name: string) => root.current!.querySelector<HTMLElement>(`[data-part=${name}]`)!
    /** Nur bei Änderungen ins DOM schreiben. */
    const once = (name: string, value: string | number, write: (element: HTMLElement) => void) => {
      if (last.current[name] === value) return
      last.current[name] = value
      write(part(name))
    }
    const text = (name: string, value: string) => once(name, value, (element) => { element.textContent = value })
    const bar = (name: string, share: number) => {
      const percent = Math.round(Math.min(1, Math.max(0, share)) * 1000) / 10
      once(name, percent, (element) => { element.style.width = `${percent}%` })
    }
    return {
      update({ timeMs, waitMs, state }, chart) {
        text('score', state.score.toLocaleString(document.documentElement.lang))
        text('combo', String(state.combo))
        text('multiplier', `${state.multiplier}×`)
        bar('step', state.combo >= FULL_COMBO_STEPS ? 1 : (state.combo % COMBO_STEP) / COMBO_STEP)
        bar('star', state.starPower)
        once('hud', String(state.starPowerActive), (element) => element.classList.toggle('star-active', state.starPowerActive))
        bar('progress', timeMs / chart.durationMs)
        text('section', chart.sections.findLast((section) => section.timeMs <= timeMs)?.name ?? '')
        text('countdown', waitMs > 0 ? String(Math.ceil(waitMs / 1000)) : '')
      },
    }
  }, [])

  return (
    <div ref={root}>
      <div className="hud" data-part="hud">
        <div className="hud-play">
          <p className="hud-label">{t('game.score')}</p>
          <p className="hud-score" data-part="score">0</p>
          <p className="hud-multiplier" data-part="multiplier">1×</p>
          <div className="hud-bar"><div data-part="step" /></div>
          <p className="hud-label">{t('game.combo')} <span className="hud-combo" data-part="combo">0</span></p>
          <p className="hud-label">{t('game.starPower')}</p>
          <div className="hud-bar star"><div data-part="star" /></div>
        </div>
        <div className="hud-song">
          <p className="hud-title">{song.title}</p>
          <p className="hud-label">{song.artist}</p>
          <div className="hud-bar"><div data-part="progress" /></div>
          <p data-part="section" />
        </div>
      </div>
      <p className="hud-countdown" data-part="countdown" />
    </div>
  )
}
