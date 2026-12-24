// Auswertung der Kalibrierung: reine Funktionen, alle Zeiten in Millisekunden.

// shortcut: Eindeutig bis ±375 ms Verzögerung, darüber würde ein Druck zum Nachbarschlag zählen. Mehr von Hand einstellen.
export const BEAT_MS = 750
export const BEATS = 20
/** Die ersten Schläge braucht man, um in den Takt zu kommen. */
const IGNORED = 4
const MIN_TAPPED = 10
const MAX_SPREAD_MS = 40
export const OFFSET_LIMIT_MS = 500

export const BEAT_TIMES = Array.from({ length: BEATS }, (_, i) => i * BEAT_MS)

export type Evaluation = { delayMs: number } | { problem: 'tooFew' | 'tooSpread' }

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

/** Wie viel später als der Schlag gedrückt wird. `tapsMs` zählt ab dem ersten Schlag. */
export function evaluateTaps(tapsMs: readonly number[]): Evaluation {
  const delays = new Map<number, number>()
  for (const tap of tapsMs) {
    const beat = Math.round(tap / BEAT_MS)
    if (beat >= IGNORED && beat < BEATS && !delays.has(beat)) delays.set(beat, tap - beat * BEAT_MS)
  }
  if (delays.size < MIN_TAPPED) return { problem: 'tooFew' }
  const values = [...delays.values()]
  const delay = median(values)
  if (median(values.map((value) => Math.abs(value - delay))) > MAX_SPREAD_MS) return { problem: 'tooSpread' }
  return { delayMs: Math.round(delay) }
}

const clamp = (ms: number) => Math.min(OFFSET_LIMIT_MS, Math.max(-OFFSET_LIMIT_MS, ms))
/** Später gehört und gedrückt: Die Spielzeit läuft um genau so viel nach. */
export const audioOffsetFrom = (delayMs: number): number => clamp(delayMs)
/** Später gesehen: Das Bild muss um so viel vorauslaufen. */
export const videoOffsetFrom = (delayMs: number): number => clamp(-delayMs) || 0
