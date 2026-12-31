import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Hébergement de fichiers simples (GitHub Pages) : /rejoindre/ doit exister pour de vrai. */
const joinPage = (dir: string): Plugin => ({
  name: 'page-rejoindre',
  closeBundle() {
    mkdirSync(`${dir}/rejoindre`, { recursive: true });
    copyFileSync(`${dir}/index.html`, `${dir}/rejoindre/index.html`);
    writeFileSync(`${dir}/.nojekyll`, '');
  },
});

export default defineConfig(({ mode }) => {
  const web = mode === 'web';
  const outDir = web ? 'dist-web' : 'dist';
  return {
    base: web ? '/wii-cuite/' : '/',
    plugins: [react(), ...(web ? [joinPage(`${import.meta.dirname}/${outDir}`)] : [])],
    server: {
      host: true,
      port: 5173,
      proxy: { '/socket.io': { target: 'http://localhost:3000', ws: true }, '/api': 'http://localhost:3000' },
    },
    build: { outDir, chunkSizeWarningLimit: 1500 },
  };
});
