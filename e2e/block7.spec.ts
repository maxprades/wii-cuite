import { test, expect, devices, type Browser, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';

/**
 * Bloc 7 : les neuf mini-jeux, chacun lancé par « Démo case » puis joué
 * quelques instants depuis trois téléphones (actions réelles), avec captures
 * Mac et téléphone, puis terminé par Passer sur le Mac. Vérifie aussi
 * qu'aucune erreur JavaScript n'apparaît et qu'on revient au plateau.
 */
const PORT = Number(process.env.E2E_PORT ?? 3100) + 7;
const BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.SHOTS_DIR ?? 'docs/captures/bloc7';
mkdirSync(SHOTS, { recursive: true });
const DATA = mkdtempSync(pathJoin(tmpdir(), 'wii-cuite-e2e-7-'));
const ONLY = process.env.GAMES?.split(',');

let server: ChildProcess | null = null;
test.beforeAll(async () => {
  server = spawn('node_modules/.bin/tsx', ['server/src/index.ts'], {
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'production', WII_DATA_DIR: DATA, WII_DEMO: '1', WII_SEED: '9', WII_SPEED: '2.5' },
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

const vis = (l: ReturnType<Page['locator']>) => l.first().isVisible().catch(() => false);
const tap = async (l: ReturnType<Page['locator']>) => { if (await vis(l)) { await l.first().click({ timeout: 1500 }).catch(() => {}); return true; } return false; };

/** Un coup plausible pour chaque jeu, sur un téléphone. */
async function playOnce(game: string, ph: Page) {
  const btn = (name: RegExp | string) => ph.getByRole('button', { name });
  switch (game) {
    case 'quiz': return tap(ph.locator('.g-choice:not([disabled])'));
    case 'jamais': return tap(ph.locator('.g-btn:not([disabled])'));
    case 'imposteur':
      if (await tap(btn('J’ai donné mon indice'))) return true;
      return tap(ph.locator('.give-btn:not([disabled])'));
    case 'tribunal':
      if (await vis(btn('Rendre le verdict'))) { await tap(ph.locator('.g-ans')); return tap(btn('Rendre le verdict')); }
      if (await vis(btn('Poser cette réponse'))) { await tap(ph.locator('.g-ans')); return tap(btn('Poser cette réponse')); }
      return false;
    case 'roulette':
      if (await vis(btn('Valider mes paris')) && await ph.locator('.g-ticket').count()) return tap(btn('Valider mes paris'));
      if (await tap(ph.locator('.g-kind.k-rouge:not([disabled])'))) { await tap(ph.locator('.g-row .g-btn', { hasText: /^1$/ })); return true; }
      return false;
    case 'pmu':
      if (await vis(btn('Valider mon ticket'))) {
        await tap(ph.locator('.g-horse').nth(1));
        await ph.locator('.g-rank').nth(3).click().catch(() => {});
        await ph.locator('.g-rank').nth(6).click().catch(() => {});
        return tap(btn('Valider mon ticket'));
      }
      return false;
    case 'nonante': {
      if (!(await ph.locator('.g-myturn').count())) return false;
      if (await tap(btn(/Plus de sortie/))) return true;
      await tap(ph.locator('.g-cardbtn:not([disabled])'));
      return (await tap(btn(/^Jouer/))) || tap(ph.locator('.g-btn', { hasText: /^\+/ }));
    }
    case 'pyramide':
      if (!(await ph.locator('.g-myturn').count())) return false;
      await tap(ph.locator('.g-pyr-c:not([disabled])'));
      return tap(btn(/Rouge/));
    case 'carre':
      if (await tap(btn('Menteur !'))) return true;
      if (await vis(btn('Pas d’annonce'))) {
        // Chacun annonce sur son premier emplacement (vrai ou bluff) et vise le premier joueur proposé.
        await ph.locator('.g-carre-hand .g-cardbtn').first().click({ timeout: 1500 }).catch(() => {});
        if (await tap(ph.locator('.give-btn'))) return true;
        return tap(btn('Pas d’annonce'));
      }
      return false;
  }
  return false;
}

const GAMES = ['quiz', 'jamais', 'imposteur', 'tribunal', 'roulette', 'pmu', 'nonante', 'pyramide', 'carre'].filter((g) => !ONLY || ONLY.includes(g));

test('les neuf mini-jeux se jouent depuis les téléphones et rendent la main au plateau', async ({ browser }) => {
  test.setTimeout(60_000 * (4 + GAMES.length * 2));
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
      await tap(ph.getByRole('button', { name: 'Lancer le dé' }));
    }
    await mac.waitForTimeout(300);
  }
  await expect(mac.locator('.board-stage')).toBeVisible({ timeout: 20_000 });
  const demo = mac.getByLabel('Démo case');
  const skipBtn = mac.locator('.game-controls .gc-btn', { hasText: 'Passer' });

  const housekeeping = async () => {
    for (const ph of phones) {
      await tap(ph.getByRole('button', { name: 'Valider' }));
      await tap(ph.locator('.fx-phone .give-btn:not([disabled])'));
    }
  };
  const waitRoll = async () => {
    for (let i = 0; i < 120; i++) {
      await housekeeping();
      if (await demo.isEnabled({ timeout: 1000 }).catch(() => false)) return;
      if (!(await mac.locator('.game-stage').count()) && !(await mac.locator('.pause-veil').count())) {
        const label = (await skipBtn.getAttribute('title').catch(() => '')) ?? '';
        if (/Passer : (?!dé de|choix de|fiche de)/.test(label) && await skipBtn.isEnabled().catch(() => false)) await skipBtn.dispatchEvent('click', {}, { timeout: 1500 }).catch(() => {});
      }
      await mac.waitForTimeout(300);
    }
    throw new Error('Le dé suivant n’arrive pas');
  };

  await waitRoll();
  for (const game of GAMES) {
    await test.step(game, async () => {
      await demo.selectOption(`minijeu:${game}`);
      await expect(mac.locator('.sel-wrap, .game-stage').first()).toBeVisible({ timeout: 10_000 });
      await mac.waitForTimeout(1200);
      await mac.screenshot({ path: `${SHOTS}/${game}-0-tirage.png` });
      await expect(mac.locator('.gs-intro')).toBeVisible({ timeout: 15_000 });
      await mac.waitForTimeout(800);
      await mac.screenshot({ path: `${SHOTS}/${game}-1-intro.png` });
      await expect(mac.locator('.gs-intro')).toBeHidden({ timeout: 20_000 });
      // Jeu : quelques secondes d'actions réelles, avec captures.
      const t0 = Date.now();
      let shot = 0;
      while (Date.now() - t0 < 30_000 && await mac.locator('.game-stage').count()) {
        let acted = false;
        for (const ph of phones) {
          if (await ph.locator('.g-phone .give-grid .give-btn').count() && !(await ph.locator('.g-carre-hand').count()) && game !== 'imposteur') {
            await tap(ph.locator('.give-btn')); acted = true; continue;
          }
          if (await playOnce(game, ph)) acted = true;
        }
        if (shot < 2 && (Date.now() - t0 > (shot === 0 ? 2500 : 14_000))) {
          await mac.screenshot({ path: `${SHOTS}/${game}-${2 + shot}-mac.png` });
          await phones[shot % 3]!.screenshot({ path: `${SHOTS}/${game}-${2 + shot}-tel.png` });
          shot++;
        }
        await mac.waitForTimeout(acted ? 400 : 700);
      }
      // Fin : Passer jusqu'au retour sur l'île (absents simulés).
      for (let i = 0; i < 400 && await mac.locator('.game-stage').count(); i++) {
        await housekeeping();
        for (const ph of phones) await tap(ph.locator('.g-phone .give-btn'));
        if (await skipBtn.isEnabled().catch(() => false)) await skipBtn.dispatchEvent('click', {}, { timeout: 1500 }).catch(() => {});
        if (i === 6 && await mac.locator('.g-end').count()) await mac.screenshot({ path: `${SHOTS}/${game}-4-fin.png` });
        await mac.waitForTimeout(250);
      }
      await expect(mac.locator('.game-stage')).toHaveCount(0, { timeout: 30_000 });
      await waitRoll();
    });
  }
  expect(errors).toEqual([]);
});
