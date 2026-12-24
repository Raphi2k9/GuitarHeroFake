// JSON-Dateien im userData-Ordner. Ein Absturz mitten im Schreiben zerstört nie den alten Stand.
import { access, readFile, rename, writeFile } from 'node:fs/promises'

/** undefined = es gibt noch keine brauchbare Datei. Lehnt `parse` den Inhalt ab, bleibt er als .bak erhalten. */
export async function loadJson<T>(file: string, parse: (raw: unknown) => T): Promise<T | undefined> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  try {
    return parse(JSON.parse(text))
  } catch (error) {
    const backup = await freeBackupName(file)
    console.warn(`Nicht lesbar, aufgehoben als ${backup}`, error)
    await rename(file, backup)
    return undefined
  }
}

async function freeBackupName(file: string): Promise<string> {
  for (let i = 1; ; i++) {
    const name = i === 1 ? `${file}.bak` : `${file}.${i}.bak`
    if (await access(name).then(() => false, () => true)) return name
  }
}

let lastWrite: Promise<void> = Promise.resolve()

/** Schreibt nacheinander, damit der letzte Aufruf gewinnt. */
export function saveJson(file: string, data: unknown): Promise<void> {
  const text = JSON.stringify(data, null, 2)
  const write = lastWrite.then(async () => {
    await writeFile(`${file}.tmp`, text, { flush: true })
    await rename(`${file}.tmp`, file)
  })
  lastWrite = write.catch(() => {}) // den Fehler bekommt der Aufrufer, die nächsten Schreibvorgänge laufen weiter
  return write
}
