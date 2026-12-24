import { expect, test } from './app'

test('Übung wiederholt den Abschnitt mit halbem Tempo', async ({ startApp }) => {
  const { page } = await startApp()
  await page.getByRole('button', { name: 'Übung' }).click()
  await page.getByRole('option', { name: 'Metronom' }).click()
  await page.getByRole('slider', { name: 'Tempo' }).fill('50')
  await page.getByRole('button', { name: 'Üben' }).click()

  const value = (name: string) => page.locator(`.practice-score dt:text-is("${name}") + dd`)
  await expect(value('Durchgang')).toHaveText('2', { timeout: 40_000 })
  const secondRoundMs = Date.now()
  await expect(value('Durchgang')).toHaveText('3', { timeout: 40_000 })
  // Teil 1 ist 8 s lang, bei halbem Tempo also 16 s.
  expect(Date.now() - secondRoundMs).toBeGreaterThan(15_000)
  expect(parseInt(await value('Letzter').innerText())).toBeGreaterThanOrEqual(90)

  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Beenden' }).click()
  await expect(page.getByRole('heading', { name: 'Übung' })).toBeVisible()
})
