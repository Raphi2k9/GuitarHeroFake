// Regeln für E-Gitarre und Akustik-/Rhythmusgitarre.
import type { Chart, Engine, GameInput, InputAction, Note, Track } from '../types.ts'
import { HIT_WINDOW_MS, Scoring, STRUM_AFTER_AUTO_HIT_MS, STRUM_BEFORE_GRIP_MS, sustainEndMs } from './scoring.ts'

const FRETS: InputAction[] = ['fret0', 'fret1', 'fret2', 'fret3', 'fret4']

export function createGuitarEngine(track: Track, chart: Chart): Engine {
  const { notes } = track
  const scoring = new Scoring(track, chart)
  const held = new Set<number>()
  const queue: GameInput[] = []
  let clock = -Infinity
  let next = 0    // erste offene Note, alle davor sind entschieden
  let arrived = 0 // erste Note, deren Zeitpunkt noch nicht vorbei ist
  let strum: { timeMs: number; free: boolean } | null = null // wartet noch auf den passenden Griff
  let lastAutoHitMs = -Infinity

  function fitsGrip({ lanes }: Note): boolean {
    if (lanes.length === 1) return Math.max(...held) === lanes[0]
    return held.size === lanes.length && lanes.every((lane) => held.has(lane))
  }

  function hit(index: number, timeMs: number): void {
    while (next < index) scoring.miss(next++, timeMs)
    scoring.hit(next++, timeMs)
    strum = null
  }

  /** Trifft die früheste passende Note im Fenster um den Anschlag. */
  function hitByStrum(strumMs: number, timeMs: number): boolean {
    for (let i = next; i < notes.length && notes[i]!.timeMs <= strumMs + HIT_WINDOW_MS; i++) {
      if (notes[i]!.timeMs < strumMs - HIT_WINDOW_MS || !fitsGrip(notes[i]!)) continue
      hit(i, timeMs)
      return true
    }
    return false
  }

  /** Hammer-on und Tap: Ein neuer Griff trifft sofort, ein schon liegender erst zum Zeitpunkt der Note. */
  function hitByGrip(timeMs: number, gripChanged: boolean): void {
    for (let i = next; i < notes.length; i++) {
      const note = notes[i]!
      // Nur die früheste Note darf zu früh kommen, sonst überspringt jeder Fingerwechsel die eigentliche Note.
      if (note.timeMs > timeMs + (gripChanged && i === next ? HIT_WINDOW_MS : 0)) return
      if (note.timeMs < timeMs - HIT_WINDOW_MS || !fitsGrip(note)) continue
      // Übersprungene Noten setzen die Combo auf 0, danach braucht ein Hammer-on wieder einen Anschlag.
      if (note.kind === 'tap' || (note.kind === 'hopo' && i === next && scoring.state.combo > 0)) {
        hit(i, timeMs)
        lastAutoHitMs = timeMs
      }
      return // passt, wartet aber auf den Anschlag
    }
  }

  function failStrum(timeMs: number): void {
    if (strum && !strum.free) scoring.overstrum(timeMs)
    strum = null
  }

  function missDeadlineMs(note: Note): number {
    const deadline = note.timeMs + HIT_WINDOW_MS
    const waiting = strum && Math.abs(note.timeMs - strum.timeMs) <= HIT_WINDOW_MS
    return waiting ? Math.max(deadline, strum!.timeMs + STRUM_BEFORE_GRIP_MS) : deadline
  }

  /** Führt der Reihe nach alles aus, was ohne Eingabe vor `timeMs` passiert.
   *  Was genau auf `timeMs` fällt, wartet: Eingaben zur selben Zeit gehen vor. */
  function advance(timeMs: number): void {
    for (;;) {
      let due = Infinity
      let run: (at: number) => void = () => {}
      const consider = (at: number, action: (at: number) => void) => {
        if (at < due) { due = at; run = action }
      }
      for (const i of scoring.sustains.keys()) consider(sustainEndMs(notes[i]!), (at) => scoring.endSustain(i, at))
      consider(scoring.starPowerEndMs, (at) => scoring.endStarPower(at))
      if (strum) consider(strum.timeMs + STRUM_BEFORE_GRIP_MS, failStrum)
      if (arrived < notes.length) consider(notes[arrived]!.timeMs, (at) => { arrived++; hitByGrip(at, false) })
      if (next < notes.length) {
        consider(missDeadlineMs(notes[next]!), (at) => { scoring.miss(next++, at); hitByGrip(at, false) })
      }
      const at = Math.max(clock, due)
      if (at >= timeMs) break
      clock = at
      run(at)
    }
    clock = Math.max(clock, timeMs)
  }

  function handle({ action, down }: GameInput, timeMs: number): void {
    if (action === 'strum' && down) {
      failStrum(timeMs)
      if (hitByStrum(timeMs, timeMs)) return
      strum = { timeMs, free: timeMs - lastAutoHitMs <= STRUM_AFTER_AUTO_HIT_MS }
      // Keine Note in Reichweite: nicht erst auf einen Griff warten, der Fehlton soll sofort kommen.
      const reachMs = timeMs + STRUM_BEFORE_GRIP_MS + HIT_WINDOW_MS
      if (next >= notes.length || notes[next]!.timeMs > reachMs) failStrum(timeMs)
      return
    }
    if (action === 'starPower' && down) return scoring.activateStarPower(timeMs)
    const lane = FRETS.indexOf(action)
    if (lane < 0 || held.has(lane) === down) return
    if (down) held.add(lane)
    else held.delete(lane)
    for (const i of scoring.sustains.keys()) {
      if (notes[i]!.lanes.some((l) => !held.has(l))) scoring.endSustain(i, timeMs)
    }
    if (!strum || !hitByStrum(strum.timeMs, timeMs)) hitByGrip(timeMs, true)
  }

  return {
    state: scoring.state,
    noteStates: scoring.noteStates,
    input(input) { queue.push(input) },
    update(timeMs) {
      queue.sort((a, b) => a.timeMs - b.timeMs)
      while (queue.length > 0 && queue[0]!.timeMs <= timeMs) {
        const input = queue.shift()!
        // shortcut: Eingaben von vor dem letzten update() zählen ab dort. Zurückrechnen erst, wenn das spürbar wird.
        const at = Math.max(clock, input.timeMs)
        advance(at)
        handle(input, at)
      }
      advance(timeMs)
      return scoring.flush(clock)
    },
    result: () => scoring.result(),
  }
}
