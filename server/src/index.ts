import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createApp } from './app.ts';
import { seededDiceRng } from './rng.ts';

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 3000);
const publicUrl = process.env.PUBLIC_URL?.replace(/\/$/, '') || undefined;

if (publicUrl && !publicUrl.startsWith('https://')) {
  console.warn(`⚠️  PUBLIC_URL (${publicUrl}) n'est pas en HTTPS : les téléphones en 4G risquent de ne pas pouvoir rejoindre.`);
}

// Variables réservées aux tests automatiques : dés reproductibles et animations accélérées.
const seed = process.env.WII_SEED ? Number(process.env.WII_SEED) : undefined;
const speed = process.env.WII_SPEED ? Number(process.env.WII_SPEED) : undefined;
if (seed !== undefined || speed !== undefined) console.warn(`🧪 Mode test : graine ${seed ?? 'aucune'}, vitesse ×${speed ?? 1}`);

// Instantanés des parties : un redémarrage du serveur ne perd pas la soirée.
const dataDir = process.env.WII_DATA_DIR || join(here, '../../.data/rooms');
const demo = process.env.WII_DEMO === '1';
if (demo) console.warn('🧪 Bouton « Démo fiches » activé (WII_DEMO=1)');

const app = createApp({ port, publicUrl, staticDir: process.env.WII_STATIC_DIR ?? join(here, '../../client/dist'), rng: seed !== undefined ? seededDiceRng(seed) : undefined, speed, dataDir, demo });
await app.listen();
console.log(`💾 Parties enregistrées dans ${dataDir} (${app.registry.size} reprise(s))`);
const stop = async () => { await app.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
console.log(`🍹 Wii Cuite écoute sur http://localhost:${port}`);
if (publicUrl) console.log(`🌍 Adresse publique pour les téléphones : ${publicUrl}`);
