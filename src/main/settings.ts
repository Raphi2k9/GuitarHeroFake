import { join } from 'node:path'
import { app } from 'electron'
import { z } from 'zod'
import { MAX_NAME_LENGTH } from '../shared/protocol'
import { DEFAULT_SETTINGS, type InputAction, type Settings } from '../shared/types'
import { loadJson, saveJson } from './storage'

const D = DEFAULT_SETTINGS
const volume = (standard: number) => z.number().min(0).max(1).catch(standard)
const offset = z.number().min(-500).max(500).catch(0)
const keys = Object.fromEntries(Object.entries(D.keys).map(([action, standard]) =>
  [action, z.array(z.string().min(1)).min(1).max(2).catch(standard)])) as Record<InputAction, z.ZodCatch<z.ZodArray<z.ZodString>>>

/** Ersetzt jeden fehlenden oder ungültigen Wert einzeln durch den Standard. */
const settingsSchema: z.ZodType<Settings> = z.object({
  language: z.enum(['de', 'en']).catch(D.language),
  playerName: z.string().trim().min(1).max(MAX_NAME_LENGTH).catch(D.playerName),
  serverUrl: z.union([z.literal(''), z.url({ protocol: /^wss?$/ })]).catch(D.serverUrl),
  songsDir: z.string().catch(D.songsDir),
  noteSpeed: z.number().min(1).max(10).catch(D.noteSpeed),
  reduceEffects: z.enum(['auto', 'on', 'off']).catch(D.reduceEffects),
  audioOffsetMs: offset,
  videoOffsetMs: offset,
  volume: z.object({
    master: volume(D.volume.master), music: volume(D.volume.music), effects: volume(D.volume.effects),
  }).catch(D.volume),
  keys: z.object(keys).catch(D.keys),
})

const file = () => join(app.getPath('userData'), 'settings.json')
let settings: Promise<Settings> | null = null

export function getSettings(): Promise<Settings> {
  settings ??= loadJson(file(), (raw) => settingsSchema.parse(raw)).then(
    (loaded) => loaded ?? D,
    (error: unknown) => { settings = null; throw error },
  )
  return settings
}

const chosenDirs = new Set([D.songsDir])
/** Das Fenster darf keinen beliebigen Pfad setzen, nur einen, den der Spieler im Ordnerdialog gewählt hat. */
export function allowSongsDir(dir: string): void { chosenDirs.add(dir) }

export async function saveSettings(next: Settings): Promise<void> {
  const { songsDir } = await getSettings()
  const checked = settingsSchema.parse(next)
  if (!chosenDirs.has(checked.songsDir)) checked.songsDir = songsDir
  settings = Promise.resolve(checked)
  await saveJson(file(), checked)
}
