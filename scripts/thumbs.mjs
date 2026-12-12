// Fabrique les vignettes PNG des 30 personnages à partir des modèles 3D.
// Usage : (vite sur le port 5199) node --experimental-strip-types scripts/thumbs.mjs [url de base]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const base = process.argv[2] ?? 'http://localhost:5199';
const { AVATARS } = await import('../shared/src/avatars.ts');
const ids = AVATARS.map((a) => a.id);
const out = new URL('../client/public/avatars/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 256, height: 256 } });
page.on('pageerror', (e) => console.error('pageerror', e.message));
for (const id of ids) {
  await page.goto(`${base}/studio?a=${id}&thumb=1`);
  await page.waitForSelector('canvas');
  await page.waitForTimeout(900);
  await page.locator('#thumb').screenshot({ path: `${out}${id}.png`, omitBackground: true });
  console.log('ok', id);
}
await browser.close();
