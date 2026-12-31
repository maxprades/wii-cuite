import { test, expect, devices } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AVATARS } from '@wii-cuite/shared';
import { SocketPhone } from './socketPhone.ts';

/**
 * Salle pleine : le Mac et deux téléphones dans de vrais navigateurs, treize
 * téléphones par Socket.IO. Salon, seizième refusé, ordre, île, mystère et
 * les neuf mini-jeux, avec captures.
 */
const PORT = Number(process.env.E2E_PORT ?? 3100) + 9;
const BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.SHOTS_DIR ?? 'docs/captures/quinze';
const ONLY = process.env.GAMES?.split(',');
const GAMES = ['quiz', 'jamais', 'imposteur', 'tribunal', 'roulette', 'pmu', 'nonante', 'pyramide', 'carre'].filter((g) => !ONLY || ONLY.includes(g));
const NAMES = ['Maxou', 'Léa', 'Tom', 'Camille', 'Jean-Baptiste', 'Inès', 'Hugo', 'Zoé', 'Bastien', 'Manon', 'Karim', 'Chloé', 'Théo', 'Sarah', 'Mamie Jacqueline'];
/** Étape de chaque jeu qui remplit le plus l'écran : c'est elle qu'on photographie. */
const BUSY: Record<string, string> = { quiz: 'reveal', jamais: 'result', imposteur: 'result', tribunal: 'verdict', roulette: 'payout', pmu: 'race', nonante: 'play', pyramide: 'reveal', carre: 'decide' };
mkdirSync(SHOTS, { recursive: true });

let server: ChildProcess | null = null;
const autos: SocketPhone[] = [];
test.beforeAll(async () => {
  server = spawn('node_modules/.bin/tsx', ['server/src/index.ts'], {
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'production', WII_DATA_DIR: mkdtempSync(join(tmpdir(), 'wii-cuite-e2e-15-')), WII_DEMO: '1', WII_SEED: '9', WII_SPEED: '1' },
    stdio: 'ignore', detached: true,
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) return; } catch { /* pas encore prêt */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Serveur de test injoignable');
});
test.afterAll(() => {
  autos.forEach((a) => a.close());
  if (server?.pid) { try { process.kill(-server.pid, 'SIGKILL'); } catch { server.kill('SIGKILL'); } }
});

test('quinze joueurs : salon, ordre, île, mystère et tous les mini-jeux', async ({ browser }) => {
  test.setTimeout(60_000 * (8 + GAMES.length * 3));
  const errors: string[] = [];
  const mac = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage();
  mac.on('pageerror', (e) => errors.push(`mac: ${e.message}`));
  await mac.goto(BASE);
  await mac.getByRole('button', { name: 'Créer une partie' }).click();
  const code = (await mac.getByLabel(/Code de salle/).getAttribute('aria-label'))!.slice(-4);

  // Deux vrais navigateurs de téléphone, pour les écrans de choix à 14 personnes.
  const pages = [];
  for (let i = 0; i < 2; i++) {
    const ph = await (await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined } as never)).newPage();
    ph.on('pageerror', (e) => errors.push(`tel${i}: ${e.message}`));
    await ph.goto(`${BASE}/j/${code}`);
    await ph.getByPlaceholder('Ex. : Max').fill(NAMES[i]!);
    await ph.getByRole('button', { name: AVATARS[i]!.nom, exact: true }).click();
    await ph.getByRole('button', { name: 'Rejoindre la partie' }).click();
    await ph.getByRole('button', { name: /Je suis prêt/ }).click();
    pages.push(ph);
  }
  for (let i = 2; i < 15; i++) {
    const a = new SocketPhone(BASE, i);
    autos.push(a);
    expect((await a.join(code, NAMES[i]!, AVATARS[i * 2 - 1]!.id)).ok).toBe(true);
    if (i === 8) { await expect(mac.locator('.slot.panel')).toHaveCount(9); await mac.waitForTimeout(500); await mac.screenshot({ path: `${SHOTS}/01-salon-9.png` }); }
  }
  await expect(mac.locator('.slot.panel')).toHaveCount(15);
  await mac.waitForTimeout(600);
  await mac.screenshot({ path: `${SHOTS}/02-salon-15.png` });

  // Parties courtes : une manche suffit pour vérifier chaque écran.
  const host = await mac.evaluate(() => JSON.parse(localStorage.getItem('wii-cuite:host')!));
  const admin = new SocketPhone(BASE, 0);
  autos.push(admin);
  await admin.call('host:attach', host);
  const set = await admin.call('host:settings', { drinkMode: 'drinks', cap: 10, games: { quizQuestions: 5, statements: 4, pmuRaces: 1, rouletteSpins: 1, carreSize: 3, pyramidRows: 4 } });
  expect(set.ok, set.error).toBe(true);

  const late = await (await browser.newContext()).newPage();
  await late.goto(`${BASE}/j/${code}`);
  await expect(late.getByText('La partie est complète (15 joueurs maximum).')).toBeVisible();
  await late.close();

  const state = () => autos[0]!.room!;
  const until = async (what: string, ok: () => boolean, ms = 60_000, tick?: () => Promise<void>) => {
    for (const t0 = Date.now(); Date.now() - t0 < ms;) { if (ok()) return; await tick?.(); await mac.waitForTimeout(120); }
    throw new Error(`Attente dépassée : ${what} (${state().phase}, ${state().board?.step}, ${JSON.stringify(state().board?.game?.view)?.slice(0, 200)})`);
  };
  /** Les deux vrais téléphones : valident, lancent, choisissent la première proposition. */
  const pagesPlay = async () => {
    for (const ph of pages) {
      for (const sel of ['.sheet-btn.ok', '.die-btn', '.path-btn.p1:not([disabled])', '.give-btn:not([disabled])', '.go-btn:not([disabled])', '.g-pass']) {
        const l = ph.locator(sel).first();
        if (await l.isVisible().catch(() => false)) { await l.click({ timeout: 800 }).catch(() => {}); break; }
      }
    }
  };
  const skip = async () => { await mac.locator('.game-controls .gc-btn', { hasText: 'Passer' }).dispatchEvent('click', {}, { timeout: 1500 }).catch(() => {}); };

  await mac.getByRole('button', { name: 'Lancer la partie' }).click();
  await until('premiers dés', () => state().phase === 'order' && state().order!.history.length >= 13);
  await mac.waitForTimeout(2500);
  await mac.screenshot({ path: `${SHOTS}/03-ordre-des.png` });
  await until('ordre établi', () => state().phase !== 'order', 90_000, pagesPlay);
  await mac.waitForTimeout(2500);
  await mac.screenshot({ path: `${SHOTS}/04-ordre-final.png` });

  // Au premier dé, les quinze pions sont encore au départ.
  autos.forEach((a) => { a.active = false; });
  await until('premier tour', () => state().board?.step === 'roll');
  await mac.waitForTimeout(6000);
  await mac.screenshot({ path: `${SHOTS}/05-ile-depart.png` });
  autos.forEach((a) => { a.active = true; });

  const demo = mac.getByLabel('Démo case');
  /** Attend un tour de dé, joueurs automatiques en pause pour laisser le Mac choisir la case. */
  const land = async (value: string) => {
    for (const t0 = Date.now(); Date.now() - t0 < 120_000;) {
      autos.forEach((a) => { a.active = state().board?.step !== 'roll'; });
      if (state().board?.step === 'roll' && state().pause.frozenAt === null && await demo.isEnabled({ timeout: 500 }).catch(() => false)) {
        await demo.selectOption(value);
        await until(value, () => state().board?.step !== 'roll', 5000);
        autos.forEach((a) => { a.active = true; });
        return;
      }
      // Reste de l'étape précédente : fiches et distributions des vrais téléphones.
      if (state().board?.step !== 'roll') await pagesPlay();
      await mac.waitForTimeout(150);
    }
    throw new Error(`Pas de tour libre pour ${value} : ${state().board?.step}, pause ${JSON.stringify(state().pause)}, effet ${JSON.stringify(state().board?.effect)?.slice(0, 600)}`);
  };

  await land('mystere:des');
  await until('dés révélés', () => state().board?.effect?.phase === 'reveal', 40_000, pagesPlay);
  await mac.waitForTimeout(900);
  await mac.screenshot({ path: `${SHOTS}/06-mystere-des.png` });

  let grid = false;
  for (const game of GAMES) {
    await test.step(game, async () => {
      await land(`minijeu:${game}`);
      const view = () => state().board?.game?.view as any;
      const inGame = () => state().board?.step === 'minigame';
      await until(`${game} démarre`, () => !!view(), 40_000);
      await mac.waitForTimeout(1200);
      await mac.screenshot({ path: `${SHOTS}/${game}-1.png` });
      if (game === 'carre') {
        await until('annonce', () => view()?.phase === 'announce', 30_000);
        await pages[0]!.locator('.g-carre-hand .g-cardbtn').first().click({ timeout: 1500 }).catch(() => {});
      }
      await pages[0]!.screenshot({ path: `${SHOTS}/${game}-tel.png` });
      let shot = false, gives = false, pause = false;
      const t0 = Date.now();
      while (inGame() && Date.now() - t0 < 110_000) {
        if (!shot && view()?.phase === BUSY[game] && state().pause.frozenAt === null) { shot = true; await mac.waitForTimeout(500); await mac.screenshot({ path: `${SHOTS}/${game}-2.png` }); }
        if (!gives && (state().board?.game?.gives.length ?? 0) >= 3) { gives = true; await mac.screenshot({ path: `${SHOTS}/${game}-gives.png` }); }
        if (!pause && state().pause.sheets.length >= 8) { pause = true; await mac.screenshot({ path: `${SHOTS}/${game}-pause.png` }); }
        if (!grid && await pages[0]!.locator('.give-grid').isVisible().catch(() => false)) { grid = true; await pages[0]!.screenshot({ path: `${SHOTS}/tel-choix-parmi-14.png` }); }
        if (state().board?.game?.phase === 'end') { await mac.waitForTimeout(700); await mac.screenshot({ path: `${SHOTS}/${game}-3-fin.png` }); await until('retour au plateau', () => !inGame(), 30_000, pagesPlay); break; }
        await pagesPlay();
        // Deux joueurs qui ne répondent pas ne doivent pas retenir les treize autres dans ce test.
        if (Date.now() - t0 > 12_000) await skip();
        await mac.waitForTimeout(100);
      }
      expect(inGame(), `${game} rend la main au plateau`).toBe(false);
      expect(shot, `${game} : étape ${BUSY[game]} atteinte`).toBe(true);
    });
  }
  expect(errors).toEqual([]);
  expect(autos.flatMap((a) => a.errors)).toEqual([]);
});
