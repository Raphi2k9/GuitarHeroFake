// Uhrenabgleich mit dem Server: reine Berechnung, alle Zeiten in Millisekunden.

export const PINGS_PER_SYNC = 10

/** Schätzt aus Ping-Runden, wie weit die Uhr des Servers der eigenen `performance.now()` voraus ist. */
export function createServerClock() {
  let offsetMs: number | null = null
  let best = { rttMs: Infinity, offsetMs: 0 }
  let pongs = 0
  let rounds = 0

  return {
    startRound(): void {
      best = { rttMs: Infinity, offsetMs: 0 }
      pongs = 0
    },
    pong(sentMs: number, serverMs: number, nowMs: number): void {
      const rttMs = nowMs - sentMs
      // Hin- und Rückweg gelten als gleich lang. Je kürzer die Laufzeit, desto kleiner der mögliche Fehler.
      if (rttMs < best.rttMs) best = { rttMs, offsetMs: serverMs - (sentMs + rttMs / 2) }
      if (++pongs === PINGS_PER_SYNC) rounds++
      // Beim Auffrischen gilt die alte Messung, bis die neue Runde vollständig ist.
      if (rounds === 0 || pongs === PINGS_PER_SYNC) offsetMs = best.offsetMs
    },
    /** null, solange noch keine Antwort da ist. */
    toPerf: (serverMs: number): number | null => (offsetMs === null ? null : serverMs - offsetMs),
  }
}
