// Zeitrechnung des Players: reine Funktionen, alle Zeiten in Millisekunden.
// "context" ist die Zeit des AudioContext, "perf" die von performance.now().

/** Ab contextMs läuft das Lied bei songMs mit rate weiter. rate 0 = angehalten. */
export interface Anchor { contextMs: number; songMs: number; rate: number }

/** Vor dem ersten Anker wird rückwärts gerechnet: So entsteht der Einzähler. */
export function songTimeAtContext(anchors: readonly [Anchor, ...Anchor[]], contextMs: number): number {
  const anchor = anchors.findLast((a) => a.contextMs <= contextMs) ?? anchors[0]
  return anchor.songMs + (contextMs - anchor.contextMs) * anchor.rate
}

/** Wann (context) und ab welcher Stelle (Lied) die Spuren starten, damit sie zum Anker passen.
 *  Vor musicFromMs bleibt es still. Ist der Zeitpunkt schon vorbei, geht es entsprechend weiter hinten los. */
export function sourceStart(anchor: Anchor, musicFromMs: number, earliestMs: number): { whenMs: number; offsetMs: number } {
  const fromMs = Math.max(anchor.songMs, musicFromMs)
  const plannedMs = anchor.contextMs + (fromMs - anchor.songMs) / anchor.rate
  const whenMs = Math.max(plannedMs, earliestMs)
  return { whenMs, offsetMs: fromMs + (whenMs - plannedMs) * anchor.rate }
}

/** offsetMs = hörbare context-Zeit minus perf-Zeit. */
export interface OutputClock { perfMs: number; offsetMs: number }

const SMOOTHING_MS = 5000
const JUMP_MS = 50

/** Der Ton läuft gleichmäßig, aber die gemeldete Latenz schwankt (unter Linux gemessen: bis 20 ms).
 *  Deshalb nur langsam folgen. Echte Sprünge (Gerätewechsel, Standby) sofort übernehmen. */
export function trackOutput(clock: OutputClock | null, contextMs: number, perfMs: number): OutputClock {
  const measuredMs = contextMs - perfMs
  if (!clock || Math.abs(measuredMs - clock.offsetMs) > JUMP_MS) return { perfMs, offsetMs: measuredMs }
  const weight = 1 - Math.exp(-Math.max(0, perfMs - clock.perfMs) / SMOOTHING_MS)
  return { perfMs, offsetMs: clock.offsetMs + (measuredMs - clock.offsetMs) * weight }
}
