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
    await app.page.locator('main.game .loading').waitFor({ state: 'detached' })
    await app.page.evaluate(() => { // TEMP
      const gaps: number[] = (window as any).gaps = []
      let last = performance.now()
      const tick = () => { const now = performance.now(); if (now - last > 50) gaps.push(Math.round(now - last)); last = now; requestAnimationFrame(tick) }
      requestAnimationFrame(tick)
    })

    await expect(app.page.getByText('Bestenliste')).toBeVisible({ timeout: 75_000 })
    await expect(app.page.getByText('Neuer Rekord!')).toBeVisible()
    const [hits, notes] = (await app.page.locator('dt:text("Getroffen") + dd').innerText()).split(' / ').map(Number)
    console.log('MESSUNG', instrument, hits, notes, await app.page.evaluate(() => JSON.stringify((window as any).gaps)))
    const score = await app.page.locator('.result-score').innerText()

    await app.page.getByRole('button', { name: 'Liedauswahl' }).click()
    await expect(app.page.getByText(`Rekord: ${score}`)).toBeVisible()
    await app.restart()
    await openSong(app, instrument)
    await expect(app.page.getByText(`Rekord: ${score}`)).toBeVisible()
  })
}
