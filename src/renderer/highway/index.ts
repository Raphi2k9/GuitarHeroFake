import type { Chart, EngineEvent, EngineState, Track } from '../../shared/types'
import { createDrumHighway } from './drums'
import { createGuitarHighway } from './guitar'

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
  canvas: HTMLCanvasElement, track: Track, chart: Chart, opts: { noteSpeed: number },
): Highway {
  const create = track.instrument === 'drums' ? createDrumHighway : createGuitarHighway
  return create(canvas, track, chart, opts.noteSpeed)
}
