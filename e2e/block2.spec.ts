import { test, expect, devices, type Browser, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/**
 * Bloc 2 : partie complète sur l'île, Mac + 2 téléphones en contextes de navigateur
 * indépendants. Serveur de test : dés reproductibles (WII_SEED) et animations ×2,5.
 */
const BASE = `http://localhost:${Number(process.env.E2E_PORT ?? 3100) + 1}`;
const SHOTS = process.env.SHOTS_DIR ?? 'docs/captures/bloc2';
mkdirSync(SHOTS, { recursive: true });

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

test('partie complète sur l’île : dé, bifurcations, rechargements, arrivée exacte', async ({ browser }) => {
  test.setTimeout(1_200_000);
  const mac = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const errors: string[] = [];
  mac.on('pageerror', (e) => errors.push(e.message));
  await mac.goto(`${BASE}/`);
  await mac.getByRole('button', { name: 'Créer une partie' }).click();
  const code = (await mac.getByLabel(/Code de salle/).getAttribute('aria-label'))!.slice(-4);
  const phones = [await phone(browser), await phone(browser)];
  await join(phones[0]!, code, 'Max', 'Humains', 'Le Tonton en Claquettes');
  await join(phones[1]!, code, 'Léa', 'Têtes d’animal', 'L’Humain Grenouille');
  await mac.getByRole('button', { name: 'Lancer la partie' }).click();
  for (let i = 0; i < 30 && !(await mac.locator('.board-stage').isVisible()); i++) {
    for (const ph of phones) {
      const b = ph.getByRole('button', { name: 'Lancer le dé' });
      if (await b.isVisible()) await b.click({ timeout: 1500 }).catch(() => {});
    }
    await mac.waitForTimeout(300);
  }

  // Arrivée sur l'île : survol d'ouverture.
  await expect(mac.locator('.board-stage')).toBeVisible({ timeout: 20_000 });
  await expect(mac.getByText('Bienvenue sur l’île !')).toBeVisible();
  await mac.waitForTimeout(2500);
  await mac.screenshot({ path: `${SHOTS}/mac-1-ile.png` });

  const shot = new Set<string>();
  const once = async (name: string, page: Page) => { if (!shot.has(name)) { shot.add(name); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
  let forks = 0;
  let reloaded = false;

  let lastLabel = '';
  for (let i = 0; i < 1500; i++) {
    if (await mac.locator('.victory-card').isVisible()) break;
    for (const [k, ph] of phones.entries()) {
      const die = ph.getByRole('button', { name: 'Lancer le dé' });
      if (await die.isVisible().catch(() => false)) {
        await once('tel-1-de', ph);
        await once('tel-2-attente', phones[1 - k]!);
        await die.click({ timeout: 1500 }).catch(() => {});
        await die.click({ timeout: 200 }).catch(() => {}); // double appui volontaire
        if (!shot.has('mac-2-de')) { await mac.waitForTimeout(250); await once('mac-2-de', mac); }
      }
      const c2 = ph.getByRole('button', { name: 'Chemin 2' });
      if (await c2.isVisible().catch(() => false)) {
        // Critère 7 : exactement deux boutons sur le téléphone, détails sur le Mac.
        await expect(ph.locator('.fork-screen button')).toHaveCount(2);
        await expect(ph.getByRole('button', { name: 'Chemin 1' })).toBeVisible();
        await expect(mac.locator('.fork-card .opt')).toHaveCount(2);
        await expect(mac.locator('.fork-card')).toContainText('cases');
        await expect(mac.locator('.fork-card')).toContainText(/faible|moyen|fort/);
        await mac.waitForTimeout(500);
        await once(`mac-3-bifurcation-${forks}`, mac);
        await once(`tel-3-chemins-${forks}`, ph);
        await ph.getByRole('button', { name: forks % 2 ? 'Chemin 1' : 'Chemin 2' }).click();
        await expect(ph.getByText(/Chemin \d validé/)).toBeVisible();
        await once('tel-4-chemin-valide', ph);
        forks++;
        // Critères 41-42 : Mac rechargé et téléphone rechargé en pleine partie.
        if (!reloaded) {
          reloaded = true;
          await mac.reload();
          await expect(mac.locator('.board-stage')).toBeVisible();
          await phones[1 - k]!.reload();
          await expect(phones[1 - k]!.locator('.board-phone')).toBeVisible();
        }
      }
    }
    if (await mac.locator('.landed-card').isVisible().catch(() => false)) await once('mac-4-case', mac);
    // Effets des cases (bloc 4) : ce parcours vise la course ; on valide les fiches
    // et on passe les défis et tirages depuis le Mac (ils ont leur propre parcours).
    for (const ph of phones) {
      const ok = ph.getByRole('button', { name: 'Valider', exact: true });
      if (await ok.isVisible().catch(() => false)) await ok.click({ timeout: 1500 }).catch(() => {});
    }
    const skip = mac.getByRole('button', { name: /Passer/ });
    // Tout ce qui n'est ni le dé, ni un chemin, ni une fiche (testés ici depuis les téléphones) est passé.
    const label = ((await skip.textContent().catch(() => '')) ?? '').replace(/^.*Passer/, '').trim();
    if (process.env.E2E_DEBUG && (label !== lastLabel || i % 50 === 0)) { console.log(new Date().toISOString().slice(11, 19), label); lastLabel = label; }
    if (label && !/^(dé de|choix de|fiche de|rien à passer|en pause|animation du déplacement|annonce de la case|présentation)/.test(label)) await skip.dispatchEvent('click', {}, { timeout: 1500 }).catch(() => {}); // clic direct : le Mac émulé sans GPU traite mal les clics souris pendant le rendu 3D
    await mac.waitForTimeout(120);
  }

  await expect(mac.locator('.victory-card')).toBeVisible();
  await mac.waitForTimeout(1200);
  await mac.screenshot({ path: `${SHOTS}/mac-5-victoire.png` });
  const winner = (await phones[0]!.getByText('Tu as gagné !').isVisible()) ? phones[0]! : phones[1]!;
  await expect(winner.getByText('Tu as gagné !')).toBeVisible();
  await winner.screenshot({ path: `${SHOTS}/tel-5-victoire.png` });
  expect(forks).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
});
