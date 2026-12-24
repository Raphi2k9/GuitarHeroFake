import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { makeTestSong } from '../../scripts/make-test-song.mjs'
import { DEFAULT_SETTINGS } from '../shared/types'

const electron = vi.hoisted(() => ({ root: '', opened: [] as string[], chosen: [] as string[], handler: (_request: Request): Promise<Response> => Promise.reject(new Error('nicht registriert')) }))
vi.mock('electron', () => ({
  app: { isPackaged: true, getVersion: () => '1.0.0', getPath: (name: string) => join(electron.root, name) },
  protocol: { handle: (_scheme: string, handler: typeof electron.handler) => { electron.handler = handler } },
  net: { fetch: async (url: string) => new Response(readFileSync(fileURLToPath(url))) },
  dialog: { showOpenDialog: async () => ({ canceled: electron.chosen.length === 0, filePaths: electron.chosen }) },
  shell: { openPath: async (path: string) => { electron.opened.push(path); return '' } },
}))

let root: string
let warnings: string[]
const music = (...path: string[]) => join(root, 'music', 'GuitarHeroFake', ...path)

beforeEach(() => {
  root = electron.root = mkdtempSync(join(tmpdir(), 'lieder-'))
  electron.chosen = []
  mkdirSync(join(root, 'userData'))
  mkdirSync(join(root, 'songs'))
  vi.stubGlobal('process', Object.assign(Object.create(process), { resourcesPath: root }))
  warnings = []
  vi.spyOn(console, 'warn').mockImplementation((...args) => { warnings.push(args.join(' ')) })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  rmSync(root, { recursive: true })
})

/** Wie ein Neustart der App: Nur der Zwischenspeicher auf der Festplatte bleibt. */
async function start() {
  vi.resetModules()
  const songs = await import('./songs')
  songs.registerSongProtocol()
  return songs
}
/** Wie im Spiel: im Dialog wählen, dann speichern. */
async function useSongsDir(songsDir: string): Promise<void> {
  electron.chosen = [songsDir]
  await (await import('./songs')).chooseSongsFolder()
  await (await import('./settings')).saveSettings({ ...DEFAULT_SETTINGS, songsDir })
}
const status = async (url: string) => (await electron.handler({ url, headers: new Headers() } as Request)).status

function addSong(dir: string, title: string, files: Record<string, string> = { 'song.ogg': 'ton' }) {
  mkdirSync(dir, { recursive: true })
  const chart = `[Song]\n{\nResolution = 192\nName = "${title}"\n}\n[ExpertSingle]\n{\n0 = N 0 0\n}\n`
  for (const [name, text] of Object.entries({ 'notes.chart': chart, ...files })) writeFileSync(join(dir, name), text)
}

test('Testlied: Metadaten, Noten und Audio', async () => {
  makeTestSong(music('Metronom'))
  const { listSongs, loadChart } = await start()
  const [song, ...others] = await listSongs()
  const all = ['easy', 'medium', 'hard', 'expert']
  expect(others).toEqual([])
  expect(song).toEqual({
    id: song!.id, title: 'Metronom', artist: 'GuitarHeroFake', charter: 'make-test-song',
    durationMs: 40_000, previewStartMs: 0,
    stems: [{ name: 'song', url: `song://${song!.id}/song.wav` }],
    available: { guitar: all, rhythm: all, drums: all },
  })
  expect(await loadChart(song!.id)).toMatchObject({ songId: song!.id, durationMs: 40_000 })
  await expect(loadChart('gibtsnicht')).rejects.toThrow('Lied nicht gefunden')
  expect(await status(song!.stems[0]!.url)).toBe(200)
})

test('verschachtelt, Umlaute, Leerzeichen und Sonderzeichen im Pfad', async () => {
  addSong(music('Rock & Pöp', '80er Jahre', 'Größe #1 100%'), 'Tief', { 'Gitarre ü #1 100%.ogg': 'ton' })
  addSong(join(root, 'songs', 'Start'), 'Mitgeliefert')
  const { listSongs } = await start()
  const songs = await listSongs()
  expect(songs.map((song) => song.title)).toEqual(['Mitgeliefert', 'Tief'])
  const response = await electron.handler({ url: songs[1]!.stems[0]!.url, headers: new Headers() } as Request)
  expect(await response.text()).toBe('ton')
})

test('kaputte Ordner werden protokolliert, der Rest lädt', async () => {
  addSong(music('a kaputt'), '', { 'notes.chart': 'kein Lied', 'song.ogg': '' })
  addSong(music('b ohne Audio'), 'Stumm', { 'preview.ogg': '', 'crowd.ogg': '' })
  addSong(music('c zu groß'), 'Groß', { 'song.ogg': '', 'song.ini': ' '.repeat(70_000) })
  addSong(music('d gut'), 'Gut')
  mkdirSync(music('e leer'))
  for (const run of ['frisch', 'aus dem Zwischenspeicher']) {
    warnings = []
    const songs = await (await start()).listSongs()
    expect(songs.map((song) => song.title), run).toEqual(['Gut'])
    expect(warnings, run).toEqual([
      expect.stringMatching(/a kaputt: notes\.chart ist beschädigt/),
      expect.stringMatching(/b ohne Audio: keine Audiodatei/),
      expect.stringMatching(/c zu groß: song\.ini ist zu groß/),
    ])
  }
})

test('doppeltes Lied erscheint einmal, das mitgelieferte gewinnt', async () => {
  addSong(join(root, 'songs', 'Original'), 'Doppelt')
  addSong(music('Kopie'), 'Doppelt')
  const songs = await (await start()).listSongs()
  expect(songs).toHaveLength(1)
  expect(warnings).toEqual([expect.stringMatching(/Doppeltes Lied übersprungen: .*Kopie.*Original/)])
})

test('Spuren, Cover und Tags', async () => {
  const audio = ['song.ogg', 'song.mp3', 'guitar.opus', 'bass.wav', 'rhythm.ogg', 'drums.ogg', 'drums_1.ogg', 'drums_4.ogg', 'Keys.OGG', 'preview.ogg', 'crowd.mp3']
  addSong(music('Lied'), '<color=#fff>Bunt</color> <3', Object.fromEntries([...audio, 'album.png', 'video.mp4'].map((name) => [name, ''])))
  addSong(music('Ohne Namen'), '')
  const [song, unnamed] = await (await start()).listSongs()
  expect(song!.title).toBe('Bunt <3')
  expect(unnamed!.title).toBe('Ohne Namen')
  expect(song!.stems.map(({ name, url }) => `${name} ${url.split('/').at(-1)}`).sort()).toEqual([
    'drums drums.ogg', 'drums drums_1.ogg', 'drums drums_4.ogg', 'guitar guitar.opus',
    'other Keys.OGG', 'rhythm bass.wav', 'rhythm rhythm.ogg', 'song song.ogg',
  ])
  expect(await status(song!.coverUrl!)).toBe(200)
})

test('song:// liefert nur Dateien aus dem Index', async () => {
  addSong(music('Lied'), 'Lied', { 'song.ogg': 'ton', 'geheim.txt': 'geheim' })
  writeFileSync(music('geheim.ogg'), 'geheim')
  const [song] = await (await start()).listSongs()
  const base = `song://${song!.id}`
  expect(await status(`${base}/song.ogg`)).toBe(200)
  for (const url of [
    `${base}/../geheim.ogg`, `${base}/..%2Fgeheim.ogg`, `${base}/..%5Cgeheim.ogg`, `${base}/%2e%2e/geheim.ogg`,
    `${base}/geheim.txt`, `${base}/notes.chart`, `${base}/fehlt.ogg`, `${base}/%zz`, `${base}/`, 'song://unbekannt/song.ogg', 'song:',
  ]) expect(await status(url), url).toBe(404)
  rmSync(music('Lied', 'song.ogg'))
  expect(await status(`${base}/song.ogg`)).toBe(404)
})

test('Verknüpfungen werden nicht verfolgt', async () => {
  addSong(join(root, 'außerhalb'), 'Fremd')
  mkdirSync(music(), { recursive: true })
  symlinkSync(join(root, 'außerhalb'), music('Verknüpfung'), 'junction') // unter Windows ohne Administratorrechte
  expect(await (await start()).listSongs()).toEqual([])
})

test('Neu einlesen findet neue, geänderte und gelöschte Lieder', async () => {
  const { listSongs, rescanSongs } = await start()
  expect(await listSongs()).toEqual([])
  addSong(music('Neu'), 'Eins')
  expect(await listSongs()).toEqual([])
  expect(await Promise.all([rescanSongs(), rescanSongs()])).toEqual(Array(2).fill([expect.objectContaining({ title: 'Eins' })]))
  addSong(music('Neu'), 'Geändert')
  expect(await rescanSongs()).toEqual([expect.objectContaining({ title: 'Geändert' })])
  rmSync(music('Neu'), { recursive: true })
  expect(await rescanSongs()).toEqual([])
})

test('anderer Songordner in den Einstellungen gilt sofort, fehlender Ordner ist kein Fehler', async () => {
  addSong(join(root, 'Anderswo', 'Lied'), 'Anderswo')
  const { listSongs } = await start()
  expect(await listSongs()).toEqual([])
  await useSongsDir(join(root, 'Anderswo'))
  expect(await listSongs()).toHaveLength(1)
  await useSongsDir(join(root, 'abgesteckt'))
  expect(await listSongs()).toEqual([])
  expect(warnings).toEqual([expect.stringMatching(/Ordner nicht lesbar: .*abgesteckt/)])
})

test('Songordner öffnen und auswählen', async () => {
  const { openSongsFolder, chooseSongsFolder } = await start()
  await openSongsFolder() // legt den Standardordner an
  expect(electron.opened).toEqual([music()])
  expect(await chooseSongsFolder()).toBe(null)
  electron.chosen = [root]
  expect(await chooseSongsFolder()).toBe(root)

  writeFileSync(join(root, 'programm.exe'), '')
  await useSongsDir(join(root, 'programm.exe'))
  await expect(openSongsFolder()).rejects.toThrow('Kein Ordner')
  expect(electron.opened).toHaveLength(1)
})

test('beschädigter Zwischenspeicher wird neu aufgebaut', async () => {
  addSong(music('Lied'), 'Lied')
  const file = join(root, 'userData', 'songs-cache.json')
  for (const text of ['{kaputt', '{"version":"1.0.0/1","folders":{"x":{"stamp":1}}}']) {
    writeFileSync(file, text)
    expect(await (await start()).listSongs()).toHaveLength(1)
    expect(JSON.parse(readFileSync(file, 'utf8')).folders).toHaveProperty([music('Lied')])
  }
})

test('500 Lieder: zweiter Start unter 1 s', async () => {
  makeTestSong(music('0'))
  writeFileSync(music('0', 'song.wav'), '')
  const chart = readFileSync(music('0', 'notes.chart'), 'utf8')
  for (let i = 1; i < 500; i++) {
    cpSync(music('0'), music(String(i)), { recursive: true })
    writeFileSync(music(String(i), 'notes.chart'), chart.replace('Metronom', `Metronom ${i}`))
  }
  expect(await (await start()).listSongs()).toHaveLength(500)
  const { listSongs } = await start()
  const startMs = performance.now()
  const songs = await listSongs()
  const elapsedMs = performance.now() - startMs
  console.info(`Zweiter Start mit 500 Liedern: ${Math.round(elapsedMs)} ms`)
  expect(songs).toHaveLength(500)
  expect(elapsedMs).toBeLessThan(1000)
}, 60_000)
