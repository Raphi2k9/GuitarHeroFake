// Star Power: Phrasen laden die Leiste, aktiviert leert sie sich im Takt des Liedes.
import type { Chart, Track } from '../types.ts'

export const PHRASE_CHARGE = 0.25
export const ACTIVATE_FROM = 0.5
export const FULL_BAR_MEASURES = 8
export const STAR_POWER_FACTOR = 2
const FALLBACK_MEASURE_MS = 2000 // 4/4 bei 120 BPM, nur für Lieder ohne brauchbare Schläge

/** Stützpunkte zwischen Liedzeit und Takten: Jeder Takt zählt 1, seine Schläge teilen ihn gleichmäßig. */
function measurePoints(beats: Chart['beats']): { timeMs: number; measure: number }[] {
  if (beats.length < 2) return [{ timeMs: 0, measure: 0 }, { timeMs: FALLBACK_MEASURE_MS, measure: 1 }]
  const measures: number[][] = []
  for (const { timeMs, measureStart } of beats) {
    if (measureStart || measures.length === 0) measures.push([])
    measures.at(-1)!.push(timeMs)
  }
  return measures.flatMap((times, measure) => {
    // Den letzten Takt schneidet das Liedende ab, deshalb hat er mindestens so viele Schläge wie der davor.
    const isLast = measure === measures.length - 1
    const size = isLast ? Math.max(times.length, measures[measure - 1]?.length ?? 0) : times.length
    return times.map((timeMs, i) => ({ timeMs, measure: measure + i / size }))
  })
}

type Point = ReturnType<typeof measurePoints>[number]
/** Rechnet zwischen den Stützpunkten linear um, davor und dahinter geht es im gleichen Tempo weiter. */
function convert(points: Point[], from: keyof Point, to: keyof Point, value: number): number {
  const found = points.findLastIndex((point) => point[from] <= value)
  const i = Math.min(Math.max(found, 0), points.length - 2)
  const a = points[i]!
  const b = points[i + 1]!
  return a[to] + ((value - a[from]) / (b[from] - a[from])) * (b[to] - a[to])
}

export class StarPower {
  private readonly phrases: Track['starPhrases']
  private readonly points: Point[]
  /** Noch zu treffende Noten pro Phrase, Infinity = verloren. */
  private readonly remaining: number[]
  private charge = 0                         // Füllstand 0–1, solange nicht aktiv
  private endMeasure: number | null = null   // nur wenn aktiv: Takt, in dem die Leiste leer ist

  constructor({ notes, starPhrases }: Track, { beats }: Chart) {
    this.phrases = starPhrases
    this.points = measurePoints(beats)
    this.remaining = starPhrases.map(() => 0)
    for (const { starPhrase } of notes) if (starPhrase !== null) this.remaining[starPhrase]!++
  }

  get active(): boolean {
    return this.endMeasure !== null
  }

  /** Wann die Leiste leer ist, Infinity, solange Star Power nicht läuft. */
  get endMs(): number {
    return this.endMeasure === null ? Infinity : convert(this.points, 'measure', 'timeMs', this.endMeasure)
  }

  levelAt(timeMs: number): number {
    if (this.endMeasure === null) return this.charge
    return Math.min(1, Math.max(0, (this.endMeasure - this.measureAt(timeMs)) / FULL_BAR_MEASURES))
  }

  /** Meldet einen Treffer. true, wenn damit die Phrase geschafft und die Leiste geladen ist. */
  hit(phrase: number | null, timeMs: number): boolean {
    if (phrase === null || --this.remaining[phrase]! !== 0) return false
    const level = Math.min(1, this.levelAt(timeMs) + PHRASE_CHARGE)
    if (this.active) this.endMeasure = this.measureAt(timeMs) + level * FULL_BAR_MEASURES
    else this.charge = level
    return true
  }

  miss(phrase: number | null): void {
    if (phrase !== null) this.remaining[phrase] = Infinity
  }

  overstrum(timeMs: number): void {
    this.phrases.forEach(({ startMs, endMs }, phrase) => {
      if (timeMs >= startMs && timeMs < endMs) this.miss(phrase)
    })
  }

  /** false, wenn die Leiste nicht reicht oder Star Power schon läuft. */
  activate(timeMs: number): boolean {
    if (this.active || this.charge < ACTIVATE_FROM) return false
    this.endMeasure = this.measureAt(timeMs) + this.charge * FULL_BAR_MEASURES
    return true
  }

  end(): void {
    this.endMeasure = null
    this.charge = 0
  }

  private measureAt(timeMs: number): number {
    return convert(this.points, 'timeMs', 'measure', timeMs)
  }
}
