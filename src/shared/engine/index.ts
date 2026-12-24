import type { Chart, Engine, Track } from '../types.ts'
import { createGuitarEngine } from './guitar.ts'

export function createEngine(track: Track, _chart: Chart): Engine {
  if (track.instrument === 'drums') throw new Error('createEngine: Schlagzeug ist noch nicht umgesetzt (#11)')
  return createGuitarEngine(track)
}
