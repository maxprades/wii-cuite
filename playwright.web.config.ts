import { defineConfig } from '@playwright/test';

/** La page en ligne telle quelle (npm run build:web), sans aucun serveur de jeu. */
export default defineConfig({
  testDir: 'e2e-web',
  timeout: 120_000,
  use: {
    actionTimeout: 8000,
    launchOptions: {
      executablePath: process.env.CHROME_PATH || undefined,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
  },
});
