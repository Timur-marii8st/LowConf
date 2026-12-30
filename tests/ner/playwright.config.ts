import { defineConfig } from '@playwright/test';

// Playwright can otherwise include the textarea in a failure's page snapshot.
process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';

export default defineConfig({
  testDir: '.',
  outputDir: './test-results',
  reporter: 'list',
  workers: 1,
  timeout: 150_000,
  use: { trace: 'off', screenshot: 'off', video: 'off' },
});
