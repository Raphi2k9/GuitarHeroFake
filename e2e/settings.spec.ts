import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from './app'

test('Taste und Sprache gelten nach Neustart noch', async ({ startApp }) => {
  const app = await startApp()
  await app.page.getByRole('button', { name: 'Einstellungen' }).click()
  await app.page.getByRole('group', { name: 'Gitarre' }).getByRole('button', { name: 'Grün' }).first().click()
  await app.page.keyboard.press('F8')
  await expect(app.page.getByRole('button', { name: 'Grün: F8' })).toBeVisible()
  await app.page.getByLabel('Sprache').selectOption('en')
  await expect(app.page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  // Gespeichert wird im Hintergrund, die Sprache zuletzt.
  await expect.poll(async () => JSON.parse(await readFile(join(app.profile, 'settings.json'), 'utf8')).language).toBe('en')

  await app.restart()
  await app.page.getByRole('button', { name: 'Settings' }).click()
  await expect(app.page.getByLabel('Language')).toHaveValue('en')
  await expect(app.page.getByRole('button', { name: 'Green: F8' })).toBeVisible()
})
