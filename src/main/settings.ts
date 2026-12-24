// Stub ohne Speichern auf der Festplatte, wird in #14 ersetzt.
import { DEFAULT_SETTINGS, type Settings } from '../shared/types'

let settings = DEFAULT_SETTINGS

export async function getSettings(): Promise<Settings> { return settings }
export async function saveSettings(next: Settings): Promise<void> { settings = next }
