import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron, test as base, type ElectronApplication, type Page } from '@playwright/test'
import type { Settings } from '../src/shared/types'

export const BUILD_DIR = 'dist/e2e' // in dist/, damit der Bot nie in einem Installer landet
export const SONGS_DIR = 'test-songs'

export interface App {
  page: Page
  /** Ordner mit Einstellungen und Rekorden, nur für diesen Test. */
  profile: string
  /** Beendet das Spiel und startet es mit denselben Einstellungen neu. */
  restart(): Promise<void>
  close(): Promise<void>
}

const platformArgs = process.platform !== 'linux' ? []
  : process.env.CI ? ['--no-sandbox'] // läuft dort unter xvfb
  : ['--ozone-platform=headless'] // sonst springen beim Entwickeln Fenster auf

export const test = base.extend<{ startApp: (settings?: Partial<Settings>) => Promise<App> }>({
  startApp: async ({}, use, testInfo) => {
    const running = new Map<string, ElectronApplication>()
    const log: string[] = []

    async function launch(profile: string): Promise<Page> {
      const app = await _electron.launch({
        args: [...platformArgs, '--mute-audio', `--user-data-dir=${profile}`, `${BUILD_DIR}/main/index.js`],
      })
      running.set(profile, app)
      app.process().stdout?.on('data', (data) => log.push(`[main] ${data}`))
      app.process().stderr?.on('data', (data) => log.push(`[main] ${data}`))
      const page = await app.firstWindow()
      if (process.env.VARIANT?.includes('small')) { // DIAG
        await app.evaluate(({ BrowserWindow }) => {
          const window = BrowserWindow.getAllWindows()[0]!
          window.setMinimumSize(1, 1)
          window.setContentSize(640, 360)
        })
      }
      page.on('console', (message) => log.push(`[${message.type()}] ${message.text()}\n`))
      page.on('pageerror', (error) => log.push(`[pageerror] ${error.stack}\n`))
      return page
    }

    await use(async (settings) => {
      const profile = await mkdtemp(join(tmpdir(), 'guitarherofake-e2e-'))
      // Ohne songsDir würde das Spiel den echten Musikordner anlegen und durchsuchen.
      const defaults: Partial<Settings> = { songsDir: resolve(SONGS_DIR), reduceEffects: 'on' } // ohne Grafikkarte ist das Leuchten zu langsam
      await writeFile(join(profile, 'settings.json'), JSON.stringify({ ...defaults, ...settings }))
      const app: App = {
        profile,
        page: await launch(profile),
        close: () => running.get(profile)!.close(),
        async restart() {
          await app.close()
          app.page = await launch(profile)
        },
      }
      return app
    })

    if (testInfo.status !== testInfo.expectedStatus) {
      await writeFile(testInfo.outputPath('log.txt'), log.join(''))
      const pages = [...running.values()].flatMap((app) => app.windows())
      await Promise.all(pages.map((page, i) => page.screenshot({ path: testInfo.outputPath(`window-${i}.png`) }).catch(console.error)))
    }
    for (const [profile, app] of running) {
      await app.close()
      await rm(profile, { recursive: true, force: true, maxRetries: 5 })
    }
  },
})
export { expect } from '@playwright/test'
