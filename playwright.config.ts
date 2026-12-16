import path from 'node:path';
import {defineConfig} from '@playwright/test';

process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(import.meta.dirname, '.playwright-browsers');

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  outputDir: '.playwright-artifacts',
  fullyParallel: true,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3100',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        channel: 'chromium',
        launchOptions: process.env.PW_NO_PROXY
          ? {args: ['--no-proxy-server']}
          : {},
      },
    },
  ],
});
