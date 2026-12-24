import { expect, test, type App } from './app'

async function openSong({ page }: App, instrument: string): Promise<void> {
  await page.getByRole('button', { name: 'Solo' }).click()
  await page.getByRole('option', { name: 'Metronom' }).click()
  await page.getByRole('button', { name: instrument }).click()
}

for (const instrument of ['E-Gitarre', 'Akustik / Rhythmus', 'Schlagzeug']) {
  test(`Lied spielen, Rekord bleibt nach Neustart: ${instrument}`, async ({ startApp }) => {
    const app = await startApp()
    await openSong(app, instrument)
    await expect(app.page.getByText('Rekord:')).toBeHidden()
    await app.page.getByRole('button', { name: 'Spielen' }).click()

    await expect(app.page.getByText('Bestenliste')).toBeVisible({ timeout: 75_000 })
    await expect(app.page.getByText('Neuer Rekord!')).toBeVisible()
    const [hits, notes] = (await app.page.locator('dt:text("Getroffen") + dd').innerText()).split(' / ').map(Number)
    // Keine Full Combo verlangen: Ruckelt der Rechner länger als das Trefferfenster (70 ms), verfehlt auch der Bot.
    expect(notes).toBeGreaterThan(0)
    expect(hits! / notes!).toBeGreaterThanOrEqual(0.9)
    const score = await app.page.locator('.result-score').innerText()

    await app.page.getByRole('button', { name: 'Liedauswahl' }).click()
    await expect(app.page.getByText(`Rekord: ${score}`)).toBeVisible()
    await app.restart()
    await openSong(app, instrument)
    await expect(app.page.getByText(`Rekord: ${score}`)).toBeVisible()
  })
}
