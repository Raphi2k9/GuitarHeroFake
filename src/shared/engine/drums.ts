// Regeln für das Schlagzeug: Jeder Schlag zählt einzeln, gehaltene Noten gibt es nicht.
import { NOTE_PENDING } from '../types.ts'
import type { Engine, GameInput, InputAction, Track } from '../types.ts'
import { HIT_WINDOW_MS, Scoring } from './scoring.ts'

const PADS: InputAction[] = ['pad0', 'pad1', 'pad2', 'pad3', 'pad4']

export function createDrumEngine({ notes }: Track): Engine {
  const scoring = new Scoring(notes)
  const queue: GameInput[] = []
  let clock = -Infinity
  let next = 0 // alle Noten davor sind entschieden, dahinter können einzelne schon getroffen sein

  /** Verpasst alles, dessen Fenster vor `timeMs` endet. Endet es genau dort, gehen Schläge zur selben Zeit vor. */
  function advance(timeMs: number): void {
    for (; next < notes.length; next++) {
      if (scoring.noteStates[next] !== NOTE_PENDING) continue
      const deadlineMs = notes[next]!.timeMs + HIT_WINDOW_MS
      if (deadlineMs >= timeMs) break
      scoring.miss(next, deadlineMs)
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
        const lane = PADS.indexOf(action)
        if (down && lane >= 0) strike(lane, at)
      }
      advance(timeMs)
      return scoring.flush(clock)
    },
    result: () => scoring.result(),
  }
}
