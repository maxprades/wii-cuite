import { test, expect, devices, type Browser, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';

/**
 * Bots du salon : deux humains ajoutent deux bots sur le Mac. Les bots
 * lancent leur dé d'ordre, jouent sur le plateau et répondent au Quiz.
 */
const PORT = Number(process.env.E2E_PORT ?? 3100) + 9;
const BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.SHOTS_DIR ?? 'docs/captures/bots';
mkdirSync(SHOTS, { recursive: true });
const DATA = mkdtempSync(pathJoin(tmpdir(), 'wii-cuite-e2e-bots-'));

let server: ChildProcess | null = null;
test.beforeAll(async () => {
  server = spawn('node_modules/.bin/tsx', ['server/src/index.ts'], {
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'production', WII_DATA_DIR: DATA, WII_DEMO: '1', WII_SEED: '3', WII_SPEED: '1.5' },
    stdio: 'ignore',
    detached: true,
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) return; } catch { /* pas encore prêt */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Serveur de test injoignable');
});
test.afterAll(() => { if (server?.pid) { try { process.kill(-server.pid, 'SIGKILL'); } catch { server.kill('SIGKILL'); } } });

async function phone(browser: Browser) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined } as never);
  return ctx.newPage();
}

async function join(page: Page, code: string, name: string, fam: string, av: string) {
  await page.goto(`${BASE}/j/${code}`);
  await page.getByPlaceholder('Ex. : Max').fill(name);
  await page.getByRole('tab', { name: fam }).click();
  await page.getByRole('button', { name: av, exact: true }).click();
  await page.getByRole('button', { name: 'Rejoindre la partie' }).click();
  await page.getByRole('button', { name: /Je suis prêt/ }).click();
}

test('deux humains + deux bots, du salon au Quiz', async ({ browser }) => {
  test.setTimeout(300_000);
  const mac = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const errors: string[] = [];
  mac.on('pageerror', (e) => errors.push(`mac: ${e.message}`));
  await mac.goto(`${BASE}/`);
  await mac.getByRole('button', { name: 'Créer une partie' }).click();
  const code = (await mac.getByLabel(/Code de salle/).getAttribute('aria-label'))!.slice(-4);
  const phones = [await phone(browser), await phone(browser)];
  phones.forEach((p, i) => p.on('pageerror', (e) => errors.push(`tel${i}: ${e.message}`)));
  const [max, lea] = phones as [Page, Page];
  await join(max, code, 'Max', 'Humains', 'Le Tonton en Claquettes');
  await join(lea, code, 'Léa', 'Têtes d’animal', 'L’Humain Grenouille');

  await mac.waitForTimeout(1200);
  await mac.screenshot({ path: `${SHOTS}/0-mac-salon-ajouter-bot.png` });
  await mac.getByRole('button', { name: /Ajouter un bot/ }).click();
  await expect(mac.locator('.slot.is-bot')).toHaveCount(1);
  await mac.getByRole('button', { name: /Ajouter un bot/ }).click();
  await expect(mac.locator('.slot.is-bot')).toHaveCount(2);
  await expect(mac.getByRole('button', { name: /Ajouter un bot/ })).toHaveCount(0);
  await expect(mac.getByRole('button', { name: 'Lancer la partie' })).toBeEnabled();
  await mac.waitForTimeout(1500);
  await mac.screenshot({ path: `${SHOTS}/1-mac-salon-bots.png` });
  await max.screenshot({ path: `${SHOTS}/2-tel-salon-bots.png` });
  await mac.getByRole('button', { name: 'Lancer la partie' }).click();

  // Ordre de passage : les humains lancent sur leur téléphone, les bots tout seuls.
  for (let i = 0; i < 60 && !(await mac.locator('.board-stage').isVisible()); i++) {
    for (const ph of phones) {
      const b = ph.getByRole('button', { name: 'Lancer le dé' });
      if (await b.isVisible()) await b.click().catch(() => {});
    }
    if (i === 6) await mac.screenshot({ path: `${SHOTS}/3-mac-ordre.png` });
    await mac.waitForTimeout(400);
  }
  await expect(mac.locator('.board-stage')).toBeVisible({ timeout: 20_000 });
  await expect(mac.locator('.standings .bot-tag')).toHaveCount(2);

  // Mini-jeu imposé : les bots répondent au Quiz.
  const demo = mac.getByLabel('Démo case');
  const skip = mac.getByRole('button', { name: /Passer/ });
  let botShot = false;
  // Le bot lance vite : en rendu logiciel, une lecture toutes les 500 ms peut rater son tour. La page le note elle-même.
  await mac.evaluate(() => {
    const w = window as unknown as { botRolled?: boolean };
    const look = () => {
      if (document.querySelector('.standings .row.on .bot-tag') && document.querySelector('.hint-card')?.textContent?.includes('secoue le dé')) w.botRolled = true;
    };
    look();
    new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  });
  const botRolled = () => mac.evaluate(() => (window as unknown as { botRolled?: boolean }).botRolled === true);
  for (let i = 0; i < 120 && !(botShot && await demo.isEnabled()); i++) {
    const botTurn = (await mac.locator('.standings .row.on .bot-tag').count()) > 0;
    if (!botShot && await botRolled()) {
      await mac.screenshot({ path: `${SHOTS}/4-mac-tour-du-bot.png` });
      await max.screenshot({ path: `${SHOTS}/5-tel-tour-du-bot.png` });
      botShot = true;
    }
    // Un humain doit agir (dé, chemin, case) : on passe ; les bots jouent leur tour seuls.
    const sheet = /fiche de/.test((await skip.getAttribute('title')) ?? '');
    if ((!botTurn || sheet) && (await skip.isEnabled())) await skip.dispatchEvent('click');
    await mac.waitForTimeout(500);
  }
  expect(botShot).toBe(true);
  /** Avance (Passer pour les humains) jusqu'au dé d'un humain : la démo s'y lance sans course avec un bot. */
  const reachHumanRoll = async () => {
    for (let i = 0; i < 120; i++) {
      // Le mini-jeu a démarré : surtout ne plus appuyer sur Passer.
      if (await mac.getByText('Quiz des Génies').first().isVisible()) return;
      const botTurn = (await mac.locator('.standings .row.on .bot-tag').count()) > 0;
      if (!botTurn && await demo.isEnabled()) return;
      // Un humain peut recevoir une fiche pendant le tour d'un bot : la partie l'attend, on la passe aussi.
      const sheet = /fiche de/.test((await skip.getAttribute('title')) ?? '');
      if ((!botTurn || sheet) && (await skip.isEnabled())) await skip.dispatchEvent('click');
      await mac.waitForTimeout(500);
    }
    throw new Error('Jamais revenu au dé d’un humain');
  };
  for (let i = 0; i < 5; i++) {
    await reachHumanRoll();
    if (await mac.getByText('Quiz des Génies').first().isVisible()) break;
    await demo.selectOption('minijeu:quiz').catch(() => {});
    if (await mac.getByText('Quiz des Génies').first().waitFor({ timeout: 15_000 }).then(() => true, () => false)) break;
  }
  await expect(mac.getByText(/Question 1\/10/i)).toBeVisible({ timeout: 40_000 });
  // Les deux bots répondent en 14 s au plus.
  await mac.waitForTimeout(9000);
  await mac.screenshot({ path: `${SHOTS}/6-mac-quiz-bots.png` });
  await max.screenshot({ path: `${SHOTS}/7-tel-quiz.png` });
  expect(errors).toEqual([]);
});
