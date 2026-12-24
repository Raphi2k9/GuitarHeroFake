// Stub, wird in #9 ersetzt.
import { protocol } from 'electron'
import type { Chart, SongMeta } from '../shared/types'

export function registerSongProtocol(): void {
  protocol.handle('song', () => new Response(null, { status: 404 }))
}
export async function listSongs(): Promise<SongMeta[]> { return [] }
export async function rescanSongs(): Promise<SongMeta[]> { return [] }
export async function openSongsFolder(): Promise<void> {}
export async function chooseSongsFolder(): Promise<string | null> { return null }
export async function loadChart(_songId: string): Promise<Chart> {
  throw new Error('loadChart: noch nicht umgesetzt (#9)')
}
