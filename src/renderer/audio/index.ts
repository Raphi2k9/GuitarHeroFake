// Schnittstelle steht fest, die Umsetzung kommt mit #5.
import type { Settings, Stem, StemName } from '../../shared/types'

export interface AudioPlayer {
  load(stems: Stem[]): Promise<void>
  /** atPerfMs: geplanter Start als performance.now()-Zeit (Online). */
  play(fromMs?: number, atPerfMs?: number): void
  pause(): void
  /** Aktuell hörbare Liedzeit, vor dem Start negativ. */
  readonly timeMs: number
  songTimeAt(perfMs: number): number
  setStemGain(stem: StemName, gain: number): void
  setVolume(volume: Settings['volume']): void
  setRate(rate: number): void
  playEffect(name: 'miss' | 'click' | 'starPower'): void
  onEnded(cb: () => void): () => void
  dispose(): void
}

export function createAudioPlayer(): AudioPlayer {
  throw new Error('createAudioPlayer: noch nicht umgesetzt (#5)')
}
