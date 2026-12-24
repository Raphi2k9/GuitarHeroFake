import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '../shared/types'

const electron = vi.hoisted(() => ({ dir: '' }))
vi.mock('electron', () => ({ app: { getPath: () => electron.dir } }))

const file = () => join(electron.dir, 'settings.json')
/** Wie ein Neustart: Nur die Datei bleibt. */
async function start() {
  vi.resetModules()
  return import('./settings')
}
beforeEach(() => {
  electron.dir = mkdtempSync(join(tmpdir(), 'einstellungen-'))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(electron.dir, { recursive: true })
})

const changed: Settings = {
  ...DEFAULT_SETTINGS, language: 'en', playerName: 'Ada', serverUrl: 'wss://spiel.example:8443/a', songsDir: '/lieder', noteSpeed: 8, reduceEffects: 'on',
  audioOffsetMs: -37, videoOffsetMs: 12, volume: { master: 0.1, music: 0, effects: 1 },
  keys: { ...DEFAULT_SETTINGS.keys, fret0: ['KeyQ', 'Digit1'] },
}

test('ohne Datei gelten die Standardwerte, Gespeichertes überlebt den Neustart', async () => {
  const first = await start()
  expect(await first.getSettings()).toEqual(DEFAULT_SETTINGS)
  first.allowSongsDir('/lieder')
  await first.saveSettings(changed)
  expect(await first.getSettings()).toEqual(changed)
  expect(await (await start()).getSettings()).toEqual(changed)
  expect(readdirSync(electron.dir)).toEqual(['settings.json'])
})

test('ein Songordner gilt nur, wenn er im Dialog gewählt wurde', async () => {
  const { allowSongsDir, getSettings, saveSettings } = await start()
  allowSongsDir('/lieder')
  await saveSettings(changed)
  await saveSettings({ ...changed, songsDir: '\\\\fremd\\ordner' })
  expect(await getSettings()).toMatchObject({ songsDir: '/lieder' })
  await saveSettings({ ...changed, songsDir: '' })
  expect(await getSettings()).toMatchObject({ songsDir: '' })
  // nach einem Neustart gilt der gespeicherte weiter
  await saveSettings(changed)
  const next = await start()
  await next.saveSettings({ ...changed, noteSpeed: 3 })
  expect(await next.getSettings()).toMatchObject({ songsDir: '/lieder', noteSpeed: 3 })
})

test('bei schnellen Änderungen gewinnt die letzte', async () => {
  const { saveSettings } = await start()
  await Promise.all([1, 2, 3, 4, 5].map((noteSpeed) => saveSettings({ ...changed, noteSpeed })))
  expect(await (await start()).getSettings()).toMatchObject({ noteSpeed: 5 })
})

test('fehlende und ungültige Werte werden einzeln ersetzt', async () => {
  writeFileSync(file(), JSON.stringify({
    language: 'fr', playerName: 'x'.repeat(21), serverUrl: 'http://example.org', noteSpeed: 99, audioOffsetMs: 40,
    volume: { master: 0.3, music: 'laut' }, keys: { fret0: ['KeyQ'], fret1: [], strum: 'Enter' }, fremd: 1,
  }))
  expect(await (await start()).getSettings()).toEqual({
    ...DEFAULT_SETTINGS, audioOffsetMs: 40, volume: { ...DEFAULT_SETTINGS.volume, master: 0.3 },
    keys: { ...DEFAULT_SETTINGS.keys, fret0: ['KeyQ'] },
  })
})

test.each(['{"language": "en"', '[]', 'null', ''])('kaputte Datei %j bleibt als .bak erhalten', async (text) => {
  writeFileSync(file(), text)
  const { getSettings, saveSettings } = await start()
  expect(await getSettings()).toEqual(DEFAULT_SETTINGS)
  await saveSettings(changed)
  expect(readFileSync(`${file()}.bak`, 'utf8')).toBe(text)
  writeFileSync(file(), 'noch einmal kaputt')
  await (await start()).getSettings()
  expect(readFileSync(`${file()}.bak`, 'utf8')).toBe(text)
  expect(readFileSync(`${file()}.2.bak`, 'utf8')).toBe('noch einmal kaputt')
})
