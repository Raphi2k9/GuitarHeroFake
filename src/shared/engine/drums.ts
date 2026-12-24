// Regeln für das Schlagzeug: Jeder Schlag zählt einzeln, gehaltene Noten gibt es nicht.
import { NOTE_PENDING } from '../types.ts'
import type { Chart, Engine, GameInput, InputAction, Track } from '../types.ts'
import { HIT_WINDOW_MS, Scoring } from './scoring.ts'

const PADS: InputAction[] = ['pad0', 'pad1', 'pad2', 'pad3', 'pad4']

export function createDrumEngine(track: Track, chart: Chart): Engine {
  const { notes } = track
  const scoring = new Scoring(track, chart)
  const queue: GameInput[] = []
  let clock = -Infinity
  let next = 0 // alle Noten davor sind entschieden, dahinter können einzelne schon getroffen sein

  /** Führt der Reihe nach alles aus, was ohne Eingabe vor `timeMs` passiert: Noten verpassen, Star Power beenden.
   *  Was genau auf `timeMs` fällt, wartet: Eingaben zur selben Zeit gehen vor. */
  function advance(timeMs: number): void {
    for (;;) {
      while (next < notes.length && scoring.noteStates[next] !== NOTE_PENDING) next++
      const missMs = next < notes.length ? notes[next]!.timeMs + HIT_WINDOW_MS : Infinity
      const endMs = scoring.starPowerEndMs
      if (Math.min(missMs, endMs) >= timeMs) break
      if (endMs <= missMs) scoring.endStarPower(endMs)
      else scoring.miss(next, missMs)
    }
    clock = Math.max(clock, timeMs)
  }

  function strike(lane: number, timeMs: number): void {
    for (let i = next; i < notes.length && notes[i]!.timeMs <= timeMs + HIT_WINDOW_MS; i++) {
      if (scoring.noteStates[i] === NOTE_PENDING && notes[i]!.lanes[0] === lane) return scoring.hit(i, timeMs)
    }
    scoring.overstrum(timeMs)
  }

  return {
    state: scoring.state,
    noteStates: scoring.noteStates,
    input(input) { queue.push(input) },
    update(timeMs) {
      queue.sort((a, b) => a.timeMs - b.timeMs)
      while (queue.length > 0 && queue[0]!.timeMs <= timeMs) {
        const { action, down, timeMs: inputMs } = queue.shift()!
        const at = Math.max(clock, inputMs) // wie bei der Gitarre: verspätete Eingaben zählen ab dem letzten update()
        advance(at)
        if (down && action === 'starPower') scoring.activateStarPower(at)
        const lane = PADS.indexOf(action)
        if (down && lane >= 0) strike(lane, at)
      }
      advance(timeMs)
      return scoring.flush(clock)
    },
    result: () => scoring.result(),
  }
}
