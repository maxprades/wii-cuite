import * as THREE from 'three';

/**
 * Textures procédurales légères (générées au chargement, aucune ressource externe).
 * Elles donnent le grain « console 2006 » : sable moucheté, herbe, pierre, bois.
 */
export function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, repeat = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

export function speckle(base: string, dots: string[], count: number, rMax: number, seed: number) {
  return (g: CanvasRenderingContext2D, s: number) => {
    const r = seeded(seed);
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
  };
}

export const makeSand = () => canvasTexture(256, speckle('#f6d98f', ['#e8c26b', '#fff1c4', '#d9ad55', '#f9e3a6'], 2600, 1.8, 7), 6);
export const makeGrass = () => canvasTexture(256, speckle('#4fbf4a', ['#3a9e3a', '#6fd65c', '#2f8a33', '#8ee070'], 2400, 2.2, 11), 5);
export const makeStone = () =>
  canvasTexture(256, (g, s) => {
    speckle('#b9b2a5', ['#9c958a', '#d3cdc1', '#8a847a'], 1400, 2.4, 3)(g, s);
    g.strokeStyle = 'rgba(80,70,60,.45)';
    g.lineWidth = 3;
    for (let y = 0; y < s; y += 64) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke();
      for (let x = (y / 64) % 2 ? 32 : 0; x < s; x += 64) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 64); g.stroke(); }
    }
  }, 1);
export const makeBark = () =>
  canvasTexture(128, (g, s) => {
    g.fillStyle = '#9a6a3c'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#6e4622'; g.lineWidth = 4;
    for (let y = 8; y < s; y += 16) { g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(s / 2, y + 6, s, y); g.stroke(); }
  }, 1);

/** Faces du dé : pastilles rondes sur fond ivoire, bord arrondi dessiné. */
export function makeDieFaces(): THREE.MeshStandardMaterial[] {
  const pips: Record<number, [number, number][]> = {
    1: [[0.5, 0.5]],
    2: [[0.27, 0.27], [0.73, 0.73]],
    3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
    4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
    5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
    6: [[0.27, 0.25], [0.73, 0.25], [0.27, 0.5], [0.73, 0.5], [0.27, 0.75], [0.73, 0.75]],
  };
  // Ordre des faces d'un BoxGeometry : +x, -x, +y, -y, +z, -z.
  const order = [3, 4, 1, 6, 2, 5];
  return order.map((v) => {
    const t = canvasTexture(128, (g, s) => {
      g.fillStyle = '#c9c2b4'; g.fillRect(0, 0, s, s);
      g.fillStyle = '#fffaf0';
      g.beginPath(); g.roundRect(4, 4, s - 8, s - 8, 26); g.fill();
      for (const [x, y] of pips[v]!) {
        g.fillStyle = v === 1 ? '#e8453c' : '#1d2433';
        g.beginPath(); g.arc(x * s, y * s, v === 1 ? 17 : 12, 0, Math.PI * 2); g.fill();
      }
    });
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.35 });
  });
}

/**
 * Orientation qui présente la valeur demandée face à la caméra (légèrement
 * relevée vers le haut), pour qu'on lise le résultat depuis le canapé.
 */
const FACE_NORMALS: Record<number, [number, number, number]> = {
  1: [0, 1, 0], 6: [0, -1, 0], 2: [0, 0, 1], 5: [0, 0, -1], 3: [1, 0, 0], 4: [-1, 0, 0],
};
const VIEW = new THREE.Vector3(0, 0.45, 1).normalize();
export function dieQuaternion(value: number, twist: number): THREE.Quaternion {
  const n = new THREE.Vector3(...(FACE_NORMALS[value] ?? [0, 1, 0]));
  const face = new THREE.Quaternion().setFromUnitVectors(n, VIEW);
  return new THREE.Quaternion().setFromAxisAngle(VIEW, twist * 0.5).multiply(face);
}
