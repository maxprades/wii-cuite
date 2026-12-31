import { test, expect, devices, type Browser, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';

/**
 * Bloc 5 : l’Autoroute et les cinq événements mystère, Mac + 3 téléphones.
 * Le bouton « Démo case » (WII_DEMO=1) pose le joueur actif sur une case
 * précise : défis (calcul, mémoire, réflexe, question), hasard (roulette,
 * dé, enveloppes), attribution et piège, chacun joué depuis le téléphone.
 */
const PORT = Number(process.env.E2E_PORT ?? 3100) + 4;
const BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.SHOTS_DIR ?? 'docs/captures/bloc5';
mkdirSync(SHOTS, { recursive: true });
const DATA = mkdtempSync(pathJoin(tmpdir(), 'wii-cuite-e2e-5-'));

let server: ChildProcess | null = null;
test.beforeAll(async () => {
  server = spawn('node_modules/.bin/tsx', ['server/src/index.ts'], {
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'production', WII_DATA_DIR: DATA, WII_DEMO: '1', WII_SEED: '5', WII_SPEED: '1.3' },
    stdio: 'ignore',
    detached: true,
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) return; } catch { /* pas encore prêt */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Serveur de test injoignable');
});
// Groupe de processus entier : tsx lance un second processus node qui survivrait sinon.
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

/** Appuie 250 ms après le vert, depuis la page : en rendu logiciel, une capture peut durer plus que les 2,5 s du feu. */
const tapOnGreen = (p: Page) => p.evaluate(() => {
  const id = setInterval(() => {
    const pad = document.querySelector('.reflex-pad.go');
    if (!pad) return;
    clearInterval(id);
    setTimeout(() => pad.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), 250);
  }, 30);
});

test('Autoroute et mystères joués depuis les téléphones', async ({ browser }) => {
  test.setTimeout(600_000);
  const mac = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const errors: string[] = [];
  mac.on('pageerror', (e) => errors.push(`mac: ${e.message}`));
  await mac.goto(`${BASE}/`);
  await mac.getByRole('button', { name: 'Créer une partie' }).click();
  const code = (await mac.getByLabel(/Code de salle/).getAttribute('aria-label'))!.slice(-4);
  const phones = [await phone(browser), await phone(browser), await phone(browser)];
  phones.forEach((p, i) => p.on('pageerror', (e) => errors.push(`tel${i}: ${e.message}`)));
  const [max, lea, tom] = phones as [Page, Page, Page];
  await join(max, code, 'Max', 'Humains', 'Le Tonton en Claquettes');
  await join(lea, code, 'Léa', 'Têtes d’animal', 'L’Humain Grenouille');
  await join(tom, code, 'Tom', 'Animaux', 'Le Pigeon Boxeur');
  await mac.getByRole('button', { name: 'Lancer la partie' }).click();

  for (let i = 0; i < 40 && !(await mac.locator('.board-stage').isVisible()); i++) {
    for (const ph of phones) {
      if (await ph.locator('.board-phone').count()) continue;
      const b = ph.getByRole('button', { name: 'Lancer le dé' });
      if (await b.isVisible()) await b.click().catch(() => {});
    }
    await mac.waitForTimeout(300);
  }
  await expect(mac.locator('.board-stage')).toBeVisible({ timeout: 20_000 });
  const skipBtn = mac.getByRole('button', { name: /Passer/ });
  const demo = mac.getByLabel('Démo case');

  /** Toutes les fiches en attente sont validées depuis les téléphones. */
  const clearSheets = async () => {
    for (let i = 0; i < 20; i++) {
      let any = false;
      for (const ph of phones) {
        const ok = ph.getByRole('button', { name: 'Valider' });
        if (await ok.isVisible().catch(() => false)) { any = true; await ok.click().catch(() => {}); }
      }
      if (!any && !(await mac.locator('.pause-veil').count())) return;
      await mac.waitForTimeout(250);
    }
  };
  /** Attend le dé du joueur suivant (fiches réglées, animations passées si besoin). */
  const waitRoll = async () => {
    for (let i = 0; i < 80; i++) {
      await clearSheets();
      if (await demo.isEnabled({ timeout: 2000 }).catch(() => false)) return;
      // Une distribution en attente : le joueur choisit le premier avatar proposé.
      for (const p of phones) {
        const g = p.locator('.give-btn:not([disabled])').first();
        if (await g.isVisible().catch(() => false)) await g.click().catch(() => {});
      }
      await mac.waitForTimeout(300);
    }
    throw new Error('Le dé suivant n’arrive pas');
  };
  const active = async () => {
    for (let i = 0; i < 40; i++) {
      for (const ph of phones) if (await ph.locator('.fx-screen').count()) return ph;
      await mac.waitForTimeout(150);
    }
    throw new Error('Aucun téléphone ne montre la case');
  };

  /** Pose le joueur actif sur une case (bouton Démo case), en réessayant si le Mac n'était pas prêt. */
  const land = async (value: string) => {
    for (let i = 0; i < 4; i++) {
      await waitRoll();
      await demo.selectOption(value);
      const msg = await mac.locator('.gc-msg').textContent({ timeout: 1500 }).catch(() => null);
      if (msg) console.log(`Mac : ${msg}`);
      if (await mac.locator('.effect-card').waitFor({ timeout: 4000 }).then(() => true, () => false)) return;
      console.log(`Démo ${value} refusée : ${await mac.locator('.gc-msg').textContent().catch(() => '?')}`);
    }
    throw new Error(`Démo ${value} impossible`);
  };

  await waitRoll();

  // 1. Autoroute : « Plus » sous 8, « Moins » au-dessus, jusqu'au bout (Passer en dernier recours).
  await land('autoroute');
  const ph = await active();
  await expect(mac.locator('.auto-row .pcard')).toHaveCount(5);
  await mac.screenshot({ path: `${SHOTS}/mac-1-autoroute.png` });
  await ph.screenshot({ path: `${SHOTS}/tel-1-autoroute.png` });
  let sawMiss = false;
  for (let i = 0; i < 70; i++) {
    if (await mac.locator('.effect-card .fx-verdict').filter({ hasText: /Autoroute réussie|Sortie/ }).count()) break;
    if (!sawMiss && await mac.locator('.fx-verdict.lose').count()) {
      sawMiss = true;
      await mac.screenshot({ path: `${SHOTS}/mac-2-autoroute-rate.png` });
    }
    await clearSheets();
    const plus = ph.getByRole('button', { name: /Plus/ });
    if (await plus.isEnabled({ timeout: 300 }).catch(() => false)) {
      const label = (await ph.locator('.pcard').first().getAttribute('aria-label')) ?? '7';
      const rank = ({ V: 11, D: 12, R: 13, A: 14 } as Record<string, number>)[label.slice(0, -1)] ?? Number(label.slice(0, -1));
      await ph.getByRole('button', { name: rank < 8 ? /Plus/ : /Moins/ }).click({ timeout: 1000 }).catch(() => {});
    }
    if (i === 55) await skipBtn.click({ timeout: 2000 }).catch(() => {});
    await mac.waitForTimeout(400);
  }
  await mac.screenshot({ path: `${SHOTS}/mac-3-autoroute-fin.png` });
  await waitRoll();

  // 2. Buzzer : tout le monde attend le vert, puis appuie.
  await land('mystere:buzzer');
  await mac.waitForTimeout(800);
  await mac.screenshot({ path: `${SHOTS}/mac-4-mystere-intro.png` });
  await max.screenshot({ path: `${SHOTS}/tel-2-mystere-intro.png` });
  await expect(max.locator('.reflex-pad.buzzer')).toBeVisible({ timeout: 15_000 });
  for (const p of [lea, tom, max]) await tapOnGreen(p);
  const star = mac.locator('.mys-p.star').first().waitFor({ timeout: 20_000 });
  await mac.screenshot({ path: `${SHOTS}/mac-5-buzzer.png` });
  await star;
  await mac.screenshot({ path: `${SHOTS}/mac-6-buzzer-resultat.png` });
  await waitRoll();

  // 3. Dés collectifs, avec relances éventuelles et distribution du plus haut.
  await land('mystere:des');
  for (let i = 0; i < 80; i++) {
    for (const p of phones) {
      const b = p.getByRole('button', { name: /Lancer/ });
      if (await b.isEnabled({ timeout: 100 }).catch(() => false)) await b.click({ timeout: 1000 }).catch(() => {});
    }
    if (await mac.locator('.mys-p.dice').count()) await mac.screenshot({ path: `${SHOTS}/mac-7-des.png` });
    if (await mac.locator('.mystery-card .fx-give, .mystery-card .fx-verdict').count()) break;
    await mac.waitForTimeout(250);
  }
  for (const p of phones) if (await p.locator('.give-grid').isVisible().catch(() => false)) await p.screenshot({ path: `${SHOTS}/tel-3-des-distribuer.png` });
  await mac.screenshot({ path: `${SHOTS}/mac-8-des-resultat.png` });
  await waitRoll();

  // 4. Question éclair : chacun répond.
  await land('mystere:question');
  await expect(max.locator('.answer-btn')).toHaveCount(4, { timeout: 15_000 });
  await mac.screenshot({ path: `${SHOTS}/mac-9-question.png` });
  await max.screenshot({ path: `${SHOTS}/tel-4-question.png` });
  for (const [i, p] of phones.entries()) await p.locator('.answer-btn').nth(i).click();
  await expect(mac.locator('.mys-p .tone').first()).toBeVisible({ timeout: 10_000 });
  await mac.screenshot({ path: `${SHOTS}/mac-10-question-resultat.png` });
  await waitRoll();

  // 5. Calcul éclair : Léa trouve, Max se trompe, Tom ne répond pas.
  await land('mystere:calcul');
  await expect(lea.locator('.answer-btn')).toHaveCount(4, { timeout: 15_000 });
  const expr = ((await lea.locator('.fx-phone-q').textContent()) ?? '').replace(' = ?', '').replace('×', '*').replace('−', '-');
  const value = String(Function(`return ${expr}`)());
  await lea.locator('.answer-btn', { hasText: new RegExp(`^[A-D]${value}$`) }).click();
  await max.locator('.answer-btn').filter({ hasNotText: new RegExp(`^[A-D]${value}$`) }).first().click();
  await expect(mac.locator('.mystery-card .fx-give, .mystery-card .fx-verdict')).toBeVisible({ timeout: 20_000 });
  await mac.screenshot({ path: `${SHOTS}/mac-11-calcul.png` });
  await expect(lea.locator('.give-grid')).toBeVisible();
  await lea.screenshot({ path: `${SHOTS}/tel-5-calcul-gagne.png` });
  await waitRoll();

  // 6. Trois coffres : choix secrets, ouverture simultanée.
  await land('mystere:coffres');
  await expect(max.locator('.chest-btn')).toHaveCount(3, { timeout: 15_000 });
  await max.screenshot({ path: `${SHOTS}/tel-6-coffres.png` });
  await max.locator('.chest-btn').nth(0).click();
  await lea.locator('.chest-btn').nth(0).click();
  await expect(mac.locator('.mys-p.done')).toHaveCount(2);
  await mac.screenshot({ path: `${SHOTS}/mac-12-coffres.png` });
  await tom.locator('.chest-btn').nth(2).click();
  await expect(mac.locator('.chest.open')).toHaveCount(3, { timeout: 10_000 });
  // Même coffre, même résultat : Max et Léa ont la même ligne sur le Mac (lue aussitôt, avant la suite du tour).
  const lineOf = (n: string) => mac.locator('.mys-p', { hasText: n }).locator('.tone').getAttribute('class', { timeout: 3000 });
  expect(await lineOf('Max')).toBe(await lineOf('Léa'));
  await mac.screenshot({ path: `${SHOTS}/mac-13-coffres-ouverts.png` });
  await waitRoll();

  expect(errors).toEqual([]);
});
