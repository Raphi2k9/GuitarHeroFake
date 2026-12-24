// Startet das gepackte Spiel und prüft Titelbild, Bibliothek und Notenleser.
// node scripts/smoke-packaged.mjs <Programm> [--kept] [Argumente für das Spiel …]
// --kept: Einstellungen und Rekorde des vorigen Laufs müssen noch da sein (Update, Neuinstallation).
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron } from '@playwright/test'
import { makeTestSong } from './make-test-song.mjs'

const [executablePath, ...rest] = process.argv.slice(2)
const kept = rest.includes('--kept')
const args = rest.filter((arg) => arg !== '--kept')
// Außerhalb der CI nie die echten Einstellungen des Nutzers anfassen.
if (!process.env.CI && !args.some((arg) => arg.startsWith('--user-data-dir='))) {
  args.push(`--user-data-dir=${mkdtempSync(join(tmpdir(), 'smoke-'))}`)
}
const songsDir = resolve('test-songs')
makeTestSong(join(songsDir, 'metronom'))

const app = await _electron.launch({ executablePath: resolve(executablePath), args, timeout: 60_000 })
try {
  assert.equal(await app.evaluate(({ app }) => app.isPackaged), true, 'nicht gepackt')
  const window = await app.firstWindow()
  await window.locator('nav button').first().waitFor({ timeout: 30_000 })
  const before = await window.evaluate(() => window.api.getSettings())
  if (kept) assert.deepEqual([before.playerName, before.songsDir], ['Smoke', songsDir], 'Einstellungen verloren')

  // Songordner wie im Spiel über den Dialog wählen, der hier sofort antwortet
  await app.evaluate(({ dialog }, dir) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] }) }, songsDir)
  const { titles, notes, scores } = await window.evaluate(async () => {
    const { api } = window
    await api.saveSettings({ ...await api.getSettings(), playerName: 'Smoke', songsDir: await api.chooseSongsFolder() })
    const songs = await api.listSongs()
    const song = songs.find(({ title }) => title === 'Metronom')
    const chart = await api.loadChart(song.id)
    const scores = (await api.getScores(song.id)).length
    await api.addScore({
      songId: song.id, instrument: 'guitar', difficulty: 'easy', playerName: 'Smoke', dateIso: new Date().toISOString(),
      score: 1, stars: 0, hits: 1, misses: 0, maxCombo: 1, accuracy: 1, fullCombo: false,
    })
    return { titles: songs.map(({ title }) => title), notes: chart.tracks[0].notes.length, scores }
  })
  assert.ok(notes > 0, 'keine Noten')
  const bundled = readdirSync('songs', { withFileTypes: true }).filter((entry) => entry.isDirectory()).length
  assert.equal(titles.length, bundled + 1, 'mitgelieferte Lieder fehlen im Paket')
  if (kept) assert.ok(scores > 0, 'Rekorde verloren')
  console.log(`OK: ${titles.length} Lieder (${titles.join(', ')}), ${notes} Noten${kept ? `, ${scores} Rekorde erhalten` : ''}`)
} finally {
  await app.close()
}
