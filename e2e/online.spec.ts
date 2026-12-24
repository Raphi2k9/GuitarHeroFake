import { constants, setPriority } from 'node:os'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { resolve } from 'node:path'
import type { Page } from '@playwright/test'
import { startServer, type GameServer } from '../src/server/server'
import type { Settings } from '../src/shared/types'
import { expect, test as base, type App } from './app'

/** Alex hat einen Raum mit dem Testlied, Kim ist beigetreten. */
const test = base.extend<{ server: GameServer; openRoom: (kim?: Partial<Settings>) => Promise<{ alex: App; kim: App }> }>({
  server: async ({}, use) => {
    if (process.env.VARIANT?.includes('prio')) setPriority(constants.priority.PRIORITY_HIGH) // DIAG
    const server = await startServer({ port: 0 })
    const delay = monitorEventLoopDelay(); delay.enable() // DIAG
    const timer = setInterval(() => { console.log('server loop max', Math.round(delay.max / 1e6), 'ms'); delay.reset() }, 5000)
    await use(server)
    clearInterval(timer)
    await server.close()
  },
  openRoom: ({ server, startApp }, use) => use(async (settings) => {
    const serverUrl = `ws://127.0.0.1:${server.port}`
    const [alex, kim] = await Promise.all([
      startApp({ serverUrl, playerName: 'Alex' }),
      startApp({ serverUrl, playerName: 'Kim', ...settings }),
    ])
    for (const [name, { page }] of Object.entries({ alex, kim })) { // DIAG
      page.on('console', (message) => { if (message.text().startsWith('DIAG')) console.log(name, message.text()) })
      await page.evaluate(() => {
        const t0 = performance.now()
        const say = (text: string) => console.log(`DIAG ${((performance.now() - t0) / 1000).toFixed(1)}s ${text}`)
        let got = 0, sent = 0, frames = 0, lastGot = performance.now(), worst = 0, bytes = 0
        const Original = window.WebSocket
        window.WebSocket = class extends Original {
          constructor(url: string | URL) {
            super(url)
            this.addEventListener('message', ({ data }) => {
              const now = performance.now(); worst = Math.max(worst, now - lastGot); lastGot = now; got++
              if (/"(error|startAt|results|load)"/.test(data)) say('< ' + String(data).slice(0, 120))
            })
            this.addEventListener('close', ({ code, reason, wasClean }) => say(`CLOSE ${code} ${reason} clean=${wasClean}`))
          }
          send(data: string) { sent++; bytes = this.bufferedAmount; super.send(data) }
          close() { say('client close() ' + (new Error().stack ?? '').split('\n').slice(2, 5).join(' | ')); super.close() }
        }
        const tick = () => { frames++; requestAnimationFrame(tick) }
        requestAnimationFrame(tick)
        setInterval(() => { say(`got=${got} sent=${sent} fps=${(frames / 5).toFixed(1)} worstGap=${Math.round(worst)} buffered=${bytes}`); got = sent = frames = worst = 0 }, 5000)
      })
    }
    for (const { page } of [alex, kim]) await page.getByRole('button', { name: 'Online' }).click()
    await alex.page.getByRole('button', { name: 'Raum erstellen' }).click()
    const code = await alex.page.getByRole('heading', { name: 'Raumcode' }).innerText()
    await kim.page.getByLabel('Raumcode').fill(code)
    await kim.page.getByRole('button', { name: 'Beitreten' }).click()

    await expect(alex.page.getByRole('listitem').filter({ hasText: 'Kim' })).toBeVisible()
    await alex.page.getByRole('button', { name: 'Lied wählen' }).click()
    await alex.page.getByRole('option', { name: 'Metronom' }).click()
    await alex.page.getByRole('button', { name: 'Dieses Lied nehmen' }).click()
    return { alex, kim }
  }),
})

/** Startet das Duell und wartet, bis Kim Punkte hat, also mitten im Lied ist. */
async function startDuel(alex: Page, kim: Page): Promise<void> {
  for (const page of [alex, kim]) await page.getByRole('button', { name: 'Ich bin bereit' }).click()
  await alex.getByRole('button', { name: 'Starten' }).click()
  await expect(alex.getByRole('listitem').filter({ hasText: 'Kim' })).toContainText(/Combo [1-9]/, { timeout: 30_000 })
}

test('Fehlt einem Spieler das Lied, ist der Start gesperrt', async ({ openRoom }) => {
  const { alex: { page: alex }, kim: { page: kim } } = await openRoom({ songsDir: resolve('e2e') }) // hier liegen keine Lieder
  await expect(kim.getByText('Dir fehlt dieses Lied.')).toBeVisible()
  await expect(kim.getByRole('button', { name: 'Ich bin bereit' })).toBeDisabled()
  await expect(alex.getByRole('listitem').filter({ hasText: 'Kim' })).toContainText('Lied fehlt')
  await alex.getByRole('button', { name: 'Ich bin bereit' }).click()
  await expect(alex.getByText('Das Lied fehlt noch bei: Kim')).toBeVisible()
  await expect(alex.getByRole('button', { name: 'Starten' })).toBeDisabled()
})

test('Duell: Beide sehen denselben Sieger', async ({ openRoom }) => {
  const { alex: { page: alex }, kim: { page: kim } } = await openRoom()
  await startDuel(alex, kim)
  await kim.keyboard.press('ArrowDown') // ein Fehlanschlag, sonst spielen beide Bots gleich gut

  const heading = (page: Page) => page.getByRole('heading', { name: /Gewonnen!|Verloren/ })
  await expect(heading(alex)).toBeVisible({ timeout: 75_000 })
  await expect(heading(kim)).toBeVisible()
  expect([await heading(alex).innerText(), await heading(kim).innerText()].sort()).toEqual(['Gewonnen!', 'Verloren'])
  const table = async (page: Page) => (await page.getByRole('row').allInnerTexts()).map((row) => row.replace(' (du)', ''))
  expect(await table(alex)).toEqual(await table(kim))
  // Wer „Gewonnen!“ sieht, ist auch der Sieger in der Tabelle, und die beste Punktzahl steht oben.
  for (const page of [alex, kim]) {
    const won = await heading(page).innerText() === 'Gewonnen!'
    await expect(page.getByRole('row').filter({ hasText: '(du)' }).getByText('Sieg', { exact: true })).toBeVisible({ visible: won })
    await expect(page.getByRole('row').nth(1)).toContainText('Sieg')
  }
})

test('Steigt ein Spieler mitten im Lied aus, spielt der andere zu Ende und gewinnt', async ({ openRoom }) => {
  const { alex: { page: alex }, kim } = await openRoom()
  await startDuel(alex, kim.page)
  await kim.close()

  await expect(alex.getByText('Kim ist ausgestiegen.')).toBeVisible()
  await expect(alex.getByRole('listitem').filter({ hasText: 'Kim' })).toContainText('ausgestiegen')
  await expect(alex.getByRole('heading', { name: 'Gewonnen!' })).toBeVisible({ timeout: 75_000 })
  await expect(alex.getByRole('row').filter({ hasText: 'Alex' })).toContainText('Sieg')
  await expect(alex.getByRole('row').filter({ hasText: 'Kim' })).toContainText('ausgestiegen')
})
