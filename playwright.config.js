import { defineConfig, devices } from '@playwright/test';

const origin = 'http://127.0.0.1:4317';
const browser = process.env.PARTRELAY_BROWSER ?? 'chromium';
const profiles = { chromium: 'Desktop Chrome', firefox: 'Desktop Firefox', webkit: 'Desktop Safari' };
if (!profiles[browser]) throw new Error('PARTRELAY_BROWSER must be chromium, firefox or webkit.');

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: browser === 'chromium' ? 60000 : 120000,
  expect: { timeout: browser === 'chromium' ? 5000 : 15000 },
  reporter: 'list',
  use: { baseURL: origin, trace: 'retain-on-failure' },
  projects: [{ name: browser, use: { ...devices[profiles[browser]] } }],
  globalSetup: './e2e/server.js'
});
