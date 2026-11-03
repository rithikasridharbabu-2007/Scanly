import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/integration',
  timeout: 80000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:3301', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm start -- --hostname 127.0.0.1 --port 3301',
    url: 'http://127.0.0.1:3301', reuseExistingServer: !process.env.CI,
  },
});
