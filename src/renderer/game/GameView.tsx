import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { GameResult, SongMeta } from '../../shared/types'
import { t } from '../i18n'
import type { SongChoice } from '../navigation'
import { cutTrack } from '../practice/parts'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { messageOf } from '../ui/errors'
import { showToast } from '../ui/Toast'
import { createBot } from './bot'
import './game.css'
import { Hud, type HudHandle } from './Hud'
import { createGameSession, type GameFrame, type GameSession } from './index'

const PRACTICE_LEAD_IN_MS = 1500

/** Online hält nichts das Lied an, das Menü liegt nur darüber. Muss über alle Renderings dasselbe Objekt bleiben. */
export interface OnlineGame {
  /** Liefert den gemeinsamen Beginn des Lieds als performance.now()-Zeit. */
  whenLoaded(): Promise<number>
  onFrame(state: GameFrame['state']): void
  onGiveUp(): void
}

/** Lädt ein Lied und lässt es spielen, mit Anzeige und Pause-Menü. */
export function GameView({ choice, practice, online, onEnd, onQuit, children }: {
  choice: SongChoice
  /** Wiederholt den Ausschnitt endlos. Muss über alle Renderings dasselbe Objekt bleiben. */
  practice?: { startMs: number; endMs: number; rate: number }
  online?: OnlineGame
  onEnd: (result: GameResult) => void
  /** Vom Spieler beendet oder nicht ladbar. Die Meldung ist dann schon zu sehen. */
  onQuit: () => void
  children?: ReactNode
}) {
  const { songId, instrument, difficulty } = choice
  const canvas = useRef<HTMLCanvasElement>(null)
  const hud = useRef<HudHandle>(null)
  const session = useRef<GameSession>(null)
  const [song, setSong] = useState<SongMeta | null>(null)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    let left = false
    let menuKeys = ['Escape']
    async function open(): Promise<void> {
      const [chart, songs, settings] = await Promise.all([
        window.api.loadChart(songId), window.api.listSongs(), window.api.getSettings(),
      ])
      if (left) return
      menuKeys = settings.keys.pause
      const whole = chart.tracks.find((other) => other.instrument === instrument && other.difficulty === difficulty)
      const meta = songs.find(({ id }) => id === songId)
      if (!whole || !meta) throw new Error(t('game.noTrack'))
      const track = practice ? cutTrack(whole, practice.startMs, practice.endMs) : whole
      const bot = import.meta.env.RENDERER_VITE_BOT ? createBot(track, settings.keys) : null
      const created = session.current = createGameSession({
        canvas: canvas.current!, chart, track, stems: meta.stems, settings, pausable: !online,
        ...(practice && { section: practice, rate: practice.rate, leadInMs: PRACTICE_LEAD_IN_MS }),
        onFrame(frame) {
          bot?.(frame)
          hud.current?.update(frame, chart)
          online?.onFrame(frame.state)
        },
        onPause: () => setPaused(true),
        onEnd(result) {
          onEnd(result)
          if (practice) created.restart()
        },
      })
      await created.load()
      if (left) return
      setSong(meta)
      const startPerfMs = await online?.whenLoaded()
      if (!left) created.start(startPerfMs)
    }
    open().catch((error: unknown) => {
      if (left) return
      console.error(error)
      showToast(`${t('game.loadError')} ${messageOf(error)}`, 'error')
      onQuit()
    })
    // Escape gehört hier der Pause und führt nie aus dem Screen heraus.
    const keepEscape = (event: KeyboardEvent) => {
      if (document.querySelector('dialog:modal')) return
      if (event.code === 'Escape') event.preventDefault()
      // Nicht über onPause: Das käme auch, wenn das Fenster den Fokus verliert.
      if (online && !event.repeat && menuKeys.includes(event.code)) setPaused(true)
    }
    window.addEventListener('keydown', keepEscape, true)
    return () => {
      left = true
      window.removeEventListener('keydown', keepEscape, true)
      session.current?.dispose()
      session.current = null
    }
  }, [songId, instrument, difficulty, practice, online])

  const resume = () => { setPaused(false); session.current?.resume() }
  const restart = () => { setPaused(false); session.current?.restart() }
  return (
    <main className="game">
      <canvas ref={canvas} aria-label={t('common.game')} />
      {song ? <Hud ref={hud} song={song} /> : <p className="loading">{t('game.loading')}</p>}
      {children}
      {paused && online && (
        <Dialog title={t('match.menu')} onClose={resume}>
          <Button primary autoFocus onClick={resume}>{t('match.resume')}</Button>
          <Button onClick={online.onGiveUp}>{t('match.giveUp')}</Button>
        </Dialog>
      )}
      {paused && !online && (
        <Dialog title={t('game.paused')} onClose={resume}>
          <Button primary autoFocus onClick={resume}>{t('game.resume')}</Button>
          <Button onClick={restart}>{t('game.restart')}</Button>
          <Button onClick={onQuit}>{t('game.quit')}</Button>
        </Dialog>
      )}
    </main>
  )
}
