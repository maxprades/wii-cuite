import * as THREE from 'three';
import type { TileKind } from '@wii-cuite/shared';

/**
 * Textures procédurales du plateau (aucune ressource externe) : grain « console
 * 2006 », couleurs franches, motifs lisibles de loin.
 */
function tex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, repeat = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function rnd(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function speckle(g: CanvasRenderingContext2D, s: number, base: string, dots: string[], count: number, rMax: number, seed: number) {
  const r = rnd(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < count; i++) {
    g.fillStyle = dots[Math.floor(r() * dots.length)]!;
    g.globalAlpha = 0.25 + r() * 0.5;
    g.beginPath();
    g.arc(r() * s, r() * s, 0.6 + r() * rMax, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

/** Textures d'un sol « par mètre » : la répétition suit les coordonnées monde des terrasses. */
export const groundTextures = () => ({
  sand: tex(256, (g, s) => speckle(g, s, '#f3d48a', ['#e2bb63', '#fff0c2', '#d6a851', '#f9e3a6'], 2800, 1.8, 7), 0.16),
  grass: tex(256, (g, s) => {
    speckle(g, s, '#55bf45', ['#3c9f36', '#74d65a', '#2f8a33', '#92e070'], 2600, 2.4, 11);
    const r = rnd(5);
    g.strokeStyle = 'rgba(30,110,30,.35)'; g.lineWidth = 1.4;
    for (let i = 0; i < 260; i++) { const x = r() * s, y = r() * s; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 4, y - 5 - r() * 4); g.stroke(); }
  }, 0.14),
  ruins: tex(256, (g, s) => {
    speckle(g, s, '#9fbf6a', ['#86a956', '#b6cf83', '#7d9c4c'], 1800, 2.2, 13);
    // dalles anciennes à moitié recouvertes d'herbe
    const r = rnd(9);
    for (let i = 0; i < 9; i++) {
      const x = r() * s, y = r() * s, w = 30 + r() * 40;
      g.fillStyle = 'rgba(205,196,176,.75)'; g.fillRect(x, y, w, w * 0.7);
      g.strokeStyle = 'rgba(110,100,85,.6)'; g.lineWidth = 2; g.strokeRect(x, y, w, w * 0.7);
    }
  }, 0.14),
  lava: tex(256, (g, s) => {
    speckle(g, s, '#4a3a36', ['#3a2c29', '#5d4a44', '#2e2220', '#6b5750'], 2400, 2.4, 17);
  }, 0.14),
  lavaGlow: tex(256, (g, s) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
    const r = rnd(23);
    g.strokeStyle = '#ff6a1a'; g.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      g.lineWidth = 1.5 + r() * 2.5;
      let x = r() * s, y = r() * s;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; g.lineTo(x, y); }
      g.stroke();
    }
  }, 0.14),
  summit: tex(256, (g, s) => {
    speckle(g, s, '#cfc6b4', ['#b3aa98', '#e3dccc', '#9e9584'], 1600, 2.4, 29);
    g.strokeStyle = 'rgba(90,80,70,.45)'; g.lineWidth = 3;
    for (let y = 0; y < s; y += 64) for (let x = (y / 64) % 2 ? 32 : 0; x < s; x += 64) g.strokeRect(x, y, 64, 64);
  }, 0.25),
  cliff: tex(256, (g, s) => {
    speckle(g, s, '#a0785a', ['#8a6448', '#b88d6a', '#73513a', '#c9a07a'], 2000, 3, 31);
    g.strokeStyle = 'rgba(70,45,30,.35)'; g.lineWidth = 3;
    const r = rnd(37);
    for (let y = 10; y < s; y += 22 + r() * 18) { g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= s; x += 32) g.lineTo(x, y + (r() - 0.5) * 8); g.stroke(); }
  }, 0.18),
  darkCliff: tex(256, (g, s) => {
    speckle(g, s, '#5a4a45', ['#46382f', '#6e5c55', '#3a2e29'], 2000, 3, 41);
    g.strokeStyle = 'rgba(20,10,8,.35)'; g.lineWidth = 3;
    const r = rnd(43);
    for (let y = 10; y < s; y += 20 + r() * 16) { g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= s; x += 32) g.lineTo(x, y + (r() - 0.5) * 8); g.stroke(); }
  }, 0.18),
});

export const makePlanks = () =>
  tex(128, (g, s) => {
    g.fillStyle = '#b07a45'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = i % 2 ? '#a06c3a' : '#bb854f';
      g.fillRect(0, (i * s) / 4 + 2, s, s / 4 - 4);
    }
    g.strokeStyle = 'rgba(70,40,20,.6)'; g.lineWidth = 3;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(0, (i * s) / 4); g.lineTo(s, (i * s) / 4); g.stroke(); }
    g.fillStyle = '#5b3a1e';
    for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(10, (i + 0.5) * (s / 4), 3, 0, 7); g.arc(s - 10, (i + 0.5) * (s / 4), 3, 0, 7); g.fill(); }
  });

export const makeWater = () =>
  tex(128, (g, s) => {
    const grd = g.createLinearGradient(0, 0, 0, s);
    grd.addColorStop(0, '#bff3ff'); grd.addColorStop(0.5, '#5fd0f5'); grd.addColorStop(1, '#bff3ff');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
    const r = rnd(51);
    g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3;
    for (let i = 0; i < 18; i++) { const x = r() * s; const y = r() * s; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 6, y + 18 + r() * 20); g.stroke(); }
  });

export const makeTileSide = () =>
  tex(128, (g, s) => {
    speckle(g, s, '#d9cfbd', ['#c4b9a5', '#ece4d4', '#b2a690'], 600, 2, 61);
    g.strokeStyle = 'rgba(90,80,65,.5)'; g.lineWidth = 3;
    for (let x = 0; x < s; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, s); g.stroke(); }
  });

export const TILE_COLORS: Record<TileKind, string> = {
  depart: '#ffffff', normal: '#3e8ef7', minijeu: '#ffc61a', piege: '#e8453c', defi: '#9b5cf6',
  hasard: '#22c55e', attribution: '#ff6fae', autoroute: '#ff8a1f', arrivee: '#ffd700',
};

/** Dessus de case : couleur franche, liseré clair, pictogramme net. */
export function makeTileTop(kind: TileKind) {
  return tex(256, (g, s) => {
    const c = s / 2;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
    const base = TILE_COLORS[kind];
    const grd = g.createRadialGradient(c * 0.8, c * 0.7, 10, c, c, c);
    grd.addColorStop(0, shade(base, 40)); grd.addColorStop(0.75, base); grd.addColorStop(1, shade(base, -35));
    g.fillStyle = grd;
    g.beginPath(); g.arc(c, c, c - 14, 0, Math.PI * 2); g.fill();
    g.lineWidth = 10; g.strokeStyle = 'rgba(255,255,255,.9)'; g.stroke();
    g.fillStyle = '#ffffff'; g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 8; g.lineJoin = 'round';
    const text = (t: string, size = 130) => {
      g.font = `900 ${size}px "Nunito Variable", "Arial Black", sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.strokeText(t, c, c + 6); g.fillText(t, c, c + 6);
    };
    const poly = (pts: [number, number][]) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(c + x, c + y) : g.moveTo(c + x, c + y))); g.closePath(); g.stroke(); g.fill(); };
    switch (kind) {
      case 'normal':
        g.globalAlpha = 0.55; g.beginPath(); g.arc(c, c, 26, 0, 7); g.fill(); g.globalAlpha = 1; break;
      case 'minijeu': {
        const pts: [number, number][] = [];
        for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const r = i % 2 ? 34 : 78; pts.push([Math.cos(a) * r, Math.sin(a) * r + 4]); }
        g.fillStyle = '#fff'; poly(pts); break;
      }
      case 'piege': poly([[-24, -70], [24, -70], [24, 0], [58, 0], [0, 70], [-58, 0], [-24, 0]]); break;
      case 'defi': text('!'); break;
      case 'hasard': text('?'); break;
      case 'attribution': poly([[-44, -56], [44, -56], [26, 40], [-26, 40]]); g.fillRect(c - 7, c + 40, 14, 22); g.fillRect(c - 32, c + 58, 64, 12); break;
      case 'autoroute': poly([[-64, -50], [-14, 0], [-64, 50], [-40, 50], [10, 0], [-40, -50]]); poly([[-6, -50], [44, 0], [-6, 50], [18, 50], [68, 0], [18, -50]]); break;
      case 'depart': g.fillStyle = '#1d2433'; g.strokeStyle = 'rgba(255,255,255,.9)'; text('GO', 110); break;
      case 'arrivee': g.fillRect(c - 44, c - 62, 8, 128); poly([[-36, -62], [62, -40], [-36, -14]]); break;
    }
  });
}

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}
