import type { Chart, Engine, Track } from '../types.ts'
import { createDrumEngine } from './drums.ts'
import { createGuitarEngine } from './guitar.ts'

export function createEngine(track: Track, chart: Chart): Engine {
  return track.instrument === 'drums' ? createDrumEngine(track, chart) : createGuitarEngine(track, chart)
}
