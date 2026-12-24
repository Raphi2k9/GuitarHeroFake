// Liederbibliothek: findet Liedordner, merkt sich die gelesenen Metadaten und liefert Audio und Cover über song://.
import { app, dialog, net, protocol, shell } from 'electron'
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { scanChartFolder } from 'scan-chart'
import { z } from 'zod'
import { DIFFICULTIES, INSTRUMENTS, type Chart, type SongMeta, type StemName } from '../shared/types'
import { toChart, type SongFile } from './chart'
import { allowSongsDir, getSettings } from './settings'

const NOTES = /^notes\.(chart|mid)$/i
const INI = /^song\.ini$/i
const COVER = /^album\.(png|jpe?g)$/i
const AUDIO_EXTENSIONS = ['.ogg', '.opus', '.mp3', '.wav'] // liegt eine Spur mehrfach vor, gewinnt die erste
const NOT_PLAYED = ['preview', 'crowd']

// Liedordner sind nicht vertrauenswürdig
const MB = 1024 * 1024
const MAX_BYTES = { notes: 10 * MB, ini: 32 * 1024, audio: 500 * MB, cover: 20 * MB }
const MAX_DEPTH = 10
const MAX_TEXT = 300

/** Erhöhen, wenn sich ändert, was `readInfo` oder `toChart` aus denselben Dateien macht. */
const CACHE_VERSION = 1

const infoSchema = z.object({
  id: z.string(),
  title: z.string(), artist: z.string(), album: z.string().optional(), charter: z.string().optional(),
  durationMs: z.number(), previewStartMs: z.number(),
  available: z.partialRecord(z.enum(INSTRUMENTS), z.array(z.enum(DIFFICULTIES))),
})
/** Alles, was in Notendatei und song.ini steht. Nur das ist teuer zu lesen und wird zwischengespeichert. */
type SongInfo = z.infer<typeof infoSchema>
const cacheSchema = z.object({
  version: z.string(),
  folders: z.record(z.string(), z.object({ stamp: z.string(), result: z.union([infoSchema, z.object({ error: z.string() })]) })),
})
type Cache = z.infer<typeof cacheSchema>

interface SourceFile { name: string; path: string; size: number; mtimeMs: number }
interface Song { meta: SongMeta; dir: string; notes: SourceFile[]; media: Map<string, string> } // Dateiname → Pfad
interface Library { userDir: string; songs: Map<string, Song> }

let library: Promise<Library> | undefined

export function registerSongProtocol(): void {
  protocol.handle('song', async (request) => {
    const path = await findMedia(request.url)
    if (!path) return new Response(null, { status: 404 })
    try {
      return await net.fetch(pathToFileURL(path).href, { headers: request.headers })
    } catch (error) { // Datei seit dem Einlesen gelöscht
      console.warn(`Lieddatei nicht lesbar: ${path}`, error)
      return new Response(null, { status: 404 })
    }
  })
}

export async function listSongs(): Promise<SongMeta[]> { return toList(await getLibrary()) }

export async function rescanSongs(): Promise<SongMeta[]> { return toList(await getLibrary(true)) }

export async function openSongsFolder(): Promise<void> {
  const dir = await userSongsDir()
  // openPath würde eine Datei ausführen
  if (!(await stat(dir)).isDirectory()) throw new Error(`Kein Ordner: ${dir}`)
  const error = await shell.openPath(dir)
  if (error) throw new Error(error)
}

/** Gibt nur die Auswahl zurück. Gespeichert wird sie über `saveSettings`. */
export async function chooseSongsFolder(): Promise<string | null> {
  const { filePaths } = await dialog.showOpenDialog({
    defaultPath: await userSongsDir(),
    properties: ['openDirectory', 'createDirectory'],
  })
  const dir = filePaths[0] ?? null
  if (dir) allowSongsDir(dir)
  return dir
}

export async function loadChart(songId: string): Promise<Chart> {
  const song = (await getLibrary()).songs.get(songId)
  if (!song) throw new Error(`Lied nicht gefunden: ${songId}`)
  return toChart(await readNotes(song.notes), songId)
}

/** Liest beim ersten Aufruf ein, danach nur bei `rescan` oder wenn in den Einstellungen ein anderer Ordner steht. */
async function getLibrary(rescan = false): Promise<Library> {
  const userDir = await userSongsDir()
  const previous = library
  if (previous && !rescan && (await previous).userDir === userDir) return previous
  // Hat inzwischen ein anderer Aufruf das Einlesen gestartet, dessen Ergebnis nehmen
  if (library !== previous) return library!
  // Nie zwei Läufe gleichzeitig: Beide schreiben denselben Zwischenspeicher
  library = (async () => {
    await previous
    return scan(userDir)
  })()
  return library
}

function toList({ songs }: Library): SongMeta[] { return [...songs.values()].map((song) => song.meta) }

async function userSongsDir(): Promise<string> {
  const { songsDir } = await getSettings()
  if (songsDir) return songsDir
  const dir = join(app.getPath('music'), 'GuitarHeroFake')
  await mkdir(dir, { recursive: true }).catch((error: unknown) => console.warn(`Songordner nicht angelegt: ${dir}`, error))
  return dir
}

async function findMedia(url: string): Promise<string | undefined> {
  try {
    const { host, pathname } = new URL(url)
    return (await getLibrary()).songs.get(host)?.media.get(decodeURIComponent(pathname.slice(1)))
  } catch { return undefined } // ungültige URL
}

async function scan(userDir: string): Promise<Library> {
  const cacheFile = join(app.getPath('userData'), 'songs-cache.json')
  const version = `${app.getVersion()}/${CACHE_VERSION}`
  const oldCache = await readCache(cacheFile, version)
  const cache: Cache = { version, folders: {} }
  const songs = new Map<string, Song>()

  // Mitgelieferte zuerst: Bei doppelten Liedern gewinnt das erste
  const bundledDir = app.isPackaged ? join(process.resourcesPath, 'songs') : join(__dirname, '../../songs')
  for (const root of [bundledDir, userDir]) {
    for await (const { dir, names } of walk(root)) {
      if (!names.some((name) => NOTES.test(name))) continue
      try {
        const song = await readSong(dir, names, oldCache, cache)
        const existing = songs.get(song.meta.id)
        if (existing) console.warn(`Doppeltes Lied übersprungen: ${dir} (wie ${existing.dir})`)
        else songs.set(song.meta.id, song)
      } catch (error) {
        console.warn(`Liedordner übersprungen: ${dir}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }

  await writeCache(cacheFile, cache)
  return { userDir, songs }
}

/** Alle Ordner ab `dir`. Verknüpfungen gelten hier weder als Datei noch als Ordner und werden nie verfolgt. */
async function* walk(dir: string, depth = 0): AsyncGenerator<{ dir: string; names: string[] }> {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch (error) {
    console.warn(`Ordner nicht lesbar: ${dir}: ${String(error)}`)
    return
  }
  entries.sort((a, b) => (a.name < b.name ? -1 : 1))
  yield { dir, names: entries.filter((entry) => entry.isFile()).map((entry) => entry.name) }
  if (depth === MAX_DEPTH) return
  for (const entry of entries) if (entry.isDirectory()) yield* walk(join(dir, entry.name), depth + 1)
}

async function readSong(dir: string, names: string[], oldCache: Cache, cache: Cache): Promise<Song> {
  const files = (pattern: RegExp, maxBytes: number) => statFiles(dir, names.filter((name) => pattern.test(name)), maxBytes)
  const audio = pickAudio(names)
  if (audio.length === 0) throw new Error('keine Audiodatei')
  const [notes, ini, cover] = await Promise.all([
    files(NOTES, MAX_BYTES.notes), files(INI, MAX_BYTES.ini), files(COVER, MAX_BYTES.cover),
    statFiles(dir, audio.map(({ file }) => file), MAX_BYTES.audio),
  ])

  const noteFiles = [...notes, ...ini]
  const stamp = JSON.stringify(noteFiles.map(({ name, size, mtimeMs }) => [name, size, mtimeMs]))
  let entry = oldCache.folders[dir]
  if (entry?.stamp !== stamp) entry = { stamp, result: await readInfo(basename(dir), noteFiles) }
  cache.folders[dir] = entry
  if ('error' in entry.result) throw new Error(entry.result.error)

  const info = entry.result
  const media = new Map([...audio.map(({ file }) => file), ...cover.slice(0, 1).map(({ name }) => name)]
    .map((name) => [name, join(dir, name)]))
  const url = (name: string) => `song://${info.id}/${encodeURIComponent(name)}`
  return {
    dir, notes: noteFiles, media,
    meta: {
      ...info,
      ...(cover[0] && { coverUrl: url(cover[0].name) }),
      stems: audio.map(({ stem, file }) => ({ name: stem, url: url(file) })),
    },
  }
}

async function statFiles(dir: string, names: string[], maxBytes: number): Promise<SourceFile[]> {
  return Promise.all(names.map(async (name) => {
    const path = join(dir, name)
    const { size, mtimeMs } = await stat(path)
    if (size > maxBytes) throw new Error(`${name} ist zu groß`)
    return { name, path, size, mtimeMs }
  }))
}

function pickAudio(names: string[]): { stem: StemName; file: string }[] {
  const files = new Map<string, string>() // Spur → Datei
  for (const extension of AUDIO_EXTENSIONS) {
    for (const file of names.filter((name) => extname(name).toLowerCase() === extension)) {
      const track = basename(file, extname(file)).toLowerCase()
      if (!NOT_PLAYED.includes(track) && !files.has(track)) files.set(track, file)
    }
  }
  return [...files].map(([track, file]) => ({ stem: toStem(track), file }))
}

function toStem(track: string): StemName {
  if (track === 'song' || track === 'guitar' || track === 'rhythm') return track
  if (track === 'bass') return 'rhythm'
  return /^drums(_[1-4])?$/.test(track) ? 'drums' : 'other'
}

async function readNotes(files: SourceFile[]): Promise<SongFile[]> {
  return Promise.all(files.map(async ({ name, path }) => ({ fileName: name, data: await readFile(path) })))
}

async function readInfo(folderName: string, noteFiles: SourceFile[]): Promise<Cache['folders'][string]['result']> {
  const files = await readNotes(noteFiles) // Lesefehler nicht zwischenspeichern, beim nächsten Mal kann es klappen
  try {
    // Über toChart, damit `available` immer dem entspricht, was loadChart später liefert
    const chart = toChart(files, '')
    const scanned = scanChartFolder(files, { includeMd5: false, includeBTrack: false })
    if (!scanned.chartHash) throw new Error(scanned.folderIssues.find((issue) => issue.folderIssue === 'badChart')?.description)

    const available: SongInfo['available'] = {}
    for (const { instrument, difficulty } of chart.tracks) (available[instrument] ??= []).push(difficulty)
    const previewMs = scanned.preview_start_time ?? 0
    const album = cleanText(scanned.album, 'Unknown Album')
    const charter = cleanText(scanned.charter, 'Unknown Charter')
    return {
      id: scanned.chartHash,
      title: cleanText(scanned.name, 'Unknown Name') || folderName,
      artist: cleanText(scanned.artist, 'Unknown Artist'),
      ...(album && { album }),
      ...(charter && { charter }),
      durationMs: chart.durationMs,
      previewStartMs: Number.isFinite(previewMs) ? Math.max(0, previewMs) : 0,
      available,
    }
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

/** Ohne Formatierungs-Tags wie <color=#fff>, die scan-chart nur aus song.ini entfernt. `placeholder` setzt scan-chart für fehlende Werte ein. */
function cleanText(text: string | undefined, placeholder: string): string {
  if (!text || text === placeholder) return ''
  return text.replace(/<\/?(?:#|(?:color|size|b|i|u|s|sub|sup|br|font|mark|gradient|alpha|material|sprite)\b)[^<>]*>/gi, '').trim().slice(0, MAX_TEXT)
}

async function readCache(file: string, version: string): Promise<Cache> {
  try {
    const cache = cacheSchema.parse(JSON.parse(await readFile(file, 'utf8')))
    if (cache.version === version) return cache
  } catch { /* fehlt oder beschädigt: alles neu lesen */ }
  return { version, folders: {} }
}

async function writeCache(file: string, cache: Cache): Promise<void> {
  try {
    await writeFile(`${file}.tmp`, JSON.stringify(cache))
    await rename(`${file}.tmp`, file)
  } catch (error) {
    console.warn('Zwischenspeicher der Lieder nicht geschrieben:', error)
  }
}
