#!/usr/bin/env node
/**
 * Mode Internet : lance le serveur Wii Cuite et l'expose en HTTPS public via
 * un tunnel Cloudflare gratuit (sans compte). Le QR code du Mac contient alors
 * l'adresse publique : les téléphones peuvent rejoindre en 4G/5G.
 *
 * Prérequis sur Mac : brew install cloudflared
 */
import { spawn, spawnSync } from 'node:child_process';

const PORT = process.env.PORT ?? '3000';

if (spawnSync('cloudflared', ['--version']).error) {
  console.error('\n❌ cloudflared est introuvable. Installe-le avec :  brew install cloudflared\n');
  process.exit(1);
}

console.log('🌍 Ouverture du tunnel HTTPS public…');
const tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`], { stdio: ['ignore', 'pipe', 'pipe'] });
let server = null;

const onLine = (buf) => {
  const m = buf.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  if (!m || server) return;
  const url = m[0];
  console.log(`✅ Adresse publique : ${url}`);
  server = spawn('npx', ['tsx', 'server/src/index.ts'], {
    stdio: 'inherit',
    env: { ...process.env, PORT, PUBLIC_URL: url, NODE_ENV: 'production' },
  });
  setTimeout(() => {
    console.log(`\n👉 Sur le Mac, ouvre : http://localhost:${PORT}  (le QR code contiendra ${url})\n`);
    if (process.platform === 'darwin') spawn('open', [`http://localhost:${PORT}`]);
  }, 1500);
};
tunnel.stdout.on('data', onLine);
tunnel.stderr.on('data', onLine);

const stop = () => { tunnel.kill(); server?.kill(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
