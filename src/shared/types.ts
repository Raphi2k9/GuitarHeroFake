export const INSTRUMENTS = ['guitar', 'rhythm', 'drums'] as const
export type Instrument = (typeof INSTRUMENTS)[number]
export const DIFFICULTIES = ['easy', 'medium', 'hard', 'expert'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]

/** Gitarre: ein Akkord = EINE Note mit mehreren lanes (0 grün … 4 orange), [] = Leersaite.
 *  Schlagzeug: jeder Schlag = eigene Note mit genau einer lane (0 Kick, 1 rot, 2 gelb, 3 blau, 4 grün). */
export interface Note {
  timeMs: number
  durationMs: number      // 0 = nicht gehalten
  durationBeats: number
  lanes: number[]         // aufsteigend sortiert
  kind: 'strum' | 'hopo' | 'tap'
  starPhrase: number | null // Index in Track.starPhrases
}
export interface Track {
  instrument: Instrument
  difficulty: Difficulty
  notes: Note[]           // nach timeMs sortiert
  starPhrases: { startMs: number; endMs: number }[]
}
export interface Chart {
  songId: string
  durationMs: number
  beats: { timeMs: number; measureStart: boolean }[]
  sections: { timeMs: number; name: string }[]
  tracks: Track[]
}

export type StemName = 'song' | 'guitar' | 'rhythm' | 'drums' | 'other'
export interface Stem { name: StemName; url: string } // song://<songId>/<datei>
export interface SongMeta {
  id: string              // chartHash aus scan-chart, auf allen PCs gleich
  title: string; artist: string; album?: string; charter?: string
  durationMs: number; previewStartMs: number
  coverUrl?: string
  stems: Stem[]
  available: Partial<Record<Instrument, Difficulty[]>>
}

export type InputAction =
  | 'fret0' | 'fret1' | 'fret2' | 'fret3' | 'fret4' | 'strum'
  | 'pad0' | 'pad1' | 'pad2' | 'pad3' | 'pad4'
  | 'starPower' | 'pause'
export interface GameInput { action: InputAction; down: boolean; timeMs: number }

export type EngineEvent =
  | { type: 'hit' | 'miss'; noteIndex: number; timeMs: number }
  | { type: 'overstrum' | 'sustainEnd' | 'starPhrase' | 'starPowerOn' | 'starPowerOff'; timeMs: number }
export interface EngineState {
  score: number; combo: number; maxCombo: number
  multiplier: number      // 1–4, mit Star Power verdoppelt
  hits: number; misses: number
  starPower: number       // 0–1
  starPowerActive: boolean
}
export const NOTE_PENDING = 0, NOTE_HIT = 1, NOTE_MISSED = 2, NOTE_HELD = 3
export interface Engine {
  input(input: GameInput): void
  update(timeMs: number): EngineEvent[] // alle Ereignisse seit dem letzten Aufruf
  readonly state: Readonly<EngineState>
  readonly noteStates: Uint8Array       // Index wie Track.notes
  result(): GameResult
}
export interface GameResult {
  score: number; stars: number          // 0–5
  hits: number; misses: number; maxCombo: number
  accuracy: number                      // 0–1
  fullCombo: boolean
}

export interface HighScore extends GameResult {
  songId: string; instrument: Instrument; difficulty: Difficulty
  playerName: string; dateIso: string
}
export interface Settings {
  language: 'de' | 'en'
  playerName: string
  serverUrl: string
  songsDir: string        // leer = Standardordner
  noteSpeed: number       // 1–10
  reduceEffects: 'auto' | 'on' | 'off'   // auto = wie im Betriebssystem eingestellt
  audioOffsetMs: number; videoOffsetMs: number
  volume: { master: number; music: number; effects: number } // 0–1
  keys: Record<InputAction, string[]>   // KeyboardEvent.code
}
export interface Api {            // window.api
  listSongs(): Promise<SongMeta[]>
  rescanSongs(): Promise<SongMeta[]>
  openSongsFolder(): Promise<void>
  chooseSongsFolder(): Promise<string | null>
  loadChart(songId: string): Promise<Chart>
  getSettings(): Promise<Settings>
  saveSettings(settings: Settings): Promise<void>
  getScores(songId: string): Promise<HighScore[]>
  addScore(score: HighScore): Promise<void>
}

export const DEFAULT_SETTINGS: Settings = {
  language: 'de',
  playerName: 'Spieler',
  serverUrl: '',
  songsDir: '',
  noteSpeed: 5,
  reduceEffects: 'auto',
  audioOffsetMs: 0,
  videoOffsetMs: 0,
  volume: { master: 0.8, music: 1, effects: 0.7 },
  keys: {
    fret0: ['KeyA'], fret1: ['KeyS'], fret2: ['KeyD'], fret3: ['KeyF'], fret4: ['KeyG'],
    strum: ['Enter', 'ArrowDown'],
    pad0: ['Space'], pad1: ['KeyA'], pad2: ['KeyS'], pad3: ['KeyK'], pad4: ['KeyL'],
    starPower: ['ShiftRight', 'Backspace'],
    pause: ['Escape'],
  },
}
