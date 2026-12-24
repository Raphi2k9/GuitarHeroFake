// Konstanten, Punkte, Combo und Sterne für alle Instrumente.
import { NOTE_HELD, NOTE_HIT, NOTE_MISSED } from '../types.ts'
import type { EngineEvent, EngineState, GameResult, Note } from '../types.ts'

export const HIT_WINDOW_MS = 70          // vor und nach der Note, Grenze eingeschlossen
export const STRUM_BEFORE_GRIP_MS = 50   // so lange wartet ein Anschlag auf den passenden Griff
export const STRUM_AFTER_AUTO_HIT_MS = 50 // so lange bleibt ein Anschlag nach einem Hammer-on straffrei
export const POINTS_PER_LANE = 50
export const SUSTAIN_POINTS_PER_BEAT = 25 // pro Spur
export const COMBO_PER_MULTIPLIER = 10
export const MAX_MULTIPLIER = 4
export const STAR_THRESHOLDS = [0.21, 0.46, 0.77, 1.85, 3.08] // Punkte ÷ Grundpunkte für 1–5 Sterne

export const sustainEndMs = (note: Note) => note.timeMs + note.durationMs
const laneCount = (note: Note) => Math.max(1, note.lanes.length) // Leersaite zählt wie eine Spur

/** Haltepunkte mit 1× für den Teil der Note zwischen `fromMs` und `toMs`. */
function sustainPoints(note: Note, fromMs: number, toMs: number): number {
  if (note.durationMs <= 0) return 0
  const share = Math.max(0, Math.min(toMs, sustainEndMs(note)) - fromMs) / note.durationMs
  return share * note.durationBeats * SUSTAIN_POINTS_PER_BEAT * laneCount(note)
}

export function basePoints(notes: Note[]): number {
  return notes.reduce((sum, note) =>
    sum + POINTS_PER_LANE * laneCount(note) + sustainPoints(note, note.timeMs, sustainEndMs(note)), 0)
}

export function multiplierFor(combo: number): number {
  return Math.min(MAX_MULTIPLIER, 1 + Math.floor(combo / COMBO_PER_MULTIPLIER))
}

export function starsFor(points: number, base: number): number {
  return base > 0 ? STAR_THRESHOLDS.filter((threshold) => points / base >= threshold).length : 0
}

/** Führt Buch über Treffer, Punkte und Ereignisse. Wann etwas passiert, entscheidet das Instrument. */
export class Scoring {
  readonly state: EngineState = {
    score: 0, combo: 0, maxCombo: 0, multiplier: 1, hits: 0, misses: 0, starPower: 0, starPowerActive: false,
  }
  readonly noteStates: Uint8Array
  /** Laufende gehaltene Noten: Index → bis wann ihre Punkte schon in `points` stecken. */
  readonly sustains = new Map<number, number>()
  private readonly notes: Note[]
  private events: EngineEvent[] = []
  private points = 0

  constructor(notes: Note[]) {
    this.notes = notes
    this.noteStates = new Uint8Array(notes.length)
  }

  hit(noteIndex: number, timeMs: number): void {
    const note = this.notes[noteIndex]!
    this.state.hits++
    this.setCombo(this.state.combo + 1, timeMs)
    this.points += POINTS_PER_LANE * laneCount(note) * this.state.multiplier
    const held = note.durationMs > 0 && sustainEndMs(note) > timeMs
    if (held) this.sustains.set(noteIndex, Math.max(timeMs, note.timeMs))
    this.noteStates[noteIndex] = held ? NOTE_HELD : NOTE_HIT
    this.events.push({ type: 'hit', noteIndex, timeMs })
  }

  miss(noteIndex: number, timeMs: number): void {
    this.state.misses++
    this.setCombo(0, timeMs)
    this.noteStates[noteIndex] = NOTE_MISSED
    this.events.push({ type: 'miss', noteIndex, timeMs })
  }

  /** Anschlag oder Schlag ohne passende Note. */
  overstrum(timeMs: number): void {
    this.setCombo(0, timeMs)
    this.events.push({ type: 'overstrum', timeMs })
    for (const noteIndex of this.sustains.keys()) this.endSustain(noteIndex, timeMs)
  }

  endSustain(noteIndex: number, timeMs: number): void {
    this.settle(timeMs)
    this.sustains.delete(noteIndex)
    this.noteStates[noteIndex] = NOTE_HIT
    this.events.push({ type: 'sustainEnd', timeMs })
  }

  /** Bringt `state.score` auf den Stand von `timeMs` und gibt die neuen Ereignisse zurück. */
  flush(timeMs: number): EngineEvent[] {
    // Laufende Haltepunkte nur anzeigen, nicht verbuchen: sonst hinge die Rundung von der Bildrate ab.
    this.state.score = Math.round(this.points + this.openSustainPoints(timeMs))
    const events = this.events
    this.events = []
    return events
  }

  result(): GameResult {
    const { score, hits, misses, maxCombo } = this.state
    const total = this.notes.length
    return {
      score, hits, misses, maxCombo,
      stars: starsFor(score, basePoints(this.notes)),
      accuracy: total > 0 ? hits / total : 0,
      fullCombo: total > 0 && maxCombo === total,
    }
  }

  private setCombo(combo: number, timeMs: number): void {
    this.settle(timeMs) // bis hierher gilt der alte Multiplikator
    this.state.combo = combo
    this.state.maxCombo = Math.max(this.state.maxCombo, combo)
    this.state.multiplier = multiplierFor(combo)
  }

  private openSustainPoints(timeMs: number): number {
    let points = 0
    for (const [index, sinceMs] of this.sustains) points += sustainPoints(this.notes[index]!, sinceMs, timeMs)
    return points * this.state.multiplier
  }

  private settle(timeMs: number): void {
    this.points += this.openSustainPoints(timeMs)
    for (const [index, sinceMs] of this.sustains) this.sustains.set(index, Math.max(sinceMs, timeMs))
  }
}
