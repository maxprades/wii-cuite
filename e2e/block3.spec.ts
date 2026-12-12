import { test, expect, devices, type Browser, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';

/**
 * Bloc 3 : moteur commun. Mac + 3 téléphones en contextes indépendants, sur un
 * serveur lancé par le test lui-même pour pouvoir l'arrêter et le relancer.
 * Pause manuelle, fiches (plusieurs personnes, plusieurs fiches, plafond),
 * téléphone rechargé, Passer sur un absent, redémarrage du serveur.
 */
const PORT = Number(process.env.E2E_PORT ?? 3100) + 2;
const BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.SHOTS_DIR ?? 'docs/captures/bloc3';
mkdirSync(SHOTS, { recursive: true });
const DATA = mkdtempSync(pathJoin(tmpdir(), 'wii-cuite-e2e-3-'));

let server: ChildProcess | null = null;
async function startServer() {
  server = spawn('node_modules/.bin/tsx', ['server/src/index.ts'], {
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'production', WII_DATA_DIR: DATA, WII_DEMO: '1', WII_SEED: '11', WII_SPEED: '2.5' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) return; } catch { /* pas encore prêt */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Serveur de test injoignable');
}
async function stopServer() {
  const s = server!;
  const done = new Promise((r) => s.once('exit', r));
  s.kill('SIGTERM');
  const hard = setTimeout(() => s.kill('SIGKILL'), 5000);
  await done;
  clearTimeout(hard);
  server = null;
}
test.afterAll(async () => { if (server) await stopServer(); });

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

test('pause, fiches, Passer, reconnexion et reprise après redémarrage', async ({ browser }) => {
  test.setTimeout(300_000);
  await startServer();
  const mac = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const errors: string[] = [];
  mac.on('pageerror', (e) => errors.push(e.message));
  await mac.goto(`${BASE}/`);
  await mac.getByRole('button', { name: 'Créer une partie' }).click();
  const code = (await mac.getByLabel(/Code de salle/).getAttribute('aria-label'))!.slice(-4);
  const [max, lea, tom] = [await phone(browser), await phone(browser), await phone(browser)];
  await join(max, code, 'Max', 'Humains', 'Le Tonton en Claquettes');
  await join(lea, code, 'Léa', 'Têtes d’animal', 'L’Humain Grenouille');
  await join(tom, code, 'Tom', 'Animaux', 'Le Pigeon Boxeur');

  // Réglage avant partie : gorgées facultatives, plafond 10 (par défaut).
  await expect(mac.getByRole('radio', { name: 'Gorgées facultatives' })).toHaveAttribute('aria-checked', 'true');
  await mac.screenshot({ path: `${SHOTS}/mac-1-salon-reglage.png` });
  await mac.getByRole('button', { name: 'Lancer la partie' }).click();

  for (let i = 0; i < 40 && !(await mac.locator('.board-stage').isVisible()); i++) {
    for (const ph of [max, lea, tom]) {
      if (await ph.locator('.board-phone').count()) continue; // déjà sur l'île : ce dé-là est celui du plateau
      const b = ph.getByRole('button', { name: 'Lancer le dé' });
      if (await b.isVisible()) await b.click().catch(() => {});
    }
    await mac.waitForTimeout(300);
  }
  await expect(mac.locator('.board-stage')).toBeVisible({ timeout: 20_000 });

  // Passer l'intro depuis le Mac (sous forte charge, elle a parfois déjà fini toute seule).
  const skipBtn = mac.getByRole('button', { name: /Passer/ });
  if (/présentation de l’île/.test((await skipBtn.textContent()) ?? '')) await skipBtn.click().catch(() => {});
  await expect(mac.locator('.hint-card.pulse')).toBeVisible();

  // Pause manuelle : le dé est refusé, les téléphones affichent la pause.
  await mac.getByRole('button', { name: /Pause/ }).click();
  await expect(mac.locator('.pause-title')).toBeVisible();
  for (const ph of [max, lea, tom]) await expect(ph.locator('.pause-banner')).toContainText('Pause');
  await expect(skipBtn).toBeDisabled();
  await mac.waitForTimeout(600);
  await mac.screenshot({ path: `${SHOTS}/mac-2-pause.png` });
  const active = await (async () => { for (const ph of [max, lea, tom]) if (await ph.getByRole('button', { name: 'Lancer le dé' }).isVisible()) return ph; return null; })();
  expect(active).not.toBeNull();
  await active!.screenshot({ path: `${SHOTS}/tel-1-pause.png` });
  await active!.getByRole('button', { name: 'Lancer le dé' }).click();
  await expect(active!.locator('.error')).toContainText('pause');
  await mac.getByRole('button', { name: /Reprendre/ }).click();
  await expect(mac.locator('.pause-veil')).toHaveCount(0);

  // Fiches : Max reçoit 8 puis 2 (plafond 10 sur la même résolution), Léa et Tom 2 chacun.
  await mac.getByRole('button', { name: 'Démo fiches' }).click();
  await expect(mac.locator('.pause-who .pw')).toHaveCount(3);
  for (const ph of [max, lea, tom]) await expect(ph.locator('.sheet-card')).toBeVisible();
  await expect(max.locator('.sheet-amount b')).toHaveText('8');
  await expect(max.locator('.sheet-count')).toHaveText('1 / 2');
  await max.waitForTimeout(1500);
  await max.screenshot({ path: `${SHOTS}/tel-2-fiche.png` });
  await mac.waitForTimeout(600);
  await mac.screenshot({ path: `${SHOTS}/mac-3-attente-fiches.png` });

  // Double appui sur Valider : une seule fiche réglée, la suivante arrive.
  const ok = max.getByRole('button', { name: 'Valider' });
  await ok.click();
  await ok.click({ timeout: 300 }).catch(() => {});
  await expect(max.locator('.sheet-amount b')).toHaveText('2');
  await expect(max.locator('.sheet-from')).toContainText('De la part de');
  await max.screenshot({ path: `${SHOTS}/tel-3-fiche-suivante.png` });

  // Téléphone rechargé (veille) : il retrouve sa fiche restante.
  await max.reload();
  await expect(max.locator('.sheet-amount b')).toHaveText('2');
  await max.getByRole('button', { name: 'Passer' }).click();
  await expect(max.locator('.sheet-card')).toHaveCount(0);
  await expect(max.locator('.pause-banner')).toContainText('traitent leurs fiches');
  await max.screenshot({ path: `${SHOTS}/tel-4-attente-autres.png` });
  await lea.getByRole('button', { name: 'Valider' }).click();

  // Tom a éteint son téléphone : l'hôte passe sa fiche.
  await tom.close();
  await expect(skipBtn).toContainText('fiche de Tom');
  await skipBtn.click();
  await expect(mac.locator('.pause-veil')).toHaveCount(0);
  await expect(mac.locator('.standings')).toContainText('13 pts');

  // Redémarrage du serveur en pleine partie.
  await stopServer();
  await expect(mac.locator('.conn-lost')).toBeVisible();
  await startServer();
  await expect(mac.locator('.conn-lost')).toHaveCount(0, { timeout: 15_000 });
  await expect(mac.locator('.board-stage')).toBeVisible();
  await expect(mac.locator('.standings')).toContainText('13 pts');
  for (const ph of [max, lea]) await expect(ph.locator('.board-phone')).toBeVisible({ timeout: 15_000 });
  await mac.waitForTimeout(1200);
  await mac.screenshot({ path: `${SHOTS}/mac-4-apres-redemarrage.png` });

  // Le jeu continue ; quand vient le tour de Tom (hors ligne), Passer tire son dé.
  let sawAbsent = false;
  for (let i = 0; i < 40; i++) {
    const label = (await skipBtn.textContent()) ?? '';
    if (/(dé|choix) de Tom/.test(label)) {
      await expect(mac.locator('.standings .row.off')).toContainText('Tom');
      await mac.screenshot({ path: `${SHOTS}/mac-5-passer-absent.png` });
      await skipBtn.click();
      await expect(mac.locator('.roll-card')).toBeVisible();
      sawAbsent = true;
      break;
    }
    for (const ph of [max, lea]) {
      const die = ph.getByRole('button', { name: 'Lancer le dé' });
      if (await die.isVisible().catch(() => false)) await die.click({ timeout: 1500 }).catch(() => {});
      const c1 = ph.getByRole('button', { name: 'Chemin 1' });
      if (await c1.isVisible().catch(() => false)) await c1.click({ timeout: 1500 }).catch(() => {});
    }
    // On accélère avec Passer tout ce qui n'est pas un dé ou un choix de chemin :
    // animations, annonces, effets des cases (bloc 4) et fiches qu'ils créent.
    await mac.waitForTimeout(400);
    if (/animation|annonce|défi passé|tirage fait|enveloppe|révélation|lecture|distribution|fiche de|Autoroute|mystère|dés lancés/.test((await skipBtn.textContent()) ?? '')) await skipBtn.click({ timeout: 1500 }).catch(() => {});
    await mac.waitForTimeout(400);

  }
  expect(sawAbsent).toBe(true);
  expect(errors).toEqual([]);
});
