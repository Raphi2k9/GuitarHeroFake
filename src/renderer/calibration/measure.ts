import type { Settings } from '../../shared/types'
import { createAudioPlayer } from '../audio'
import { BEAT_MS, BEAT_TIMES, BEATS, evaluateTaps, type Evaluation } from './evaluate'

const LEAD_MS = 1500
/** Halbes Bild bei 60 Hz: Der Blitz kommt mit dem Bild, das dem Schlag am nächsten ist. */
const HALF_FRAME_MS = 8
const FLASH_MS = 100

interface Options {
  onTap(count: number): void
  onDone(evaluation: Evaluation): void
}

/** Sammelt Tastendrücke bis kurz nach dem letzten Schlag. Escape und Tab gehören der Oberfläche. */
function collect(timeOf: (perfMs: number) => number, { onTap, onDone }: Options): () => void {
  const taps: number[] = []
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.code === 'Escape' || event.code === 'Tab') return
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat) return
    taps.push(timeOf(event.timeStamp))
    onTap(taps.length)
  }
  window.addEventListener('keydown', onKeyDown, true)
  const timer = setInterval(() => {
    if (timeOf(performance.now()) < (BEATS - 0.4) * BEAT_MS) return
    stop()
    onDone(evaluateTaps(taps))
  }, 50)
  const stop = () => {
    clearInterval(timer)
    window.removeEventListener('keydown', onKeyDown, true)
  }
  return stop
}

/** Klicks ohne Bild. */
export async function measureAudio(volume: Settings['volume'], options: Options, signal: AbortSignal): Promise<void> {
  const audio = createAudioPlayer()
  const end = () => audio.dispose()
  signal.addEventListener('abort', end)
  audio.setVolume(volume)
  await audio.load([{ name: 'song', clicksMs: BEAT_TIMES }])
  if (signal.aborted) return
  audio.play(0, performance.now() + LEAD_MS)
  const stop = collect((perfMs) => audio.songTimeAt(perfMs), {
    ...options, onDone(evaluation) { end(); options.onDone(evaluation) },
  })
  signal.addEventListener('abort', stop)
}

/** Blitze ohne Ton. */
export function measureVideo(flash: (on: boolean) => void, options: Options, signal: AbortSignal): void {
  const startMs = performance.now() + LEAD_MS
  const frame = () => {
    if (signal.aborted) return
    requestAnimationFrame(frame)
    const timeMs = performance.now() - startMs + HALF_FRAME_MS
    flash(timeMs >= 0 && timeMs < BEATS * BEAT_MS && timeMs % BEAT_MS < FLASH_MS)
  }
  frame()
  signal.addEventListener('abort', collect((perfMs) => perfMs - startMs, options))
}
