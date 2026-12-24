import { expect, test, type App } from './app'

async function openSong({ page }: App, instrument: string): Promise<void> {
  await page.getByRole('button', { name: 'Solo' }).click()
  await page.getByRole('option', { name: 'Metronom' }).click()
  await page.getByRole('button', { name: instrument }).click()
}

// Schlagzeug kommt dazu, sobald es seine Notenbahn gibt (#18).
for (const instrument of ['E-Gitarre', 'Akustik / Rhythmus']) {
  test(`Lied spielen, Rekord bleibt nach Neustart: ${instrument}`, async ({ startApp }) => {
    const app = await startApp()
    await openSong(app, instrument)
    await expect(app.page.getByText('Rekord:')).toBeHidden()
    await app.page.getByRole('button', { name: 'Spielen' }).click()

    await expect(app.page.getByText('Bestenliste')).toBeVisible({ timeout: 75_000 })
    await expect(app.page.getByText('Neuer Rekord!')).toBeVisible()
    await expect(app.page.getByText('Full Combo!')).toBeVisible()
    const score = await app.page.locator('.result-score').innerText()

    await app.page.getByRole('button', { name: 'Liedauswahl' }).click()
    await expect(app.page.getByText(`Rekord: ${score}`)).toBeVisible()
    await app.restart()
    await openSong(app, instrument)
    await expect(app.page.getByText(`Rekord: ${score}`)).toBeVisible()
  })
}
