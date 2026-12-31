import { test, expect, devices, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';
import { join as path } from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { startRelay } from '../e2e/relayServer.ts';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results/lien';
mkdirSync(SHOTS, { recursive: true });
const DIST = path(import.meta.dirname, '../client/dist-web');

let relay: Awaited<ReturnType<typeof startRelay>>;
let base = '';
let stop = () => {};
test.beforeAll(async () => {
  if (!existsSync(DIST)) throw new Error('Lance d’abord npm run build:web');
  relay = await startRelay();
  // Même comportement que GitHub Pages : des fichiers, rien d'autre.
  const app = express().use('/wii-cuite', express.static(DIST));
  await new Promise<void>((r) => { const s = app.listen(0, () => { base = `http://localhost:${(s.address() as AddressInfo).port}/wii-cuite/`; r(); }); stop = () => s.close(); });
});
test.afterAll(async () => { stop(); await relay.close(); });

/** Seule différence avec la vraie page : les relais publics sont remplacés par un relais local. */
async function local(ctx: BrowserContext) {
  await ctx.addInitScript((url) => {
    const Real = window.WebSocket;
    window.WebSocket = class extends Real { constructor(_u: string | URL, p?: string | string[]) { super(url, p); } } as typeof WebSocket;
  }, relay.url);
  return ctx;
}
const phone = async (b: Browser) => (await local(await b.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined } as never))).newPage();
const click = (l: ReturnType<Page['locator']>) => l.dispatchEvent('click');

async function profile(p: Page, name: string, avatar: string) {
  await p.getByPlaceholder('Ex. : Max').fill(name);
  await p.getByRole('button', { name: avatar, exact: true }).click();
  await p.getByRole('button', { name: 'Rejoindre la partie' }).click();
  await p.getByRole('button', { name: /Je suis prêt/ }).click();
}

test('un lien ouvert sur le Mac, le QR scanné : la partie se joue sans serveur', async ({ browser }) => {
  const errors: string[] = [];
  const macCtx = await local(await browser.newContext({ viewport: { width: 1600, height: 900 } }));
  let mac = await macCtx.newPage();
  mac.on('pageerror', (e) => errors.push(`mac ${e.message}`));
  await mac.goto(`${base}?demo`);
  await mac.getByRole('button', { name: 'Créer une partie' }).click();
  const qr = (await mac.getByAltText(/QR code vers/).getAttribute('alt'))!.replace('QR code vers ', '');
  expect(qr).toMatch(/\/wii-cuite\/rejoindre\/#[A-Z]{4}$/);
  const code = qr.slice(-4);

  // Le premier scanne le QR code, le second tape le code à la main.
  const [a, b] = [await phone(browser), await phone(browser)];
  for (const p of [a, b]) p.on('pageerror', (e) => errors.push(`tel ${e.message}`));
  await a.goto(qr);
  await profile(a, 'Max', 'Le Tonton en Claquettes');
  await b.goto(`${base}rejoindre/`);
  await b.getByPlaceholder('ABCD').fill(code);
  await b.getByRole('button', { name: 'Continuer' }).click();
  await profile(b, 'Léa', 'La Diva du Camping');
  await expect(mac.getByText('Prêt !')).toHaveCount(2);
  await mac.screenshot({ path: `${SHOTS}/mac-salon.png` });

  // Téléphone rechargé : même place.
  await a.reload();
  await expect(a.getByText(/Prêt|prêt/).first()).toBeVisible();
  await expect(mac.locator('.slot.panel')).toHaveCount(2);

  await click(mac.getByRole('button', { name: 'Lancer la partie' }));
  const roll = async () => {
    for (const p of [a, b]) {
      const btn = p.getByRole('button', { name: 'Lancer le dé' });
      if (await btn.isEnabled({ timeout: 200 }).catch(() => false)) await btn.dispatchEvent('click', undefined, { timeout: 500 }).catch(() => {});
    }
  };
  await expect(async () => { await roll(); expect(await mac.locator('.order-stage, .tv').innerText()).toMatch(/Ordre de passage/); }).toPass({ timeout: 40_000 });
  const pass = mac.getByRole('button', { name: /Passer/ });
  const state = () => mac.evaluate(() => { const s = JSON.parse(localStorage.getItem('wii-cuite:partie')!); return { phase: s.phase, step: s.board?.step, turn: s.board?.turn, version: s.version }; });
  await expect(async () => { await pass.dispatchEvent('click', undefined, { timeout: 500 }).catch(() => {}); expect((await state()).step).toBe('roll'); }).toPass({ timeout: 40_000 });

  // Rechargé en pleine partie : elle continue sans repasser par la page de garde.
  await mac.reload();
  await expect(mac.getByRole('button', { name: /Pause/ })).toBeVisible();

  // Le jeu rouvert par le lien dans un autre onglet : page de garde, partie figée, l'ancien s'efface.
  const old = mac;
  mac = await macCtx.newPage();
  mac.on('pageerror', (e) => errors.push(`mac2 ${e.message}`));
  await mac.goto(base);
  await expect(old.getByText('ouvert dans un autre onglet')).toBeVisible();
  await old.close();
  await expect(mac.getByRole('button', { name: 'Créer une partie' })).toBeVisible();
  const frozen = await mac.evaluate(() => localStorage.getItem('wii-cuite:partie'));
  await mac.waitForTimeout(1500);
  expect(await mac.evaluate(() => localStorage.getItem('wii-cuite:partie'))).toBe(frozen);
  await mac.screenshot({ path: `${SHOTS}/mac-garde.png` });
  await click(mac.getByRole('button', { name: /Reprendre la partie en cours/ }));
  await expect(mac.getByRole('button', { name: /Pause/ })).toBeVisible();
  expect((await state()).phase).toBe('board');

  // Les téléphones se raccrochent seuls et la partie avance.
  const before = (await state()).turn;
  await expect(async () => { await roll(); expect((await state()).step).not.toBe('roll'); }).toPass({ timeout: 30_000 });
  await mac.waitForTimeout(1500);
  await mac.screenshot({ path: `${SHOTS}/mac-ile.png` });
  await a.screenshot({ path: `${SHOTS}/tel-ile.png` });
  expect((await state()).turn).toBeGreaterThanOrEqual(before);

  // Pause puis arrêt : retour à l'accueil, téléphones prévenus, nouvelle partie possible.
  await click(mac.getByRole('button', { name: /Pause/ }));
  await expect(mac.getByRole('button', { name: /Reprendre/ })).toBeVisible();
  await mac.screenshot({ path: `${SHOTS}/mac-pause.png` });
  await click(mac.getByRole('button', { name: /Arrêter la partie/ }));
  await mac.screenshot({ path: `${SHOTS}/mac-pause-sur.png` });
  await click(mac.getByRole('button', { name: 'Oui, tout arrêter' }));
  await expect(mac.getByRole('button', { name: 'Créer une partie' })).toBeVisible();
  expect(await mac.evaluate(() => localStorage.getItem('wii-cuite:partie'))).toBeNull();
  for (const p of [a, b]) await expect(p.getByText('L’hôte a arrêté la partie')).toBeVisible();
  await a.screenshot({ path: `${SHOTS}/tel-fin.png` });
  await mac.reload();
  await mac.getByRole('button', { name: 'Créer une partie' }).click();
  const next = (await mac.getByLabel(/Code de salle/).getAttribute('aria-label'))!.slice(-4);
  await a.getByRole('button', { name: 'Rejoindre une nouvelle partie' }).click();
  await a.getByPlaceholder('ABCD').fill(next);
  await a.getByRole('button', { name: 'Continuer' }).click();
  await profile(a, 'Max', 'Le Tonton en Claquettes');
  await expect(mac.getByText('Prêt !')).toHaveCount(1);

  // Un salon jamais lancé : le lien ramène à la page de garde, la salle reste accessible.
  await mac.goto('about:blank');
  await mac.goto(base);
  await expect(mac.getByRole('button', { name: 'Créer une partie' })).toBeVisible();
  await click(mac.getByRole('button', { name: `Retourner à la salle (${next})` }));
  await expect(mac.locator('.slot.panel')).toHaveCount(1);
  expect(errors).toEqual([]);
  console.log(`relais : ${relay.published} messages, ${Math.round(relay.bytes / 1024)} Ko`);
});
