import { test, expect, devices, type Browser, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/**
 * Bloc 1 : un Mac et des téléphones dans des contextes de navigateur indépendants
 * (identités, stockage et connexions distincts), comme des appareils séparés.
 */
const SHOTS = process.env.SHOTS_DIR ?? 'docs/captures';
mkdirSync(SHOTS, { recursive: true });

const PLAYERS = [
  { name: 'Max', fam: 'Humains', av: 'Le Tonton en Claquettes' },
  { name: 'Léa', fam: 'Têtes d’animal', av: 'L’Humain Grenouille' },
  { name: 'Sam', fam: 'Animaux', av: 'Le Pigeon Boxeur' },
  { name: 'Inès', fam: 'Têtes d’animal', av: 'Le Chat Agent Secret' },
  { name: 'Tom', fam: 'Animaux', av: 'La Loutre Championne' },
  { name: 'Jade', fam: 'Humains', av: 'La Diva du Camping' },
];

async function phone(browser: Browser) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined } as never);
  return ctx.newPage();
}

async function join(page: Page, url: string, p: (typeof PLAYERS)[number]) {
  await page.goto(url);
  await page.getByPlaceholder('Ex. : Max').fill(p.name);
  await page.getByRole('tab', { name: p.fam }).click();
  await page.getByRole('button', { name: p.av, exact: true }).click();
  await page.getByRole('button', { name: 'Rejoindre la partie' }).click();
  await expect(page.getByRole('button', { name: /Je suis prêt/ })).toBeVisible();
}

async function playOrder(mac: Page, phones: Page[]) {
  // Chaque téléphone appelé lance son dé, y compris pour les relances d'égalité.
  for (let i = 0; i < 40; i++) {
    if (await mac.getByText('Ordre de passage').first().isVisible() || await mac.locator('.board-stage').count()) break;
    for (const ph of phones) {
      const btn = ph.getByRole('button', { name: 'Lancer le dé' });
      if (await btn.isVisible()) {
        await btn.click();
        await btn.click({ timeout: 300 }).catch(() => {}); // double appui volontaire
      }
    }
    await mac.waitForTimeout(400);
  }
}

test('Mac + 6 téléphones : salle, QR, places libres, reconnexion, prêt, ordre au dé', async ({ browser }) => {
  const macCtx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const mac = await macCtx.newPage();
  await mac.goto('/');
  await mac.screenshot({ path: `${SHOTS}/mac-1-accueil.png` });
  await mac.getByRole('button', { name: 'Créer une partie' }).click();
  await expect(mac.getByText('Rejoindre la partie')).toBeVisible();
  const code = (await mac.getByLabel(/Code de salle/).getAttribute('aria-label'))!.slice(-4);
  await expect(mac.getByAltText(/QR code vers .*\/rejoindre\/#[A-Z]{4}$/)).toBeVisible();

  const phones: Page[] = [];
  // Le premier joueur saisit le code à la main ; les autres arrivent par le lien du QR code.
  const p0 = await phone(browser);
  await p0.goto('/rejoindre');
  await p0.screenshot({ path: `${SHOTS}/tel-1-code.png` });
  await p0.getByPlaceholder('ABCD').fill(code.toLowerCase());
  await p0.getByRole('button', { name: 'Continuer' }).click();
  await p0.getByPlaceholder('Ex. : Max').fill(PLAYERS[0]!.name);
  await p0.getByRole('button', { name: PLAYERS[0]!.av, exact: true }).click();
  await p0.screenshot({ path: `${SHOTS}/tel-2-avatar.png` });
  await p0.getByRole('button', { name: 'Rejoindre la partie' }).click();
  await expect(p0.getByRole('button', { name: /Je suis prêt/ })).toBeVisible();
  phones.push(p0);

  for (const p of PLAYERS.slice(1)) {
    const ph = await phone(browser);
    await join(ph, `/j/${code}`, p);
    phones.push(ph);
  }
  await expect(mac.locator('.slot.panel')).toHaveCount(6);

  // La salle va jusqu'à 15 (e2e/crowd.spec.ts vérifie le 16e refusé) : à 6, il reste des places.
  await expect(mac.locator('.slot.empty')).toHaveCount(2);

  // Rafraîchissement d'un téléphone : même joueur, pas de doublon.
  await phones[1]!.reload();
  await expect(phones[1]!.getByRole('button', { name: /Je suis prêt/ })).toBeVisible();
  await expect(mac.locator('.slot.panel')).toHaveCount(6);

  for (const ph of phones.slice(0, 4)) await ph.getByRole('button', { name: /Je suis prêt/ }).click();
  await expect(mac.getByRole('button', { name: 'Lancer la partie' })).toBeDisabled();
  await mac.waitForTimeout(600);
  await mac.screenshot({ path: `${SHOTS}/mac-2-salon.png` });
  await phones[0]!.screenshot({ path: `${SHOTS}/tel-3-pret.png` });
  for (const ph of phones.slice(4)) await ph.getByRole('button', { name: /Je suis prêt/ }).click();
  await expect(mac.getByRole('button', { name: 'Lancer la partie' })).toBeEnabled();
  await mac.getByRole('button', { name: 'Lancer la partie' }).click();

  await expect(mac.getByText('Qui commence ?')).toBeVisible();
  await expect(phones[2]!.getByRole('button', { name: 'Lancer le dé' })).toBeVisible();
  await mac.waitForTimeout(1500);
  await mac.screenshot({ path: `${SHOTS}/mac-3-tirage.png` });
  await phones[2]!.screenshot({ path: `${SHOTS}/tel-4-de.png` });

  // Trois joueurs lancent, on capture l'état intermédiaire.
  for (const ph of phones.slice(0, 3)) await ph.getByRole('button', { name: 'Lancer le dé' }).click();
  await mac.waitForTimeout(2200);
  await mac.screenshot({ path: `${SHOTS}/mac-4-lancers.png` });
  await phones[0]!.screenshot({ path: `${SHOTS}/tel-5-attente.png` });

  // Le Mac est rechargé en plein tirage : il retrouve la scène sans rejouer les dés.
  await mac.reload();
  await expect(mac.getByText('Qui commence ?')).toBeVisible();

  await playOrder(mac, phones);
  await expect(mac.locator('.order-panel li')).toHaveCount(6);
  // Le téléphone d'abord : l'écran d'ordre ne dure que quelques secondes, moins qu'une capture 3D du Mac en rendu logiciel.
  await expect(phones[3]!.getByText(/Tu commences|Tu joues en/)).toBeVisible();
  await phones[3]!.screenshot({ path: `${SHOTS}/tel-6-ordre.png` });
  await mac.waitForTimeout(1800);
  await mac.screenshot({ path: `${SHOTS}/mac-5-ordre.png` });

  // Un nouveau venu ne peut plus entrer après le lancement.
  const late = await phone(browser);
  await late.goto(`/j/${code}`);
  await expect(late.getByText(/déjà commencé/)).toBeVisible();
});

test('à 2 joueurs, la partie se lance', async ({ browser }) => {
  const mac = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await mac.goto('/');
  await mac.getByRole('button', { name: 'Créer une partie' }).click();
  const code = (await mac.getByLabel(/Code de salle/).getAttribute('aria-label'))!.slice(-4);
  const a = await phone(browser);
  const b = await phone(browser);
  await join(a, `/j/${code}`, PLAYERS[2]!);
  await expect(mac.getByText('Il faut au moins 2 joueurs')).toBeVisible();
  await join(b, `/j/${code}`, PLAYERS[1]!);
  await a.getByRole('button', { name: /Je suis prêt/ }).click();
  await b.getByRole('button', { name: /Je suis prêt/ }).click();
  await mac.getByRole('button', { name: 'Lancer la partie' }).click();
  // Attente armée avant les dés : l'écran d'ordre ne reste que 6 s.
  const order = mac.locator('.order-panel li').nth(1).waitFor({ timeout: 60_000 });
  await playOrder(mac, [a, b]);
  await order;
});
