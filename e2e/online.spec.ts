import { resolve } from 'node:path'
import { startServer } from '../src/server/server'
import { expect, test } from './app'

test('Fehlt einem Spieler das Lied, ist der Start gesperrt', async ({ startApp }) => {
  const server = await startServer({ port: 0 })
  try {
    const serverUrl = `ws://127.0.0.1:${server.port}`
    const [{ page: alex }, { page: kim }] = await Promise.all([
      startApp({ serverUrl, playerName: 'Alex' }),
      startApp({ serverUrl, playerName: 'Kim', songsDir: resolve('e2e') }), // hier liegen keine Lieder
    ])
    for (const page of [alex, kim]) await page.getByRole('button', { name: 'Online' }).click()
    await alex.getByRole('button', { name: 'Raum erstellen' }).click()
    const code = await alex.getByRole('heading', { name: 'Raumcode' }).innerText()
    await kim.getByLabel('Raumcode').fill(code)
    await kim.getByRole('button', { name: 'Beitreten' }).click()

    await expect(alex.getByRole('listitem').filter({ hasText: 'Kim' })).toBeVisible()
    await alex.getByRole('button', { name: 'Lied wählen' }).click()
    await alex.getByRole('option', { name: 'Metronom' }).click()
    await alex.getByRole('button', { name: 'Dieses Lied nehmen' }).click()

    await expect(kim.getByText('Dir fehlt dieses Lied.')).toBeVisible()
    await expect(kim.getByRole('button', { name: 'Ich bin bereit' })).toBeDisabled()
    await expect(alex.getByRole('listitem').filter({ hasText: 'Kim' })).toContainText('Lied fehlt')
    await alex.getByRole('button', { name: 'Ich bin bereit' }).click()
    await expect(alex.getByText('Das Lied fehlt noch bei: Kim')).toBeVisible()
    await expect(alex.getByRole('button', { name: 'Starten' })).toBeDisabled()
  } finally {
    await server.close()
  }
})
