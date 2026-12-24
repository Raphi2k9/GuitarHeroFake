// Schnittstelle steht fest, die Umsetzung kommt mit #6.
import type { Chart, EngineEvent, EngineState, Track } from '../../shared/types'

export interface HighwayFrame {
  timeMs: number
  held: boolean[]
  noteStates: Uint8Array
  state: EngineState
  events: EngineEvent[]
}
export interface Highway {
  render(frame: HighwayFrame): void
  resize(width: number, height: number): void
  dispose(): void
}

export function createHighway(
  _canvas: HTMLCanvasElement, _track: Track, _chart: Chart, _opts: { noteSpeed: number },
): Highway {
  throw new Error('createHighway: noch nicht umgesetzt (#6)')
}
