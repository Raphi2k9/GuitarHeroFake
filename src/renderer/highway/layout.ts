// Reine Berechnung: Wo liegt was auf der Bahn. Die Trefferlinie ist z = 0, der Spieler schaut Richtung -z.

/** Sichtbare Bahnlänge vor und hinter der Trefferlinie, in Spurbreiten. */
export const AHEAD = 24
export const BEHIND = 4

/** Bahnlänge pro Millisekunde. noteSpeed 1–10 ergibt etwa 3,4 bis 0,7 s Vorlauf. */
export const unitsPerMs = (noteSpeed: number) => (4 + 3 * noteSpeed) / 1000

/** Einzige Stelle, an der aus Zeit eine Position wird. */
export const zAt = (eventMs: number, timeMs: number, noteSpeed: number) =>
  (timeMs - eventMs) * unitsPerMs(noteSpeed)

/** Mitte einer Spur, die Bahn liegt mittig um x = 0. */
export const laneX = (lane: number, laneCount: number) => lane - (laneCount - 1) / 2

/** Index des ersten Eintrags mit timeMs >= wanted. */
export function firstAt(items: readonly { timeMs: number }[], wanted: number): number {
  let low = 0
  let high = items.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (items[middle]!.timeMs < wanted) low = middle + 1
    else high = middle
  }
  return low
}
