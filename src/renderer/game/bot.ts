// Spielt fehlerfrei über echte Tastaturereignisse, zum Testen der ganzen Kette.
// Nur dabei, wenn mit RENDERER_VITE_BOT=1 gestartet oder gebaut wurde.
import type { InputAction, Settings, Track } from '../../shared/types'
import type { GameFrame } from './index'

export function createBot({ notes, instrument }: Track, keys: Settings['keys']): (frame: GameFrame) => void {
  let next = 0
  let releaseMs = Infinity
  let lastMs = -Infinity
  const grip = new Set<number>()

  const press = (type: 'keydown' | 'keyup', action: InputAction) =>
    window.dispatchEvent(new KeyboardEvent(type, { code: keys[action][0], cancelable: true }))
  const setGrip = (lanes: number[]) => {
    for (const lane of [...grip]) if (!lanes.includes(lane)) { grip.delete(lane); press('keyup', `fret${lane}` as InputAction) }
    for (const lane of lanes) if (!grip.has(lane)) { grip.add(lane); press('keydown', `fret${lane}` as InputAction) }
  }
  const tap = (action: InputAction) => { press('keydown', action); press('keyup', action) }

  return ({ timeMs, state }) => {
    if (timeMs < lastMs) { // Neustart, nächste Runde oder Einzähler nach der Pause
      next = notes.findIndex((note) => note.timeMs > timeMs)
      if (next < 0) next = notes.length
      setGrip([])
      releaseMs = Infinity
    }
    lastMs = timeMs
    if (state.starPower >= 0.5 && !state.starPowerActive) tap('starPower')
    if (timeMs >= releaseMs) { setGrip([]); releaseMs = Infinity }
    for (let first = true; next < notes.length && notes[next]!.timeMs <= timeMs; next++, first = false) {
      const { lanes, kind, timeMs: startMs, durationMs } = notes[next]!
      if (instrument === 'drums') { tap(`pad${lanes[0]}` as InputAction); continue }
      setGrip(lanes)
      if (kind === 'strum' || !first || state.combo === 0) tap('strum')
      releaseMs = startMs + Math.max(durationMs, 100)
    }
  }
}
