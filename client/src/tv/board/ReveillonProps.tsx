import { useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GEO, type V3 } from '../../common/avatar3d/parts.tsx';
import { reduceMotion, toXZ, useOccluderFade } from './Island.tsx';

/**
 * Bric-à-brac du réveillon posé sur l'île : caravane, barbecue, flamants en
 * plastique, nains de jardin… Chaque objet est fusionné en un seul maillage
 * coloré par sommet (un appel de dessin), avec son propre matériau : il peut
 * donc s'effacer devant les pions sans toucher aux autres.
 */
export type Spot = { x: number; y: number; z: number; s: number; rot: number };
type Shape = 'sphere' | 'hemi' | 'cyl' | 'cone' | 'box' | 'torus';
type Bit = [shape: Shape, color: string, p: V3, s: V3 | number, r?: V3];

/** Formes allégées : ces petits objets sont nombreux et vus de loin. */
const LOW: Record<Shape, THREE.BufferGeometry> = {
  sphere: new THREE.SphereGeometry(1, 12, 8),
  hemi: new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
  cone: new THREE.ConeGeometry(1, 1, 12),
  box: new THREE.BoxGeometry(1, 1, 1),
  torus: new THREE.TorusGeometry(1, 0.12, 5, 18),
};

function merge(bits: Bit[]): THREE.BufferGeometry {
  const o = new THREE.Object3D(), c = new THREE.Color();
  return mergeGeometries(bits.map(([shape, color, p, s, r]) => {
    const g = LOW[shape].clone();
    o.position.set(...p); o.rotation.set(...(r ?? [0, 0, 0])); if (typeof s === 'number') o.scale.setScalar(s); else o.scale.set(...s);
    o.updateMatrix();
    g.applyMatrix4(o.matrix);
    c.set(color);
    const n = g.attributes.position!.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }))!;
}

const cache = new Map<string, THREE.BufferGeometry>();
export function Toy({ name, bits, shadow = true }: { name: string; bits: () => Bit[]; shadow?: boolean }) {
  const geo = useMemo(() => { let g = cache.get(name); if (!g) cache.set(name, (g = merge(bits()))); return g; }, [name, bits]);
  return <mesh geometry={geo} castShadow={shadow} receiveShadow dispose={null}><meshStandardMaterial vertexColors roughness={0.55} /></mesh>;
}

const signs = new Map<string, THREE.CanvasTexture>();
function signTexture(text: string, bg: string, fg: string, w = 512) {
  const key = `${text}${bg}`;
  let t = signs.get(key);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = w; c.height = 96;
    const g = c.getContext('2d')!;
    g.fillStyle = bg; g.fillRect(0, 0, w, 96);
    g.lineWidth = 8; g.strokeStyle = fg; g.strokeRect(4, 4, w - 8, 88);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = 60;
    do { g.font = `900 ${size}px "Nunito Variable", Nunito, sans-serif`; size -= 2; } while (g.measureText(text).width > w - 36 && size > 20);
    g.fillText(text, w / 2, 51);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    signs.set(key, t);
  }
  return t;
}
function Sign({ text, bg, fg, p, w, h, r, px }: { text: string; bg: string; fg: string; p: V3; w: number; h: number; r?: V3; px?: number }) {
  return <mesh position={p} rotation={r}><planeGeometry args={[w, h]} /><meshStandardMaterial map={signTexture(text, bg, fg, px)} /></mesh>;
}

/** Pose un objet face à la mer (donc à la caméra), effacé s'il cache le joueur. */
function Put({ at, scale = 1, turn = 0, mid = 0.8, radius = 1, children }: { at: Spot; scale?: number; turn?: number; mid?: number; radius?: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useOccluderFade(ref, at.x, at.y, at.z, mid * scale, radius * scale);
  return <group ref={ref} position={[at.x, at.y, at.z]} rotation={[0, Math.atan2(at.x, at.z) + turn, 0]} scale={scale}>{children}</group>;
}

// ─── Chapeaux ─────────────────────────────────────────────────────────────

/** Bonnet de Noël, posé à l'origine, rayon 1. */
const santaBits = (): Bit[] => [
  ['torus', '#ffffff', [0, 0, 0], [0.95, 0.95, 2], [Math.PI / 2, 0, 0]],
  ['cone', '#e02b3c', [0, 0.75, 0], [0.92, 1.5, 0.92]],
  ['cone', '#e02b3c', [0.35, 1.35, 0], [0.42, 0.9, 0.42], [0, 0, -1.15]],
  ['sphere', '#ffffff', [0.85, 1.4, 0], 0.27],
];
export const SantaHat = ({ p, s, r }: { p: V3; s: number; r?: V3 }) => <group position={p} scale={s} rotation={r}><Toy name="bonnet" bits={santaBits} /></group>;

const partyBits = (): Bit[] => [
  ['cone', '#e8336d', [0, 1, 0], [0.8, 2, 0.8]],
  ['torus', '#ffd23f', [0, 0.35, 0], [0.7, 0.7, 1.4], [Math.PI / 2, 0, 0]],
  ['torus', '#46d6ff', [0, 0.95, 0], [0.45, 0.45, 1.4], [Math.PI / 2, 0, 0]],
  ['sphere', '#ffffff', [0, 2.05, 0], 0.24],
];
export const PartyHat = ({ p, s, r }: { p: V3; s: number; r?: V3 }) => <group position={p} scale={s} rotation={r}><Toy name="pointu" bits={partyBits} /></group>;

// ─── Plage ────────────────────────────────────────────────────────────────

const BULBS = ['#ff4f6d', '#ffd23f', '#4be07a', '#46b7ff', '#ff8fd0'];

const caravanBits = (): Bit[] => [
  ['box', '#fdf6e6', [0, 1.05, 0], [3, 1.3, 1.5]],
  ['cyl', '#fdf6e6', [0, 1.62, 0], [0.75, 3, 0.35], [0, 0, Math.PI / 2]],
  ['box', '#ff8a3c', [0, 0.75, 0], [3.03, 0.22, 1.53]],
  ['box', '#c65a1e', [0, 0.55, 0], [3.03, 0.1, 1.53]],
  ['box', '#7fd0ef', [-0.8, 1.35, 0.76], [0.85, 0.5, 0.04]],
  ['box', '#ffffff', [-0.8, 1.35, 0.79], [0.05, 0.5, 0.03]],
  ['box', '#8b5a2b', [0.75, 1.05, 0.76], [0.6, 1.2, 0.05]],
  ['sphere', '#ffd23f', [0.95, 1.05, 0.81], 0.05],
  ['cyl', '#222222', [-0.1, 0.28, 0.7], [0.3, 0.18, 0.3], [Math.PI / 2, 0, 0]],
  ['cyl', '#dddddd', [-0.1, 0.28, 0.8], [0.14, 0.03, 0.14], [Math.PI / 2, 0, 0]],
  ['box', '#666666', [1.85, 0.35, 0], [0.8, 0.08, 0.1]],
  // auvent rayé
  ...[0, 1, 2, 3, 4, 5].map((i): Bit => ['box', i % 2 ? '#ffffff' : '#e8336d', [-1.25 + i * 0.5, 1.78, 1.25], [0.5, 0.05, 1.1], [0.22, 0, 0]]),
  ['cyl', '#bbbbbb', [-1.45, 0.82, 1.72], [0.03, 1.65, 0.03]],
  ['cyl', '#bbbbbb', [1.45, 0.82, 1.72], [0.03, 1.65, 0.03]],
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((i): Bit => ['sphere', BULBS[i % 5]!, [-1.4 + i * 0.4, 1.55 - (i % 2) * 0.06, 1.79], 0.07]),
  // table de camping, cubi et verres
  ['box', '#f4f4f4', [-0.6, 0.6, 1.55], [0.9, 0.05, 0.6]],
  ['cyl', '#999999', [-0.6, 0.3, 1.55], [0.04, 0.6, 0.04]],
  ['box', '#8e1f3d', [-0.8, 0.82, 1.5], [0.35, 0.4, 0.3]],
  ['box', '#ffffff', [-0.8, 0.85, 1.66], [0.24, 0.16, 0.02]],
  ['cyl', '#8e1f3d', [-0.42, 0.7, 1.6], [0.06, 0.15, 0.06]],
];
const Caravan = ({ at }: { at: Spot }) => (
  <Put at={at} scale={0.95} mid={1} radius={1.9}>
    <Toy name="caravane" bits={caravanBits} />
    <Sign text="CAMPING DU FOIE" bg="#fff3c4" fg="#b0305a" p={[0, 2.25, 0.5]} w={2.5} h={0.5} />
  </Put>
);

const bbqBits = (): Bit[] => [
  ['sphere', '#2b2b2e', [0, 0.85, 0], [0.62, 0.42, 0.62]],
  ['cyl', '#ff6a1a', [0, 1.0, 0], [0.58, 0.05, 0.58]],
  ['cyl', '#77777c', [0, 1.06, 0], [0.66, 0.03, 0.66]],
  ...[0, 1, 2].map((i): Bit => ['cyl', '#55555a', [Math.sin(i * 2.1) * 0.35, 0.35, Math.cos(i * 2.1) * 0.35], [0.04, 0.75, 0.04]]),
  ...[-0.32, -0.11, 0.11, 0.32].map((x, i): Bit => ['sphere', i % 2 ? '#a8361f' : '#c4472a', [x, 1.14, 0], [0.075, 0.075, 0.34]]),
  // glacière et canettes
  ['box', '#2a7de1', [1.05, 0.28, 0.1], [0.75, 0.55, 0.5]],
  ['box', '#ffffff', [1.05, 0.6, 0.1], [0.8, 0.12, 0.55]],
  ...[0, 1, 2].map((i): Bit => ['cyl', ['#e8b423', '#d63031', '#e8b423'][i]!, [0.85 + i * 0.2, 0.77, 0.12], [0.075, 0.24, 0.075]]),
];
function Barbecue({ at }: { at: Spot }) {
  const smoke = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = reduceMotion ? 0.4 : clock.getElapsedTime();
    smoke.current?.children.forEach((c, i) => { const k = (t * 0.35 + i / 4) % 1; c.position.set(Math.sin(i * 3 + t) * 0.12 + k * 0.3, 1.3 + k * 1.4, 0); c.scale.setScalar(0.08 + Math.sin(k * Math.PI) * 0.16); });
  });
  return (
    <Put at={at}>
      <Toy name="barbecue" bits={bbqBits} />
      <group ref={smoke}>{[0, 1, 2, 3].map((i) => <mesh key={i} geometry={GEO.sphere}><meshStandardMaterial color="#e9e9e9" /></mesh>)}</group>
    </Put>
  );
}

const flamingoBits = (): Bit[] => [
  ['cyl', '#444444', [-0.1, 0.45, 0], [0.025, 0.9, 0.025]],
  ['cyl', '#444444', [0.1, 0.45, 0], [0.025, 0.9, 0.025]],
  ['sphere', '#ff5fa2', [0, 1.1, 0], [0.42, 0.28, 0.24]],
  ['cone', '#ff86bb', [-0.45, 1.18, 0], [0.16, 0.35, 0.12], [0, 0, 1.2]],
  ['cyl', '#ff5fa2', [0.38, 1.45, 0], [0.06, 0.65, 0.06], [0, 0, -0.2]],
  ['sphere', '#ff5fa2', [0.48, 1.82, 0], [0.16, 0.14, 0.13]],
  ['cone', '#222222', [0.7, 1.74, 0], [0.06, 0.24, 0.06], [0, 0, -2]],
  ['sphere', '#ffffff', [0.53, 1.86, 0.11], 0.04],
  ['sphere', '#ffffff', [0.53, 1.86, -0.11], 0.04],
  ...santaBits().map(([k, c, p, s, r]): Bit => [k, c, [0.46 + p[0] * 0.15, 1.94 + p[1] * 0.15, p[2] * 0.15], typeof s === 'number' ? s * 0.15 : [s[0] * 0.15, s[1] * 0.15, s[2] * 0.15], r]),
];
const Flamingo = ({ at, i }: { at: Spot; i: number }) => <Put at={at} turn={i * 0.7 - 0.6} scale={at.s} mid={1.1} radius={0.7}><Toy name="flamant" bits={flamingoBits} /></Put>;

const snowmanBits = (): Bit[] => [
  ['sphere', '#ffffff', [0, 0.6, 0], 0.65],
  ['sphere', '#ffffff', [0, 1.45, 0], 0.48],
  ['sphere', '#ffffff', [0, 2.1, 0], 0.36],
  ['cone', '#ff8c1a', [0, 2.08, 0.48], [0.07, 0.35, 0.07], [Math.PI / 2, 0, 0]],
  // lunettes de soleil
  ['box', '#161616', [-0.15, 2.2, 0.32], [0.22, 0.13, 0.06]],
  ['box', '#161616', [0.15, 2.2, 0.32], [0.22, 0.13, 0.06]],
  ['box', '#161616', [0, 2.23, 0.33], [0.5, 0.04, 0.05]],
  // bouée canard
  ['torus', '#ffd92e', [0, 0.98, 0], [0.6, 0.6, 1.6], [Math.PI / 2, 0, 0]],
  ['sphere', '#ffd92e', [0, 1.22, 0.68], 0.19],
  ['sphere', '#ff7b22', [0, 1.18, 0.86], [0.11, 0.05, 0.09]],
  ['sphere', '#111111', [-0.07, 1.28, 0.84], 0.025],
  ['sphere', '#111111', [0.07, 1.28, 0.84], 0.025],
  // bras et chope
  ['cyl', '#6b4423', [-0.62, 1.7, 0.1], [0.035, 0.6, 0.035], [0, 0, 0.9]],
  ['cyl', '#6b4423', [0.62, 1.7, 0.15], [0.035, 0.6, 0.035], [0, 0, -0.9]],
  ['cyl', '#f2b01e', [0.92, 2.02, 0.18], [0.15, 0.34, 0.15]],
  ['sphere', '#fffbe8', [0.92, 2.22, 0.18], [0.18, 0.1, 0.18]],
  // tongs
  ['box', '#2a9df4', [-0.28, 0.04, 0.62], [0.24, 0.06, 0.45]],
  ['box', '#2a9df4', [0.28, 0.04, 0.62], [0.24, 0.06, 0.45]],
  ...santaBits().map(([k, c, p, s, r]): Bit => [k, c, [p[0] * 0.33, 2.36 + p[1] * 0.33, p[2] * 0.33], typeof s === 'number' ? s * 0.33 : [s[0] * 0.33, s[1] * 0.33, s[2] * 0.33], r]),
];
function Snowman({ at }: { at: Spot }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (g.current && !reduceMotion) g.current.rotation.z = Math.sin(clock.getElapsedTime() * 1.6) * 0.07; });
  return <Put at={at} scale={0.9} mid={1.2} radius={1}><group ref={g}><Toy name="bonhomme" bits={snowmanBits} /></group></Put>;
}

/** Seau à champagne géant dont le bouchon saute de temps en temps. */
const bucketBits = (): Bit[] => [
  ['cyl', '#c9d3da', [0, 0.4, 0], [0.62, 0.8, 0.62]],
  ['torus', '#eef3f6', [0, 0.82, 0], [0.62, 0.62, 0.9], [Math.PI / 2, 0, 0]],
  ...[0, 1, 2, 3, 4, 5].map((i): Bit => ['box', '#d8f3ff', [Math.sin(i * 1.05) * 0.4, 0.86, Math.cos(i * 1.05) * 0.4], 0.22, [i, i * 2, 0]]),
  ['cyl', '#1f7a43', [0.05, 1.15, 0], [0.28, 0.9, 0.28], [0, 0, -0.12]],
  ['sphere', '#1f7a43', [0.105, 1.6, 0], [0.28, 0.25, 0.28]],
  ['cyl', '#ffd23f', [0.145, 1.95, 0], [0.11, 0.55, 0.11], [0, 0, -0.12]],
  ['cyl', '#fff6dc', [0.05, 1.2, 0], [0.285, 0.36, 0.285], [0, 0, -0.12]],
];
function Champagne({ at }: { at: Spot }) {
  const cork = useRef<THREE.Mesh>(null), foam = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = reduceMotion ? 0 : (clock.getElapsedTime() + at.rot) % 7;
    const f = Math.max(0, t - 4.5);
    if (cork.current) { cork.current.position.set(0.18 + f * 0.7, 2.27 + f * 5.2 - f * f * 2.6, f * 0.8); cork.current.rotation.z = f * 9; }
    foam.current?.children.forEach((c, i) => { const k = f > 0 && f < 2.2 ? (f * 1.3 + i / 7) % 1 : 0; const a = i * 2.4; c.position.set(0.18 + Math.sin(a) * k * 0.6, 2.25 + k * 1.3 - k * k * 1.2, Math.cos(a) * k * 0.6); c.scale.setScalar(0.001 + Math.sin(k * Math.PI) * 0.13); });
  });
  return (
    <Put at={at} mid={1.2} radius={0.9} scale={1.1}>
      <Toy name="seau" bits={bucketBits} />
      <mesh ref={cork} geometry={GEO.cyl} scale={[0.1, 0.2, 0.1]}><meshStandardMaterial color="#d9a566" /></mesh>
      <group ref={foam}>{[0, 1, 2, 3, 4, 5, 6].map((i) => <mesh key={i} geometry={GEO.sphere}><meshStandardMaterial color="#fffdf0" /></mesh>)}</group>
    </Put>
  );
}

const BOTTLE_COLORS = ['#1f7a43', '#7a4a1e', '#8e1f3d', '#cfe9df'];
/** Bouteilles vides éparpillées sur le sable, en un seul maillage. */
function Empties({ list }: { list: Spot[] }) {
  const bits = useMemo(() => () => list.flatMap((b, i): Bit[] => {
    const c = BOTTLE_COLORS[i % 4]!, dx = Math.sin(b.rot), dz = Math.cos(b.rot), y = b.y + 0.12, r: V3 = [Math.PI / 2, 0, -b.rot];
    return [['cyl', c, [b.x, y, b.z], [0.11, 0.42, 0.11], r], ['cyl', c, [b.x + dx * 0.32, y, b.z + dz * 0.32], [0.045, 0.26, 0.045], r]];
  }), [list]);
  return <Toy name="cadavres" bits={bits} shadow={false} />;
}

// ─── Hauteurs ─────────────────────────────────────────────────────────────

/** Nain de jardin, chope à la main. */
const gnomeBits = (): Bit[] => [
  ['sphere', '#2e7de1', [0, 0.42, 0], [0.34, 0.42, 0.3]],
  ['box', '#6b3f1d', [0, 0.38, 0], [0.7, 0.1, 0.62]],
  ['box', '#ffd23f', [0, 0.38, 0.31], [0.14, 0.12, 0.04]],
  ['sphere', '#f3c19c', [0, 0.95, 0], 0.26],
  ['sphere', '#ffffff', [0, 0.76, 0.14], [0.25, 0.3, 0.17]],
  ['sphere', '#ff6b6b', [0, 0.95, 0.27], 0.09],
  ['sphere', '#111111', [-0.1, 1.04, 0.23], 0.03],
  ['sphere', '#111111', [0.1, 1.04, 0.23], 0.03],
  ['cone', '#e02b3c', [0, 1.4, 0], [0.3, 0.8, 0.3]],
  ['sphere', '#4a2c17', [-0.15, 0.06, 0.12], [0.15, 0.09, 0.22]],
  ['sphere', '#4a2c17', [0.15, 0.06, 0.12], [0.15, 0.09, 0.22]],
  ['cyl', '#2e7de1', [0.38, 0.68, 0.12], [0.08, 0.35, 0.08], [0.4, 0, -0.9]],
  ['cyl', '#f2b01e', [0.58, 0.86, 0.2], [0.12, 0.26, 0.12]],
  ['sphere', '#fffbe8', [0.58, 1.02, 0.2], [0.15, 0.08, 0.15]],
];
const Gnome = ({ at }: { at: Spot }) => <Put at={at} scale={at.s * 0.92} radius={0.6}><Toy name="nain" bits={gnomeBits} /></Put>;

/** Fût de bière et gobelets. */
const kegBits = (): Bit[] => [
  ['cyl', '#b9c2c9', [0, 0.55, 0], [0.45, 1.1, 0.45]],
  ...[0.12, 0.55, 0.98].map((y): Bit => ['torus', '#8e9aa3', [0, y, 0], [0.46, 0.46, 0.8], [Math.PI / 2, 0, 0]]),
  ['cyl', '#444444', [0, 1.25, 0], [0.05, 0.35, 0.05]],
  ['box', '#e02b3c', [0, 1.45, 0.08], [0.1, 0.12, 0.3]],
  ...[0, 1, 2].map((i): Bit => ['cyl', '#e8336d', [0.72, 0.1 + i * 0.12, 0.2], [0.13 + i * 0.012, 0.16, 0.13 + i * 0.012]]),
];
const Keg = ({ at }: { at: Spot }) => (
  <Put at={at} radius={0.7}><Toy name="fut" bits={kegBits} /><Sign text="EAU BÉNITE" bg="#fff3c4" fg="#7a4a1e" p={[0, 0.56, 0.47]} w={0.78} h={0.26} px={256} /></Put>
);

/** Le Père Noël sur le trône, en pleine lecture : la dinde n'est pas passée. */
const throneBits = (): Bit[] => [
  // trône
  ['cyl', '#ffffff', [0, 0.3, 0], [0.34, 0.6, 0.38]],
  ['torus', '#e8edf2', [0, 0.64, 0.05], [0.4, 0.46, 0.9], [Math.PI / 2, 0, 0]],
  ['box', '#ffffff', [0, 0.95, -0.5], [0.85, 0.75, 0.3]],
  ['box', '#e8edf2', [0, 1.35, -0.5], [0.92, 0.08, 0.36]],
  ['sphere', '#ffd23f', [0.28, 1.42, -0.45], 0.07],
  // manteau
  ['sphere', '#d9263a', [0, 1.12, 0], [0.56, 0.6, 0.48]],
  ['torus', '#ffffff', [0, 0.8, 0.03], [0.5, 0.45, 1.3], [Math.PI / 2, 0, 0]],
  ['box', '#222222', [0, 1.05, 0.44], [0.6, 0.11, 0.1]],
  ['box', '#ffd23f', [0, 1.05, 0.5], [0.17, 0.15, 0.05]],
  // jambes nues, pantalon aux chevilles, bottes
  ...[-0.25, 0.25].flatMap((x): Bit[] => [
    ['cyl', '#f3c19c', [x, 0.72, 0.42], [0.15, 0.55, 0.15], [Math.PI / 2, 0, 0]],
    ['cyl', '#f3c19c', [x, 0.46, 0.68], [0.12, 0.5, 0.12]],
    ['sphere', '#222222', [x, 0.1, 0.8], [0.16, 0.12, 0.28]],
  ]),
  ['sphere', '#d9263a', [-0.25, 0.27, 0.7], [0.22, 0.12, 0.2]],
  ['sphere', '#d9263a', [0.25, 0.27, 0.7], [0.22, 0.12, 0.2]],
  ['box', '#d9263a', [0, 0.26, 0.7], [0.4, 0.1, 0.12]],
  // bras vers le journal
  ['cyl', '#d9263a', [-0.52, 1.25, 0.32], [0.13, 0.62, 0.13], [1.3, 0, 0.12]],
  ['cyl', '#d9263a', [0.52, 1.25, 0.32], [0.13, 0.62, 0.13], [1.3, 0, -0.12]],
  ['sphere', '#ffffff', [-0.55, 1.33, 0.64], 0.13],
  ['sphere', '#ffffff', [0.55, 1.33, 0.64], 0.13],
  // tête rougeaude qui pousse
  ['sphere', '#f08a72', [0, 1.95, 0.05], 0.36],
  ['sphere', '#ffffff', [0, 1.75, 0.2], [0.36, 0.3, 0.24]],
  ['sphere', '#e8453c', [0, 1.95, 0.42], 0.1],
  ['sphere', '#ffffff', [-0.13, 2.07, 0.33], 0.09],
  ['sphere', '#ffffff', [0.13, 2.07, 0.33], 0.09],
  ['sphere', '#111111', [-0.11, 2.05, 0.41], 0.04],
  ['sphere', '#111111', [0.11, 2.05, 0.41], 0.04],
  ['box', '#ffffff', [-0.15, 2.19, 0.35], [0.2, 0.06, 0.06], [0, 0, -0.45]],
  ['box', '#ffffff', [0.15, 2.19, 0.35], [0.2, 0.06, 0.06], [0, 0, 0.45]],
  ...santaBits().map(([k, c, p, s, r]): Bit => [k, c, [p[0] * 0.34, 2.24 + p[1] * 0.34, p[2] * 0.34], typeof s === 'number' ? s * 0.34 : [s[0] * 0.34, s[1] * 0.34, s[2] * 0.34], r]),
  // rouleau déroulé et canettes
  ['cyl', '#ffffff', [0.95, 0.18, 0.35], [0.18, 0.3, 0.18], [0, 0, Math.PI / 2]],
  ['box', '#ffffff', [0.95, 0.02, 0.85], [0.28, 0.02, 0.9]],
  ['cyl', '#e8b423', [-0.75, 0.15, 0.4], [0.09, 0.3, 0.09]],
  ['cyl', '#e8b423', [-0.98, 0.09, 0.55], [0.09, 0.3, 0.09], [Math.PI / 2, 0, 0.7]],
  // pancarte
  ['cyl', '#8a5a33', [-1.15, 0.9, -0.2], [0.05, 1.8, 0.05]],
];
function Throne({ at }: { at: Spot }) {
  const g = useRef<THREE.Group>(null), puffs = useRef<THREE.Group>(null);
  // Toutes les quelques secondes, il pousse : ça tremble et un nuage vert s'échappe.
  useFrame(({ clock }) => {
    const t = reduceMotion ? 0 : clock.getElapsedTime() % 6, push = t > 4 && t < 5.2;
    if (g.current) { g.current.rotation.z = push ? Math.sin(t * 45) * 0.03 : 0; g.current.position.y = push ? Math.abs(Math.sin(t * 22)) * 0.05 : 0; }
    puffs.current?.children.forEach((c, i) => { const k = Math.max(0, Math.min(1, (t - 4.2 - i * 0.18) / 1.3)); c.position.set((i - 1.5) * 0.35 * k, 0.6 + k * 1.5, -0.8 - k * 0.3); c.scale.setScalar(0.001 + Math.sin(k * Math.PI) * 0.28); });
  });
  return (
    <Put at={at} scale={1.1} mid={1.2} radius={1.1}>
      <group ref={g}>
        <Toy name="trone" bits={throneBits} />
        <Sign text="LE FIGARROSÉ" bg="#f6f1e2" fg="#2b2b2b" p={[0, 1.33, 0.76]} r={[-0.25, 0, 0]} w={1.05} h={0.5} px={256} />
      </group>
      <Sign text="J’ARRIVE… 5 MIN" bg="#fff3c4" fg="#b0305a" p={[-1.15, 1.95, -0.14]} w={1.7} h={0.42} px={384} />
      <group ref={puffs}>{[0, 1, 2, 3].map((i) => <mesh key={i} geometry={GEO.sphere} scale={0.001}><meshStandardMaterial color="#9ccc3c" transparent opacity={0.8} /></mesh>)}</group>
    </Put>
  );
}

// ─── Ciel et mer ──────────────────────────────────────────────────────────

const planeBits = (): Bit[] => [
  ['sphere', '#e02b3c', [0, 0, 0], [0.45, 0.45, 1.5]],
  ['box', '#ffd23f', [0, 0.45, 0.2], [4, 0.1, 0.75]],
  ['box', '#ffd23f', [0, -0.3, 0.2], [3.4, 0.1, 0.7]],
  ['box', '#ffd23f', [0, 0.1, -1.35], [1.5, 0.08, 0.45]],
  ['box', '#e02b3c', [0, 0.45, -1.4], [0.08, 0.7, 0.45]],
  ['sphere', '#f3c19c', [0, 0.62, -0.35], 0.25],
  ['cone', '#e8336d', [0, 1.0, -0.35], [0.18, 0.5, 0.18]],
];
/** Petit avion publicitaire qui fait le tour de l'île avec sa banderole. */
function BannerPlane() {
  const ref = useRef<THREE.Group>(null), prop = useRef<THREE.Mesh>(null), flag = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = reduceMotion ? 3 : clock.getElapsedTime();
    const a = t * 0.11 + 2.4, R = 27;
    ref.current?.position.set(Math.sin(a) * R, 15 + Math.sin(t * 0.8) * 0.5, Math.cos(a) * R);
    if (ref.current) ref.current.rotation.y = a + Math.PI / 2;
    if (prop.current) prop.current.rotation.z = t * 25;
    if (flag.current) flag.current.rotation.y = Math.sin(t * 2.2) * 0.05;
  });
  const text = 'BONNE ANNÉE LES SOIFFARDS !';
  const map = useMemo(() => signTexture(text, '#ffffff', '#d6246e', 1024), []);
  return (
    <group ref={ref}>
      <Toy name="avion" bits={planeBits} shadow={false} />
      <mesh ref={prop} geometry={GEO.box} position={[0, 0, 1.55]} scale={[1.7, 0.12, 0.05]}><meshStandardMaterial color="#5b3a1e" /></mesh>
      <mesh geometry={GEO.box} position={[0, 0, -2.4]} scale={[0.03, 0.03, 2]}><meshStandardMaterial color="#ffffff" /></mesh>
      <group ref={flag} position={[0, 0, -3.4]}>
        {[1, -1].map((d) => <mesh key={d} position={[d * 0.02, 0, -5]} rotation={[0, d * Math.PI / 2, 0]}><planeGeometry args={[10, 1.7]} /><meshStandardMaterial map={map} emissive="#ffffff" emissiveMap={map} emissiveIntensity={0.25} /></mesh>)}
      </group>
    </group>
  );
}

const raftBits = (): Bit[] => [
  // Bouteille gonflable géante et canard passager clandestin.
  ['cyl', '#2fa35c', [0, 0.15, -0.3], [0.75, 2.6, 0.75], [Math.PI / 2, 0, 0]],
  ['sphere', '#2fa35c', [0, 0.15, 1], [0.75, 0.75, 0.6]],
  ['sphere', '#2fa35c', [0, 0.15, -1.6], [0.75, 0.75, 0.35]],
  ['cyl', '#ffd23f', [0, 0.15, 2], [0.3, 1.3, 0.3], [Math.PI / 2, 0, 0]],
  ['cyl', '#fff6dc', [0, 0.15, -0.4], [0.77, 1.1, 0.77], [Math.PI / 2, 0, 0]],
  ['sphere', '#ffd92e', [0, 1.1, -0.4], [0.4, 0.32, 0.5]],
  ['sphere', '#ffd92e', [0, 1.5, 0], 0.28],
  ['sphere', '#ff7b22', [0, 1.45, 0.3], [0.15, 0.06, 0.13]],
  ['box', '#161616', [0, 1.57, 0.22], [0.46, 0.11, 0.1]],
  ['cone', '#e8336d', [0, 1.95, 0], [0.16, 0.45, 0.16]],
];
function Raft({ th, r }: { th: number; r: number }) {
  const ref = useRef<THREE.Group>(null);
  const [x, z] = toXZ(th, r);
  useFrame(({ clock }) => { const t = reduceMotion ? 0 : clock.getElapsedTime(); ref.current?.position.set(x, -0.75 + Math.sin(t * 1.4 + th) * 0.12, z); if (ref.current) { ref.current.rotation.z = Math.sin(t * 1.1 + th) * 0.1; ref.current.rotation.y = th + Math.sin(t * 0.2) * 0.5; } });
  return <group ref={ref}><Toy name="gonflable" bits={raftBits} /></group>;
}

const N = 48;
/** Feux d'artifice, pour le survol d'ouverture et la victoire. */
export function Fireworks({ center, spread, size }: { center: V3; spread: number; size: number }) {
  const ref = useRef<THREE.Group>(null);
  const shells = useMemo(() => Array.from({ length: 6 }, (_, i) => {
    const dirs = Array.from({ length: N }, (_, k) => { const y = 1 - (2 * (k + 0.5)) / N, r = Math.sqrt(1 - y * y), a = k * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r] as const; });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    return { g, dirs, color: ['#ff2f6d', '#ffcf1f', '#ffffff', '#a64dff', '#ff7a1a', '#19c96b'][i]! };
  }), []);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime();
    ref.current.visible = !reduceMotion;
    shells.forEach((s, i) => {
      const life = t / 2.4 + i / 6, k = life % 1, turn = Math.floor(life);
      const a = i * 1.05 + turn * 2.1, e = 1 - (1 - k) ** 3;
      const cx = center[0] + Math.sin(a) * spread, cy = center[1] + ((i * 7 + turn * 3) % 5) * size * 0.35, cz = center[2] + Math.cos(a) * spread;
      const pos = s.g.attributes.position as THREE.BufferAttribute;
      s.dirs.forEach(([x, y, z], n) => pos.setXYZ(n, cx + x * e * size, cy + y * e * size - k * k * size * 0.5, cz + z * e * size));
      pos.needsUpdate = true;
      const m = (ref.current!.children[i] as THREE.Points).material as THREE.PointsMaterial;
      m.opacity = 1 - k * k;
    });
  });
  return <group ref={ref}>{shells.map((s, i) => <points key={i} geometry={s.g} frustumCulled={false}><pointsMaterial color={s.color} size={size * 0.085} transparent depthWrite={false} toneMapped={false} fog={false} /></points>)}</group>;
}

// ─── Assemblage ───────────────────────────────────────────────────────────

export interface ReveillonLayout {
  caravan?: Spot; champagne: Spot[]; snowmen: Spot[]; bbq: Spot[]; flamingos: Spot[]; empties: Spot[]; gnomes: Spot[]; kegs: Spot[]; throne?: Spot;
}

export function ReveillonProps({ L }: { L: ReveillonLayout }) {
  return (
    <group>
      {L.caravan && <Caravan at={L.caravan} />}
      {L.champagne.map((p, i) => <Champagne key={`c${i}`} at={p} />)}
      {L.snowmen.map((p, i) => <Snowman key={`s${i}`} at={p} />)}
      {L.bbq.map((p, i) => <Barbecue key={`b${i}`} at={p} />)}
      {L.flamingos.map((p, i) => <Flamingo key={`f${i}`} at={p} i={i} />)}
      {L.gnomes.map((p, i) => <Gnome key={`g${i}`} at={p} />)}
      {L.kegs.map((p, i) => <Keg key={`k${i}`} at={p} />)}
      {L.throne && <Throne at={L.throne} />}
      <Empties list={L.empties} />
      <Raft th={20} r={33} /><Raft th={140} r={34} /><Raft th={235} r={33} />
      <BannerPlane />
    </group>
  );
}
