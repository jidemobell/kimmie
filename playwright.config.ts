import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

const port = 8790;
const dataDir = path.join(os.tmpdir(), `kimmie-e2e-${process.pid}-${Date.now()}`);

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `PORT=${port} DATA_DIR=${JSON.stringify(dataDir)} RATE_LIMIT_MAX=10000 npm start`,
    url: `http://127.0.0.1:${port}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
