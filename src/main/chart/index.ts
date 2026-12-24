// Stub, wird in #3 ersetzt.
import type { Chart } from '../../shared/types'

export interface SongFile { fileName: string; data: Uint8Array }

export function toChart(_files: SongFile[], _songId: string): Chart {
  throw new Error('toChart: noch nicht umgesetzt (#3)')
}
