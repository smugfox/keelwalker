import { defineConfig } from '@playwright/test';

const PORT = 4179;

export default defineConfig({
  testDir: 'smoke',
  outputDir: 'test-results',
  timeout: 45_000,
  fullyParallel: true,
  // Software rendering is heavy on the CPU, so keep the worker count low.
  workers: 2,
  reporter: 'list',
  // The phase 3 harness is the heaviest software rendering: it runs alone, after the rest.
  projects: [
    { name: 'game', testIgnore: /phase3\.spec\.ts/ },
    { name: 'phase3', testMatch: /phase3\.spec\.ts/, dependencies: ['game'] },
  ],
  use: {
    channel: 'chromium',
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: `npx vite build && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
