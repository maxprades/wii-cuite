// Capture de l'atelier des personnages : node scripts/studio-shot.mjs <url> <fichier> [largeur] [hauteur]
import { chromium } from 'playwright';
const [url, out, w = '1600', h = '900'] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
page.on('pageerror', (e) => console.error('pageerror', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.error('console', m.text()); });
await page.goto(url);
await page.waitForSelector('canvas');
await page.waitForTimeout(4000);
await page.screenshot({ path: out });
await browser.close();
