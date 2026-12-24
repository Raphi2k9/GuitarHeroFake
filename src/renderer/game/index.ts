// Spielablauf ohne React: Audio-Uhr → Eingabe → Spiellogik → Notenbahn. Übung und Online benutzen ihn mit.
import { createEngine } from '../../shared/engine'
import { HIT_WINDOW_MS } from '../../shared/engine/scoring'
import type { Chart, EngineState, GameInput, GameResult, Settings, Stem, Track } from '../../shared/types'
import { createAudioPlayer } from '../audio'
import { createHighway } from '../highway'
import { createInput } from '../input'

export const LEAD_IN_MS = 3000
const MUTED_GAIN = 0.1
/** So lange nach der letzten Note ist das Lied frühestens vorbei. */
const TAIL_MS = 500

export interface GameFrame {
  timeMs: number
  /** Rest des Einzählers, 0 = das Lied läuft. */
  waitMs: number
  state: Readonly<EngineState>
}
export interface GameSession {
  /** Muss vor start() fertig sein. */
  load(): Promise<void>
  /** atPerfMs: Beginn des Lieds als performance.now()-Zeit (Online), sonst nach dem Einzähler. */
  start(atPerfMs?: number): void
  pause(): void
  resume(): void
  restart(): void
  dispose(): void
}
export interface GameOptions {
  canvas: HTMLCanvasElement
  chart: Chart
  track: Track
  stems: Stem[]
  settings: Settings
  /** false = Online: pause() und Fokusverlust halten das Lied nicht an. */
  pausable?: boolean
  /** Übung: nur dieser Ausschnitt. `track` darf dann nur Noten daraus enthalten. */
  section?: { startMs: number; endMs: number }
  /** Übung: 0,5 = halbes Tempo */
  rate?: number
  leadInMs?: number
  onFrame(frame: GameFrame): void
  onPause(): void
  onEnd(result: GameResult): void
}

export function createGameSession(options: GameOptions): GameSession {
  const { canvas, chart, track, stems, settings, pausable = true, section, rate = 1, leadInMs = LEAD_IN_MS } = options
  // Die Verzögerung der Geräte ist echte Zeit. Bei halbem Tempo vergeht darin nur halb so viel Liedzeit.
  const audioOffsetMs = settings.audioOffsetMs * rate
  const videoOffsetMs = settings.videoOffsetMs * rate
  const ownStem = stems.find(({ name }) => name === track.instrument)?.name
  const lastNoteMs = track.notes.reduce((last, note) => Math.max(last, note.timeMs + note.durationMs), 0)

  const reduceEffects = settings.reduceEffects === 'auto'
    ? matchMedia('(prefers-reduced-motion: reduce)').matches
    : settings.reduceEffects === 'on'
  const highway = createHighway(canvas, track, chart, { noteSpeed: settings.noteSpeed, reduceEffects })
  const audio = createAudioPlayer()
  audio.setVolume(settings.volume)
  audio.setRate(rate)
  const input = createInput(settings.keys, track.instrument, (perfMs) => audio.songTimeAt(perfMs) - audioOffsetMs, onInput)

  let engine = createEngine(track, chart)
  let phase: 'idle' | 'running' | 'paused' | 'ended' = 'idle'
  let fromMs = 0 // ab hier spielt die Musik, davor läuft der Einzähler
  let musicEnded = false
  let frameId = requestAnimationFrame(frame)
  const stopListening = audio.onEnded(() => { musicEnded = true })
  const observer = new ResizeObserver(() => highway.resize(canvas.clientWidth, canvas.clientHeight))
  observer.observe(canvas)

  function onInput(event: GameInput): void {
    if (event.action === 'pause') {
      if (event.down) pause()
      return
    }
    // Im Einzähler darf man schon greifen, ein Anschlag wäre aber ein Fehlanschlag.
    const strikes = event.down && (event.action === 'strum' || event.action.startsWith('pad'))
    if (strikes && event.timeMs < fromMs - audioOffsetMs - HIT_WINDOW_MS) return
    engine.input(event)
  }

  function playFrom(ms: number, atPerfMs = performance.now() + leadInMs): void {
    fromMs = ms
    phase = 'running'
    audio.play(ms, atPerfMs)
  }

  function begin(atPerfMs?: number): void {
    engine = createEngine(track, chart)
    musicEnded = false
    if (ownStem) audio.setStemGain(ownStem, 1)
    playFrom(section?.startMs ?? 0, atPerfMs)
  }

  function pause(): void {
    if (!pausable || phase !== 'running') return
    phase = 'paused'
    audio.pause()
    options.onPause()
  }

  function frame(): void {
    frameId = requestAnimationFrame(frame)
    const audioMs = phase === 'idle' ? (section?.startMs ?? 0) - leadInMs * rate : audio.timeMs
    const timeMs = audioMs - audioOffsetMs
    const events = engine.update(timeMs)
    for (const event of events) {
      if (event.type === 'hit' && ownStem) audio.setStemGain(ownStem, 1)
      if (event.type === 'miss' && ownStem) audio.setStemGain(ownStem, MUTED_GAIN)
      if (event.type === 'overstrum' || (event.type === 'miss' && !ownStem)) audio.playEffect('miss')
      if (event.type === 'starPowerOn') audio.playEffect('starPower')
    }
    highway.render({
      timeMs: timeMs - videoOffsetMs, held: input.held, noteStates: engine.noteStates, state: engine.state, events,
    })
    options.onFrame({ timeMs, waitMs: phase === 'idle' ? 0 : Math.max(0, fromMs - audioMs) / rate, state: engine.state })
    // Nach dem Ende der Musik läuft die Uhr weiter, falls die Noten länger sind als die Audiodatei.
    const over = section ? timeMs > section.endMs + HIT_WINDOW_MS : musicEnded && timeMs >= lastNoteMs + TAIL_MS
    if (phase === 'running' && over) {
      phase = 'ended'
      options.onEnd(engine.result())
    }
  }

  return {
    load: () => audio.load(stems),
    start: begin,
    pause,
    resume() {
      // Wer im Einzähler pausiert, bekommt ihn noch einmal ganz, das Lied rutscht dabei nicht zurück.
      if (phase === 'paused') playFrom(Math.max(fromMs, audio.timeMs))
    },
    restart: () => begin(),
    dispose() {
      cancelAnimationFrame(frameId)
      observer.disconnect()
      stopListening()
      input.dispose()
      audio.dispose()
      highway.dispose()
    },
  }
}
