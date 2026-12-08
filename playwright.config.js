import process from 'node:process'
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/browser',
  testIgnore: '**/seguro.spec.js',
  use: {
    baseURL: process.env.NOTIFS_TEST_URL || 'http://127.0.0.1:4178',
    browserName: 'chromium',
    ignoreHTTPSErrors: true,
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {},
  },
  webServer: process.env.NOTIFS_TEST_URL ? undefined : {
    command: 'npm run build && node tests/serve-build.mjs 4178',
    url: 'http://127.0.0.1:4178',
    reuseExistingServer: false,
    ignoreHTTPSErrors: true,
    env: {
      TERRENO_LOCAL_LEGACY_QA: 'true',
      VITE_SUPABASE_URL: 'https://notificaciones-test.invalid',
      VITE_SUPABASE_KEY: 'test-key-not-for-production',
    },
  },
})
