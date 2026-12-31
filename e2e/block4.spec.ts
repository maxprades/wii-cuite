import { test, expect, devices, type Browser, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';

/**
 * Bloc 4 : cases du plateau. Mac + 3 téléphones en contextes indépendants.
 * Le bouton « Démo case » (WII_DEMO=1) pose le joueur actif sur une case
 * précise : défis (calcul, mémoire, réflexe, question), hasard (roulette,
 * dé, enveloppes), attribution et piège, chacun joué depuis le téléphone.
 */
const PORT = Number(process.env.E2E_PORT ?? 3100) + 3;
const BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.SHOTS_DIR ?? 'docs/captures/bloc4';
mkdirSync(SHOTS, { recursive: true });
const DATA = mkdtempSync(pathJoin(tmpdir(), 'wii-cuite-e2e-4-'));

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

test('pièges, défis, hasard et attributions joués depuis les téléphones', async ({ browser }) => {
  test.setTimeout(420_000);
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
  // 1. Défi calcul : bonne réponse calculée depuis l'énoncé affiché.
  await land('defi:calcul');
  await expect(mac.locator('.effect-card')).toContainText('Calcul mental');
  let ph = await active();
  await expect(ph.locator('.answer-btn')).toHaveCount(4, { timeout: 10_000 });
  await mac.waitForTimeout(700);
  await mac.screenshot({ path: `${SHOTS}/mac-1-calcul.png` });
  await ph.screenshot({ path: `${SHOTS}/tel-1-calcul.png` });
  const expr = ((await ph.locator('.fx-phone-q').textContent()) ?? '').replace(' = ?', '').replace('×', '*').replace('−', '-');
  const value = String(Function(`return ${expr}`)());
  await ph.locator('.answer-btn', { hasText: new RegExp(`^[A-D]${value}$`) }).click();
  await expect(mac.locator('.fx-verdict.win')).toBeVisible();
  await expect(ph.locator('.fx-phone.result.win')).toBeVisible();
  await mac.screenshot({ path: `${SHOTS}/mac-2-calcul-reussi.png` });
  await waitRoll();

  // 2. Défi mémoire : la suite est montrée, puis refaite sur le téléphone.
  await land('defi:memoire');
  ph = await active();
  await expect(mac.locator('.mem-seq i')).toHaveCount(5, { timeout: 10_000 });
  await expect(ph.locator('.mem-seq i')).toHaveCount(5);
  const colors = await ph.locator('.mem-seq i').evaluateAll((els) => els.map((e) => (e as HTMLElement).style.background));
  await mac.waitForTimeout(400);
  await mac.screenshot({ path: `${SHOTS}/mac-3-memoire.png` });
  await ph.screenshot({ path: `${SHOTS}/tel-2-memoire.png` });
  await expect(ph.locator('.answer-btn.mem')).toHaveCount(4, { timeout: 10_000 });
  const hex = ['rgb(232, 69, 60)', 'rgb(46, 125, 225)', 'rgb(47, 180, 86)', 'rgb(245, 180, 0)'];
  for (const c of colors) await ph.locator('.answer-btn.mem').nth(hex.indexOf(c)).click();
  await expect(mac.locator('.fx-verdict.win')).toBeVisible();
  await waitRoll();

  // 3. Défi réflexe : rouge, puis vert ; un faux départ serait un échec.
  await land('defi:reflexe');
  ph = await active();
  await expect(ph.locator('.reflex-pad.wait')).toBeVisible({ timeout: 10_000 });
  await tapOnGreen(ph);
  // Attente armée avant les captures, qui durent parfois plus que l'affichage du résultat.
  const reflexWon = ph.locator('.fx-phone.result.win').waitFor({ timeout: 20_000 }).then(() => ph.screenshot({ path: `${SHOTS}/tel-4-reflexe-resultat.png` }));
  await ph.screenshot({ path: `${SHOTS}/tel-3-reflexe-attente.png` });
  await mac.screenshot({ path: `${SHOTS}/mac-4-reflexe.png` });
  await reflexWon;
  await waitRoll();

  // 4. Roulette : le joueur lance, le Mac fait tourner la roue ; une distribution ouvre le choix par avatar.
  await land('hasard:roulette');
  ph = await active();
  await ph.getByRole('button', { name: /Lancer la roulette/ }).click();
  await mac.waitForTimeout(1200);
  await mac.screenshot({ path: `${SHOTS}/mac-5-roulette.png` });
  await expect(mac.locator('.effect-card .fx-verdict, .effect-card .fx-give')).toBeVisible({ timeout: 15_000 });
  if (await ph.locator('.give-grid').isVisible()) {
    await ph.screenshot({ path: `${SHOTS}/tel-5-distribuer.png` });
    await ph.locator('.give-btn').first().click();
  }
  await mac.waitForTimeout(400);
  await mac.screenshot({ path: `${SHOTS}/mac-6-roulette-resultat.png` });
  await waitRoll();

  // 5. Dé du destin, jusqu'à obtenir une distribution (choix du destinataire par avatar).
  let sawGive = (await ph.locator('.give-grid').count()) > 0;
  for (let round = 0; round < 6 && !sawGive; round++) {
    await land('hasard:de');
    ph = await active();
    await ph.getByRole('button', { name: /Lancer le dé/ }).click();
    await expect(mac.locator('.effect-card .fx-verdict, .effect-card .fx-give')).toBeVisible({ timeout: 15_000 });
    if (await mac.locator('.effect-card .fx-give').isVisible()) {
      sawGive = true;
      await expect(ph.locator('.give-btn')).toHaveCount(2);
      await mac.screenshot({ path: `${SHOTS}/mac-7-distribution.png` });
      await ph.screenshot({ path: `${SHOTS}/tel-5-distribuer.png` });
      await ph.locator('.give-btn').first().click();
      // Le destinataire reçoit une fiche « de la part de » ; la partie attend.
      await expect(mac.locator('.pause-veil')).toBeVisible();
      const receiver = await (async () => { for (const p of phones) if (await p.locator('.sheet-card').count()) return p; return null; })();
      expect(receiver).not.toBeNull();
      await expect(receiver!.locator('.sheet-from')).toContainText('De la part de');
      await receiver!.screenshot({ path: `${SHOTS}/tel-6-fiche-distribuee.png` });
    }
    await waitRoll();
  }
  expect(sawGive).toBe(true);

  // 6. Enveloppes, carte Attribution et question : joués puis réglés.
  await land('hasard:enveloppes');
  ph = await active();
  await ph.locator('.env-btn').nth(1).click();
  await expect(mac.locator('.envelope.open')).toHaveCount(2);
  await mac.screenshot({ path: `${SHOTS}/mac-8-enveloppes.png` });
  await mac.waitForTimeout(3000);
  if (await ph.locator('.give-btn').count()) await ph.locator('.give-btn').first().click();
  await waitRoll();

  await land('attribution');
  await expect(mac.locator('.fx-card')).toBeVisible();
  ph = await active();
  await mac.waitForTimeout(700);
  await mac.screenshot({ path: `${SHOTS}/mac-9-carte.png` });
  await ph.screenshot({ path: `${SHOTS}/tel-7-carte.png` });
  for (let i = 0; i < 30 && !(await ph.locator('.give-btn').count()) && !(await mac.locator('.effect-card .fx-verdict').count()); i++) await mac.waitForTimeout(250);
  if (await ph.locator('.give-btn').count()) await ph.locator('.give-btn').first().click();
  await waitRoll();

  await land('defi:question');
  ph = await active();
  await expect(ph.locator('.answer-btn')).toHaveCount(4, { timeout: 10_000 });
  await ph.screenshot({ path: `${SHOTS}/tel-8-question.png` });
  await mac.screenshot({ path: `${SHOTS}/mac-10-question.png` });
  // Mauvaise réponse possible : la fiche de 2 arrive alors sur ce téléphone.
  await ph.locator('.answer-btn').first().click();
  await expect(mac.locator('.fx-verdict')).toBeVisible();
  if (await mac.locator('.fx-verdict.lose').count()) {
    await expect(ph.locator('.sheet-amount b')).toHaveText('2');
    await ph.screenshot({ path: `${SHOTS}/tel-9-defi-rate-fiche.png` });
  }
  await waitRoll();

  // 7. Piège : le pion recule sur le chemin emprunté, puis le joueur suivant joue.
  const before = await mac.locator('.turn-banner .n').textContent();
  await land('piege');
  await expect(mac.locator('.effect-card.fx-piege')).toBeVisible({ timeout: 10_000 });
  const trapped = await Promise.any(phones.map((p) => p.locator('.fx-screen').waitFor({ timeout: 4000 }).then(() => p))).catch(() => null);
  await Promise.all([trapped?.screenshot({ path: `${SHOTS}/tel-10-piege.png` }), mac.screenshot({ path: `${SHOTS}/mac-11-piege.png` })]);
  await waitRoll();
  expect(await mac.locator('.turn-banner .n').textContent()).not.toBe(before);

  // 8. Passer pendant un défi : aucune attribution, le tour continue.
  await land('defi:calcul');
  ph = await active();
  await expect(ph.locator('.answer-btn')).toHaveCount(4, { timeout: 10_000 });
  await expect(skipBtn).toContainText('défi passé');
  // Passer se réarme 0,7 s après chaque étape ; l'attente du verdict est armée avant l'appui.
  await expect(skipBtn).toBeEnabled();
  const skipped = ph.locator('.fx-phone.result.skip').waitFor({ timeout: 20_000 });
  await skipBtn.dispatchEvent('click');
  await skipped;
  await expect(mac.locator('.pause-veil')).toHaveCount(0);
  await waitRoll();

  expect(errors).toEqual([]);
});
