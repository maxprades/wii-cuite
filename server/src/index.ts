import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createApp } from './app.ts';

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 3000);
const publicUrl = process.env.PUBLIC_URL?.replace(/\/$/, '') || undefined;

if (publicUrl && !publicUrl.startsWith('https://')) {
  console.warn(`⚠️  PUBLIC_URL (${publicUrl}) n'est pas en HTTPS : les téléphones en 4G risquent de ne pas pouvoir rejoindre.`);
}

const app = createApp({ port, publicUrl, staticDir: join(here, '../../client/dist') });
await app.listen();
console.log(`🍹 Wii Cuite écoute sur http://localhost:${port}`);
if (publicUrl) console.log(`🌍 Adresse publique pour les téléphones : ${publicUrl}`);
