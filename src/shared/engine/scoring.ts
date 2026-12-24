// Konstanten, Punkte, Combo und Sterne für alle Instrumente.
import { NOTE_HELD, NOTE_HIT, NOTE_MISSED } from '../types.ts'
import type { Chart, EngineEvent, EngineState, GameResult, Note, Track } from '../types.ts'
import { STAR_POWER_FACTOR, StarPower } from './starpower.ts'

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
  private readonly starPower: StarPower
  private events: EngineEvent[] = []
  private points = 0

  constructor(track: Track, chart: Chart) {
    this.notes = track.notes
    this.starPower = new StarPower(track, chart)
    this.noteStates = new Uint8Array(track.notes.length)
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
    if (this.starPower.hit(note.starPhrase, timeMs)) this.events.push({ type: 'starPhrase', timeMs })
  }

  miss(noteIndex: number, timeMs: number): void {
    this.state.misses++
    this.setCombo(0, timeMs)
    this.noteStates[noteIndex] = NOTE_MISSED
    this.events.push({ type: 'miss', noteIndex, timeMs })
    this.starPower.miss(this.notes[noteIndex]!.starPhrase)
  }

  /** Anschlag oder Schlag ohne passende Note. */
  overstrum(timeMs: number): void {
    this.setCombo(0, timeMs)
    this.events.push({ type: 'overstrum', timeMs })
    this.starPower.overstrum(timeMs)
    for (const noteIndex of this.sustains.keys()) this.endSustain(noteIndex, timeMs)
  }

  endSustain(noteIndex: number, timeMs: number): void {
    this.settle(timeMs)
    this.sustains.delete(noteIndex)
    this.noteStates[noteIndex] = NOTE_HIT
    this.events.push({ type: 'sustainEnd', timeMs })
  }

  activateStarPower(timeMs: number): void {
    if (!this.starPower.activate(timeMs)) return
    this.updateMultiplier(timeMs)
    this.events.push({ type: 'starPowerOn', timeMs })
  }

  /** Zu diesem Zeitpunkt muss das Instrument `endStarPower` aufrufen, Infinity ohne laufende Star Power. */
  get starPowerEndMs(): number {
    return this.starPower.endMs
  }

  endStarPower(timeMs: number): void {
    this.starPower.end()
    this.updateMultiplier(timeMs)
    this.events.push({ type: 'starPowerOff', timeMs })
  }

  /** Bringt `state.score` und die Star-Power-Leiste auf den Stand von `timeMs` und gibt die neuen Ereignisse zurück. */
  flush(timeMs: number): EngineEvent[] {
    // Laufende Haltepunkte nur anzeigen, nicht verbuchen: sonst hinge die Rundung von der Bildrate ab.
    this.state.score = Math.round(this.points + this.openSustainPoints(timeMs))
    this.state.starPower = this.starPower.levelAt(timeMs)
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
    this.state.combo = combo
    this.state.maxCombo = Math.max(this.state.maxCombo, combo)
    this.updateMultiplier(timeMs)
  }

  private updateMultiplier(timeMs: number): void {
    this.settle(timeMs) // bis hierher gilt der alte Multiplikator
    this.state.starPowerActive = this.starPower.active
    this.state.multiplier = multiplierFor(this.state.combo) * (this.starPower.active ? STAR_POWER_FACTOR : 1)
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
