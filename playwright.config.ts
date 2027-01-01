import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  testMatch: '**/*.pw.ts',
  use: { baseURL: 'http://127.0.0.1:4175', serviceWorkers: 'block' },
  webServer: { command: 'npm run build && npx vite preview --host 127.0.0.1 --port 4175 --strictPort', url: 'http://127.0.0.1:4175', reuseExistingServer: false, timeout: 60000 },
});
