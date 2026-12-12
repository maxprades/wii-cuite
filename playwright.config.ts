import { defineConfig } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Chaque serveur de test enregistre ses parties dans un dossier temporaire neuf. */
const tmp = (name: string) => mkdtempSync(join(tmpdir(), `wii-cuite-${name}-`));

const port = Number(process.env.E2E_PORT ?? 3100);
/** Second serveur pour le plateau : dés reproductibles et animations accélérées (×2,5). */
export const BOARD_PORT = port + 1;

export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  use: {
    baseURL: `http://localhost:${port}`,
    // Aucune action ne peut attendre indéfiniment (un bouton désactivé ferait sinon tourner un test en rond).
    actionTimeout: 8000,
    launchOptions: {
      executablePath: process.env.CHROME_PATH || undefined,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
  },
  webServer: [
    {
      command: `PORT=${port} NODE_ENV=production WII_DATA_DIR=${tmp('e2e-1')} npx tsx server/src/index.ts`,
      url: `http://localhost:${port}/api/health`,
      reuseExistingServer: false,
    },
    {
      command: `PORT=${BOARD_PORT} NODE_ENV=production WII_DATA_DIR=${tmp('e2e-2')} WII_SEED=${process.env.WII_SEED ?? 7} WII_SPEED=2.5 npx tsx server/src/index.ts`,
      url: `http://localhost:${BOARD_PORT}/api/health`,
      reuseExistingServer: false,
    },
  ],
});
