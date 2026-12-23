import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { locale: 'de-DE', timezoneId: 'Europe/Berlin', screenshot: 'only-on-failure' },
  projects: [
    {
      name: 'iphone-webkit',
      use: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } },
    },
    {
      name: 'pixel-chromium',
      use: { ...devices['Pixel 7'], launchOptions: { executablePath: process.env.PW_CHROMIUM || undefined } },
    },
  ],
});
