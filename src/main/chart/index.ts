// Adapter um scan-chart: Liedordner im Clone-Hero-Format → Chart.
import { defaultIniChartModifiers, noteFlags, noteTypes, parseChartFile, scanChartFolder } from 'scan-chart'
import { DIFFICULTIES, INSTRUMENTS } from '../../shared/types'
import type { Chart, Instrument, Note, Track } from '../../shared/types'

export interface SongFile { fileName: string; data: Uint8Array }

type ParsedChart = ReturnType<typeof parseChartFile>
type ParsedTrack = ParsedChart['trackData'][number]

/** Der erste Eintrag mit Noten gewinnt. */
const SOURCES: Record<Instrument, ParsedTrack['instrument'][]> = {
  guitar: ['guitar'],
  rhythm: ['rhythm', 'guitarcoop', 'bass'],
  drums: ['drums'],
}
const MAX_BEATS = 100_000 // Schutz vor kaputten Dateien, reicht für mehrere Stunden Musik

/** Wirft einen Error mit verständlicher Meldung, wenn der Ordner keine spielbaren Noten enthält. */
export function toChart(files: SongFile[], songId: string): Chart {
  const file = findChartFile(files)
  // Nur die .ini übergeben: Sonst liest scan-chart die Noten doppelt und bildet Prüfsummen über die Musik.
  const ini = scanChartFolder(files.filter((f) => /\.ini$/i.test(f.fileName)), { includeMd5: false, includeBTrack: false })
  const parsed = parse(file, ini)

  // Positiv = Noten später (wiki.clonehero.net, songini-guide). `Offset` zählt nur ohne `delay`, wie in YARG.
  const offsetMs = ini.delay || parsed.metadata.delay || 0

  const tracks = INSTRUMENTS.flatMap((instrument) => {
    const charted = parsed.trackData.filter((track) => track.noteEventGroups.length > 0)
    const source = SOURCES[instrument].find((name) => charted.some((track) => track.instrument === name))
    return DIFFICULTIES.flatMap((difficulty): Track[] => {
      const track = charted.find((t) => t.instrument === source && t.difficulty === difficulty)
      if (!track) return []
      const notes = toNotes(track, parsed.resolution, offsetMs)
      const starPhrases = track.starPowerSections.map(({ msTime, msLength }) => (
        { startMs: msTime + offsetMs, endMs: msTime + msLength + offsetMs }
      ))
      return notes.length > 0 ? [{ instrument, difficulty, notes, starPhrases }] : []
    })
  })
  if (tracks.length === 0) throw new Error(`${file.fileName} enthält keine Noten für Gitarre, Rhythmusgitarre oder Schlagzeug.`)

  let durationMs = ini.song_length ?? 0
  for (const note of tracks.flatMap((track) => track.notes)) durationMs = Math.max(durationMs, note.timeMs + note.durationMs)
  if (!Number.isFinite(durationMs)) throw new Error(`${file.fileName} enthält ungültige Zeitangaben.`)

  return {
    songId,
    durationMs,
    beats: toBeats(parsed, offsetMs, durationMs, file.fileName),
    sections: parsed.sections.map(({ msTime, name }) => ({ timeMs: msTime + offsetMs, name })),
    tracks,
  }
}

/** Gleiche Reihenfolge wie scan-chart, damit die Noten zum chartHash passen: notes.mid, notes.chart, andere .mid, andere .chart. */
function findChartFile(files: SongFile[]): SongFile {
  const file = files.find((f) => f.fileName === 'notes.mid')
    ?? files.find((f) => f.fileName === 'notes.chart')
    ?? files.find((f) => /\.mid$/i.test(f.fileName))
    ?? files.find((f) => /\.chart$/i.test(f.fileName))
  if (!file) throw new Error('Im Liedordner fehlt notes.chart oder notes.mid.')
  return file
}

function parse(file: SongFile, ini: Partial<typeof defaultIniChartModifiers>): ParsedChart {
  // Ohne song.ini sind die Werte undefined und würden die Standardwerte überschreiben (alle Noten würden ein Akkord).
  const modifiers = Object.fromEntries(Object.entries(defaultIniChartModifiers)
    .map(([key, value]) => [key, ini[key as keyof typeof ini] ?? value]))
  try {
    return parseChartFile(file.data, /\.mid$/i.test(file.fileName) ? 'mid' : 'chart', modifiers)
  } catch (cause) { // scan-chart wirft auch bloße Strings
    throw new Error(`${file.fileName} ist beschädigt oder leer: ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
  }
}

function toNotes(track: ParsedTrack, resolution: number, offsetMs: number): Note[] {
  return track.noteEventGroups.flatMap((group): Note[] => {
    const { tick, msTime, flags } = group[0]!
    const phrase = track.starPowerSections.findIndex((s) => tick >= s.tick && tick < s.tick + s.length)
    const common = { timeMs: msTime + offsetMs, starPhrase: phrase === -1 ? null : phrase }
    if (track.instrument === 'drums') { // doppelte Pads hat scan-chart schon zusammengefasst
      // shortcut: liegen Kick und Double Kick auf demselben Tick, liefert scan-chart nur die Double Kick und beide entfallen; dort beheben, falls es stört
      return group.filter((n) => !(n.flags & noteFlags.doubleKick))
        .map((n) => ({ ...common, durationMs: 0, durationBeats: 0, lanes: [n.type - noteTypes.kick], kind: 'strum' }))
    }
    return [{
      ...common,
      durationMs: Math.max(...group.map((n) => n.msLength)),
      durationBeats: Math.max(...group.map((n) => n.length)) / resolution,
      lanes: group.filter((n) => n.type !== noteTypes.open).map((n) => n.type - noteTypes.green).sort((a, b) => a - b),
      kind: flags & noteFlags.tap ? 'tap' : flags & noteFlags.hopo ? 'hopo' : 'strum',
    }]
  })
}

/** Ein Schlag ist der Nenner der Taktart (7/8 = 7 Achtel). Ein Taktwechsel beginnt immer einen neuen Takt. */
function toBeats({ tempos, timeSignatures, resolution }: ParsedChart, offsetMs: number, endMs: number, fileName: string): Chart['beats'] {
  const beats: Chart['beats'] = []
  let tempoIndex = 0
  for (const [i, signature] of timeSignatures.entries()) {
    const step = (resolution * 4) / signature.denominator
    const endTick = timeSignatures[i + 1]?.tick ?? Infinity
    for (let n = 0; signature.tick + n * step < endTick; n++) {
      const tick = signature.tick + n * step
      while (tempos[tempoIndex + 1] && tempos[tempoIndex + 1]!.tick <= tick) tempoIndex++
      const tempo = tempos[tempoIndex]!
      const timeMs = tempo.msTime + ((tick - tempo.tick) * 60_000) / (tempo.beatsPerMinute * resolution) + offsetMs
      if (timeMs > endMs) return beats
      if (beats.length === MAX_BEATS) throw new Error(`${fileName} enthält ungültige Takt- oder Tempoangaben.`)
      beats.push({ timeMs, measureStart: n % signature.numerator === 0 })
    }
  }
  return beats
}
