// Visual parity test for the Makhārij Explorer (e2e/makharij.spec.js).
// Runs against an e2e build: `vite build --mode e2e` adds a test-only route to the explorer
// (/e2e/makharij) so the drawings can be checked without signing in. Production builds don't have it.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results/makharij',
  snapshotPathTemplate: 'e2e/makharij-reference/{arg}{ext}',
  timeout: 60_000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5199',
    viewport: { width: 1280, height: 1000 },
    reducedMotion: 'reduce', // the page jumps straight to each pose
    launchOptions: { args: ['--disable-lcd-text', '--font-render-hinting=none'] },
  },
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.02, animations: 'disabled' } },
  webServer: {
    command: 'npx vite build --mode e2e --outDir dist-e2e && npx vite preview --outDir dist-e2e --port 5199 --strictPort',
    url: 'http://localhost:5199/e2e/makharij',
    timeout: 300_000,
    reuseExistingServer: false,
  },
});
