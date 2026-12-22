import { defineConfig } from '@playwright/test';
import { BASE_URL, E2E_PORT } from './tests/helpers/base-url';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  use: { baseURL: BASE_URL },
  webServer: {
    command: `npm run build && npm run start -- -p ${E2E_PORT}`,
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 180_000,
    // The page under test is served from this machine, which the hosted site would refuse.
    env: { QA_ALLOW_PRIVATE_URLS: 'true' },
  },
});
