import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/setup.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // Ein Lied dauert 45 s, dazu Start und Neustart.
  timeout: 120_000,
  expect: { timeout: 15_000 },
})
