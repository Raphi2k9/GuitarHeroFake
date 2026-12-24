import type { Settings } from '../../shared/types'

type Language = Settings['language']
type Texts = Record<Language, Record<string, string>>

// Jede Datei hier ist ein Bereich: songs.ts mit { de: { title } } ergibt den Schlüssel 'songs.title'.
const files = import.meta.glob<{ default: Texts }>(['./*.ts', '!./index.ts', '!./*.test.ts'], { eager: true })
export const areas: Record<string, Texts> = Object.fromEntries(
  Object.entries(files).map(([path, file]) => [path.slice(2, -3), file.default]),
)

let language: Language = 'de'
export function setLanguage(next: Language): void { language = next }

export function t(key: string): string {
  const [area = '', name = ''] = key.split('.')
  return areas[area]?.[language][name] ?? key
}
