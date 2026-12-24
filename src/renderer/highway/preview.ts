// Vorschau der Notenbahn, nur mit `npm run dev`: http://localhost:5173/highway/preview.html
// Nicht im fertigen Spiel, weil der Build nur index.html kennt.
// ?speed=1–10  Notentempo   ?notes=2000  so viele Noten, viermal so dicht   ?at=12500  Zeit anhalten (ms)   ?instrument=drums|rhythm   ?star  Star Power   ?reduce  weniger Effekte
import {
  NOTE_HELD, NOTE_HIT, NOTE_MISSED, NOTE_PENDING,
  INSTRUMENTS, type Chart, type EngineEvent, type EngineState, type Note, type Track,
} from '../../shared/types'
import { createHighway } from './index'

const params = new URLSearchParams(location.search)
const noteCount = Number(params.get('notes') ?? 56)
const noteSpeed = Number(params.get('speed') ?? 5)
const frozenAt = params.get('at')
const instrument = INSTRUMENTS.find((name) => name === params.get('instrument')) ?? 'guitar'

const BEAT_MS = 500
const FIRST = 4
const STEP_MS = params.has('notes') ? BEAT_MS / 4 : BEAT_MS
const PHRASES = [8, 32] // wie im Testlied: je 4 Schläge ab hier

// Takt 1–2 wie im Testlied (scripts/make-test-song.mjs), Takt 3–4 mit dem, was dort fehlt: Tap und Leersaite.
const PATTERN: { lanes: number[]; kind?: Note['kind']; steps?: number }[] = [
  { lanes: [0] }, { lanes: [1] }, { lanes: [2] }, { lanes: [1], kind: 'hopo' },
  { lanes: [0, 4] }, { lanes: [2], steps: 1.5 }, { lanes: [3] }, { lanes: [0, 4] },
  { lanes: [] }, { lanes: [3], kind: 'tap' }, { lanes: [4], kind: 'tap' }, { lanes: [], kind: 'hopo' },
  { lanes: [0, 1, 2] }, { lanes: [], steps: 1 }, { lanes: [3], kind: 'hopo' }, { lanes: [1, 3], steps: 0.75 },
]
// Bassdrum auf jedem Viertel, abwechselnd allein und zusammen mit einem Pad oder zweien
const DRUM_PATTERN = [[0], [1], [0, 2], [3], [0, 1, 4], [2], [0, 3], [4]]
const notes: Note[] = Array.from({ length: noteCount }, (_, i): Note[] => {
  const drums = instrument === 'drums'
  const { lanes, kind = 'strum', steps = 0 } = drums ? { lanes: DRUM_PATTERN[i % DRUM_PATTERN.length]! } : PATTERN[i % PATTERN.length]!
  const timeMs = FIRST * BEAT_MS + i * STEP_MS
  const phrase = PHRASES.findIndex((beat) => timeMs >= beat * BEAT_MS && timeMs < (beat + 4) * BEAT_MS)
  const note: Note = {
    timeMs, lanes, kind, durationMs: steps * STEP_MS, durationBeats: (steps * STEP_MS) / BEAT_MS,
    starPhrase: phrase < 0 ? null : phrase,
  }
  return drums ? lanes.map((lane) => ({ ...note, lanes: [lane] })) : [note]
}).flat()
const durationMs = notes.at(-1)!.timeMs + 2000
const track: Track = {
  instrument, difficulty: 'expert', notes,
  starPhrases: PHRASES.map((beat) => ({ startMs: beat * BEAT_MS, endMs: (beat + 4) * BEAT_MS })),
}
const chart: Chart = {
  songId: 'preview', durationMs, sections: [], tracks: [track],
  beats: Array.from({ length: Math.ceil(durationMs / BEAT_MS) }, (_, i) => ({ timeMs: i * BEAT_MS, measureStart: i % 4 === 0 })),
}

// Statt der Spiellogik (#4): jede siebte Note geht daneben, alle anderen treffen genau.
const noteStates = new Uint8Array(notes.length)
const held = [false, false, false, false, false]
const events: EngineEvent[] = []
const state: EngineState = {
  score: 0, combo: 0, maxCombo: 0, multiplier: 1, hits: 0, misses: 0, starPower: 0, starPowerActive: params.has('star'),
}
function simulate(timeMs: number): void {
  events.length = 0
  held.fill(false)
  notes.forEach((note, i) => {
    const missed = i % 7 === 6
    let next = NOTE_PENDING
    if (missed) next = timeMs > note.timeMs + 100 ? NOTE_MISSED : NOTE_PENDING
    else if (timeMs >= note.timeMs) next = timeMs < note.timeMs + note.durationMs ? NOTE_HELD : NOTE_HIT
    if (noteStates[i] === NOTE_PENDING && (next === NOTE_HIT || next === NOTE_HELD)) {
      events.push({ type: 'hit', noteIndex: i, timeMs: note.timeMs })
    }
    noteStates[i] = next
    if (!missed && timeMs >= note.timeMs - 60 && timeMs <= note.timeMs + Math.max(80, note.durationMs)) {
      for (const lane of note.lanes) held[lane] = true
    }
  })
}

const canvas = document.querySelector('canvas')!
const output = document.querySelector('output')!
const highway = createHighway(canvas, track, chart, { noteSpeed, reduceEffects: params.has('reduce') })
window.addEventListener('resize', () => highway.resize(window.innerWidth, window.innerHeight))

const gl = canvas.getContext('webgl2')!
const gpuInfo = gl.getExtension('WEBGL_debug_renderer_info')
const gpu = gpuInfo ? gl.getParameter(gpuInfo.UNMASKED_RENDERER_WEBGL) : ''

const startedAt = performance.now()
let frames = 0
let countedFrom = startedAt
function frame(now: number): void {
  const timeMs = frozenAt === null ? Math.max(0, now - startedAt) % durationMs : Number(frozenAt)
  simulate(timeMs)
  highway.render({ timeMs, held, noteStates, state, events })
  frames++
  if (now - countedFrom >= 1000) {
    const fps = (frames * 1000) / (now - countedFrom)
    output.textContent = `${fps.toFixed(1)} FPS · ${canvas.width}×${canvas.height} · ${notes.length} notes · ${gpu}`
    frames = 0
    countedFrom = now
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
