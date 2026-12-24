import { useEffect, useRef, useState } from 'react'
import type { SongMeta } from '../../shared/types'
import { createGameSession, type GameSession } from '../game'
import { createBot } from '../game/bot'
import '../game/game.css'
import { Hud, type HudHandle } from '../game/Hud'
import { t } from '../i18n'
import type { ScreenProps } from '../navigation'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { showToast } from '../ui/Toast'

/** Electron stellt Fehlern aus dem Hauptprozess seine eigene Meldung voran. */
const messageOf = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '\w+': (Error: )?/, '')

export function Game({ params, navigate }: ScreenProps<'game'>) {
  const { songId, instrument, difficulty } = params
  const canvas = useRef<HTMLCanvasElement>(null)
  const hud = useRef<HudHandle>(null)
  const session = useRef<GameSession>(null)
  const [song, setSong] = useState<SongMeta | null>(null)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    let left = false
    async function open(): Promise<void> {
      const [chart, songs, settings] = await Promise.all([
        window.api.loadChart(songId), window.api.listSongs(), window.api.getSettings(),
      ])
      if (left) return
      const track = chart.tracks.find((other) => other.instrument === instrument && other.difficulty === difficulty)
      const meta = songs.find(({ id }) => id === songId)
      if (!track || !meta) throw new Error(t('game.noTrack'))
      const bot = import.meta.env.RENDERER_VITE_BOT ? createBot(track, settings.keys) : null
      const created = session.current = createGameSession({
        canvas: canvas.current!, chart, track, stems: meta.stems, settings,
        onFrame(frame) {
          bot?.(frame)
          hud.current?.update(frame, chart)
        },
        onPause: () => setPaused(true),
        onEnd: (result) => navigate('results', { ...params, result }),
      })
      await created.load()
      if (left) return
      setSong(meta)
      created.start()
    }
    open().catch((error: unknown) => {
      if (left) return
      console.error(error)
      showToast(`${t('game.loadError')} ${messageOf(error)}`, 'error')
      navigate('songs')
    })
    return () => {
      left = true
      session.current?.dispose()
      session.current = null
    }
  }, [songId, instrument, difficulty])

  const resume = () => { setPaused(false); session.current?.resume() }
  const restart = () => { setPaused(false); session.current?.restart() }
  return (
    <main className="game">
      <canvas ref={canvas} aria-label={t('common.game')} />
      {song ? <Hud ref={hud} song={song} /> : <p className="loading">{t('game.loading')}</p>}
      {paused && (
        <Dialog title={t('game.paused')} onClose={resume}>
          <Button primary autoFocus onClick={resume}>{t('game.resume')}</Button>
          <Button onClick={restart}>{t('game.restart')}</Button>
          <Button onClick={() => navigate('songs')}>{t('game.quit')}</Button>
        </Dialog>
      )}
    </main>
  )
}
