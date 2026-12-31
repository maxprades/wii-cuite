import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BOARD, TIERS } from '@wii-cuite/shared';
import { DECOR, Palm, edgeRadius, freeSpot, rand, reduceMotion, thetaOf, toXZ, useOccluderFade } from './Island.tsx';
import { lavaTheta } from './Passages.tsx';
import { PartyHat, ReveillonProps, SantaHat } from './ReveillonProps.tsx';

/**
 * Accessoires de l'île : vie de plage, petits détails de jungle, ruines et
 * volcan, et ce qui entoure l'île (îlots, voilier, mouettes, nuages).
 * Les petits objets nombreux sont « instanciés » (un seul appel de dessin par
 * sorte) pour garder la fluidité ; les gros objets s'effacent devant les pions
 * comme les arbres.
 */

type Spot = { x: number; y: number; z: number; s: number; rot: number };

/** Emplacements déjà occupés (décor de base + accessoires déjà placés). */
let taken: { x: number; z: number; y: number; c: number }[] | null = null;
function occupied() {
  if (!taken) {
    taken = [];
    for (const list of Object.values(DECOR)) for (const o of list) taken.push({ x: o.x, z: o.z, y: o.y, c: 1.2 });
  }
  return taken;
}

/** Emplacements du bric-à-brac du réveillon (captures). */
export const feteLayout = () => (layout ??= computeLayout()).fete;

/** Décor et accessoires posés sur l'île (les animaux de passage les contournent). */
export const obstacles = () => { layout ??= computeLayout(); return occupied(); };

/** Place `count` objets sur la terrasse k, loin des cases, du décor et des autres accessoires. */
function place(seed: number, count: number, k: number, rMin: number, rMax: number, clear: number, gap = clear, keep = true): Spot[] {
  const r = rand(seed);
  const out: Spot[] = [];
  const y = TIERS[k]!.y;
  const busy = occupied();
  for (let tries = 0; tries < count * 40 && out.length < count; tries++) {
    const th = r() * 360, rr = rMin + r() * (rMax - rMin);
    const [x, z] = toXZ(th, rr);
    if (rr > edgeRadius(k, th) - 0.7) continue;
    if (!freeSpot(x, z, y, clear)) continue;
    if (busy.some((o) => Math.abs(o.y - y) < 1 && Math.hypot(o.x - x, o.z - z) < o.c + gap * 0.5)) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < gap)) continue;
    out.push({ x, y, z, s: 0.8 + r() * 0.4, rot: r() * Math.PI * 2 });
  }
  if (keep) for (const o of out) busy.push({ x: o.x, z: o.z, y: o.y, c: gap * 0.5 });
  return out;
}

/** Comme `place`, en retentant avec d'autres tirages quand l'île est déjà bien remplie. */
function insist(seed: number, count: number, k: number, rMin: number, rMax: number, clear: number, gap: number): Spot[] {
  const out: Spot[] = [];
  for (let i = 0; i < 40 && out.length < count; i++) out.push(...place(seed + i * 101, count - out.length, k, rMin, rMax, clear, gap));
  return out;
}

/** Positions calculées une seule fois, au premier affichage. */
let layout: ReturnType<typeof computeLayout> | null = null;
function computeLayout() {
  const pontons = BOARD.tiles.filter((t) => t.deck === 'ponton').map((t) => [t.pos[0], t.pos[2]] as const);
  const seaFree = (x: number, z: number) => pontons.every(([px, pz]) => Math.hypot(px - x, pz - z) > 6);
  const r = rand(907);
  const seaRocks: Spot[] = [];
  for (let i = 0; seaRocks.length < 9 && i < 200; i++) {
    const th = r() * 360, rr = 28.5 + r() * 6;
    const [x, z] = toXZ(th, rr);
    if (seaFree(x, z)) seaRocks.push({ x, y: -0.9, z, s: 0.6 + r() * 0.9, rot: r() * 6 });
  }
  return {
    // Plage
    bar: place(201, 1, 0, 22.5, 24.5, 3.4, 5)[0],
    parasols: place(203, 7, 0, 21.8, 25.6, 2.2, 3.2),
    castles: place(207, 3, 0, 21.6, 25.8, 1.8, 2.2),
    boat: place(211, 1, 0, 24.6, 26, 2.4, 3.6)[0],
    crabs: place(213, 4, 0, 21.4, 26, 1.4, 2.4),
    balls: place(217, 3, 0, 21.4, 25.8, 1.4, 1.6),
    stars: place(219, 30, 0, 21, 26.4, 1.0, 0.9, false),
    shells: place(223, 24, 0, 21, 26.4, 1.0, 0.8, false),
    seaRocks,
    // Jungle
    totems: place(301, 3, 1, 15.8, 19.4, 2.0, 2.6),
    mushrooms: place(303, 10, 1, 15.4, 19.8, 1.3, 1.4),
    logs: place(307, 4, 1, 15.6, 19.6, 1.8, 2.4),
    flowers: place(311, 70, 1, 15.2, 20.0, 1.1, 0.5, false),
    tufts: place(313, 90, 1, 15.2, 20.0, 1.1, 0.45, false),
    beachTufts: place(317, 30, 0, 21.0, 22.6, 1.2, 0.6, false),
    // Ruines
    torches: place(401, 6, 2, 10.6, 13.8, 2.1, 3),
    heads: place(403, 2, 2, 11, 13.6, 2.2, 4),
    blocks: place(407, 18, 2, 10.4, 14.2, 1.8, 1.0, false),
    ruinTufts: place(409, 30, 2, 10.4, 14.2, 1.1, 0.5, false),
    // Volcan
    crystals: place(503, 7, 3, 5.4, 9.2, 1.4, 1.4),
    signs: place(507, 2, 3, 5.4, 9.2, 1.2, 2.5),
    // Autour de l'île
    islets: [toXZ(40, 46), toXZ(150, 52), toXZ(255, 44)].map(([x, z], i) => ({ x, z, s: [1, 1.3, 0.8][i]! })),
    clouds: Array.from({ length: 9 }, (_, i) => ({ th: i * 40 + r() * 20, rr: 75 + r() * 30, y: 18 + r() * 10, s: 1.6 + r() * 1.4 })),
    // Réveillon : placé en dernier, le décor d'origine ne bouge pas.
    fete: {
      caravan: insist(601, 1, 0, 21.8, 25.6, 2.2, 2.6)[0],
      champagne: [...insist(603, 2, 0, 21.6, 25.6, 1.5, 2), ...insist(605, 1, 2, 10.6, 14, 1.5, 2)],
      snowmen: insist(677, 2, 0, 21.6, 25.4, 1.6, 2),
      bbq: insist(609, 2, 0, 21.6, 25.2, 1.6, 2),
      throne: insist(625, 1, 3, 5.4, 9.4, 1.3, 1.2)[0],
      kegs: [...insist(621, 2, 1, 15.4, 19.8, 1.35, 1.4), ...insist(623, 1, 2, 10.6, 14, 1.35, 1.4)],
      flamingos: [...insist(611, 4, 0, 21.4, 25.8, 1.4, 1.6), ...insist(613, 2, 1, 15.6, 19.6, 1.3, 1.4)],
      gnomes: [...insist(615, 4, 1, 15.4, 19.8, 1.25, 1.2), ...insist(617, 2, 2, 10.6, 14, 1.25, 1.2), ...insist(619, 1, 3, 5.4, 9.4, 1.25, 1.2)],
      empties: place(627, 16, 0, 21, 26.2, 1.1, 1, false),
    },
  };
}

// ─── Instanciation ────────────────────────────────────────────────────────

type Inst = { x: number; y: number; z: number; s: number | [number, number, number]; rx?: number; ry?: number; rz?: number; color?: string };

function Many({ items, children, shadow = false }: { items: Inst[]; children: ReactNode; shadow?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D(), c = new THREE.Color();
    items.forEach((it, i) => {
      o.position.set(it.x, it.y, it.z);
      o.rotation.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0);
      if (Array.isArray(it.s)) o.scale.set(...it.s); else o.scale.setScalar(it.s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (it.color) m.setColorAt(i, c.set(it.color));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items]);
  return <instancedMesh ref={ref} args={[undefined, undefined, items.length]} castShadow={shadow} receiveShadow>{children}</instancedMesh>;
}

function starGeometry() {
  const s = new THREE.Shape();
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI * 2, rr = i % 2 ? 0.16 : 0.42;
    const x = Math.sin(a) * rr, y = Math.cos(a) * rr;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 });
  g.rotateX(-Math.PI / 2);
  return g;
}

// ─── Plage ────────────────────────────────────────────────────────────────

const STRIPES = ['#e8453c', '#ffb703', '#2a9df4', '#ff6fae', '#38c172'];

const stripeCache = new Map<string, THREE.CanvasTexture>();
/** Bandes verticales alternées (le « u » d'un cône ou d'une sphère fait le tour). */
function stripes(a: string, b: string, n: number) {
  const key = `${a}${b}${n}`;
  let t = stripeCache.get(key);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 8;
    const g = c.getContext('2d')!;
    for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect((i * 256) / n, 0, 256 / n + 1, 8); }
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    stripeCache.set(key, t);
  }
  return t;
}

function canvasSign(text: string, bg: string, fg: string) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, 256, 96);
  g.strokeStyle = '#5b3a1e'; g.lineWidth = 10; g.strokeRect(5, 5, 246, 86);
  g.fillStyle = fg; g.font = 'bold 54px "Fredoka", "Arial Rounded MT Bold", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 52);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Paillote « Apéro » : toit de paille, comptoir, bouteilles et tabourets. */
function TikiBar({ x, y, z }: Spot) {
  const ref = useRef<THREE.Group>(null);
  useOccluderFade(ref, x, y, z, 1.8, 2.6);
  const sign = useMemo(() => canvasSign('APÉRO', '#ffcf5a', '#c2410c'), []);
  const face = Math.atan2(x, z); // tourné vers la mer
  const bottles = ['#2f9e44', '#8b4513', '#d62828', '#f4a261', '#3a86ff'];
  return (
    <group ref={ref} position={[x, y, z]} rotation={[0, face, 0]}>
      {[[-1.3, -0.8], [1.3, -0.8], [-1.3, 0.9], [1.3, 0.9]].map(([px, pz], i) => (
        <mesh key={i} position={[px!, 1.3, pz!]} castShadow><cylinderGeometry args={[0.1, 0.12, 2.6, 6]} /><meshStandardMaterial color="#8a5a33" /></mesh>
      ))}
      <mesh position={[0, 3.05, 0]} castShadow><coneGeometry args={[2.5, 1.3, 9]} /><meshStandardMaterial color="#e0b552" flatShading roughness={1} /></mesh>
      <mesh position={[0, 2.45, 0]}><cylinderGeometry args={[2.45, 2.55, 0.18, 9]} /><meshStandardMaterial color="#c99a3c" flatShading /></mesh>
      {/* comptoir */}
      <mesh position={[0, 0.55, 1.0]} castShadow receiveShadow><boxGeometry args={[2.6, 1.1, 0.6]} /><meshStandardMaterial color="#a0683a" /></mesh>
      <mesh position={[0, 1.13, 1.05]}><boxGeometry args={[2.8, 0.08, 0.8]} /><meshStandardMaterial color="#6d4325" /></mesh>
      {bottles.map((c, i) => (
        <mesh key={i} position={[-1.0 + i * 0.45, 1.36, 0.95]}><cylinderGeometry args={[0.07, 0.09, 0.4, 8]} /><meshStandardMaterial color={c} roughness={0.2} /></mesh>
      ))}
      <mesh position={[0.9, 1.25, 1.25]}><cylinderGeometry args={[0.09, 0.06, 0.2, 10]} /><meshStandardMaterial color="#ffd166" transparent opacity={0.8} /></mesh>
      {/* enseigne */}
      <mesh position={[0, 2.15, 1.0]}><planeGeometry args={[1.9, 0.7]} /><meshStandardMaterial map={sign} /></mesh>
      {/* tabourets */}
      {[-0.9, 0, 0.9].map((px, i) => (
        <group key={i} position={[px, 0, 1.9]}>
          <mesh position={[0, 0.35, 0]}><cylinderGeometry args={[0.06, 0.06, 0.7, 6]} /><meshStandardMaterial color="#6d4325" /></mesh>
          <mesh position={[0, 0.72, 0]}><cylinderGeometry args={[0.28, 0.28, 0.1, 10]} /><meshStandardMaterial color={STRIPES[i]} /></mesh>
        </group>
      ))}
    </group>
  );
}

/** Parasol planté, serviette et transat. */
function Parasol({ x, y, z, rot }: Spot & { i: number }) {
  const ref = useRef<THREE.Group>(null);
  useOccluderFade(ref, x, y, z, 1.4, 1.8);
  const i = Math.floor(Math.abs(Math.sin(rot * 13)) * STRIPES.length);
  const a = STRIPES[i]!, b = STRIPES[(i + 2) % STRIPES.length]!;
  return (
    <group ref={ref} position={[x, y, z]} rotation={[0, rot, 0]}>
      <group rotation={[0, 0, 0.12]}>
        <mesh position={[0, 1.2, 0]}><cylinderGeometry args={[0.05, 0.05, 2.4, 6]} /><meshStandardMaterial color="#f5f5f5" /></mesh>
        <mesh position={[0, 2.35, 0]} castShadow>
          <coneGeometry args={[1.35, 0.55, 16, 1, true]} />
          <meshStandardMaterial map={stripes(a, '#ffffff', 8)} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 2.68, 0]}><sphereGeometry args={[0.08, 8, 6]} /><meshStandardMaterial color={a} /></mesh>
      </group>
      <mesh position={[0.9, 0.04, 0.4]} rotation={[0, 0.3, 0]} receiveShadow><boxGeometry args={[0.9, 0.04, 1.7]} /><meshStandardMaterial color={b} /></mesh>
      <mesh position={[0.9, 0.065, 0.4]} rotation={[0, 0.3, 0]}><boxGeometry args={[0.92, 0.02, 0.25]} /><meshStandardMaterial color="#ffffff" /></mesh>
      {/* transat */}
      <group position={[-0.9, 0, 0.3]} rotation={[0, -0.2, 0]}>
        <mesh position={[0, 0.3, 0.3]} castShadow><boxGeometry args={[0.7, 0.08, 1.2]} /><meshStandardMaterial color={a} /></mesh>
        <mesh position={[0, 0.65, -0.45]} rotation={[0.85, 0, 0]} castShadow><boxGeometry args={[0.7, 0.08, 0.8]} /><meshStandardMaterial color={a} /></mesh>
        <mesh position={[0, 0.15, 0.3]}><boxGeometry args={[0.6, 0.3, 0.06]} /><meshStandardMaterial color="#8a5a33" /></mesh>
      </group>
    </group>
  );
}

function SandCastle({ x, y, z, s, rot }: Spot) {
  const sand = '#e9cf8c';
  return (
    <group position={[x, y, z]} rotation={[0, rot, 0]} scale={s * 0.8}>
      <mesh position={[0, 0.3, 0]} castShadow><boxGeometry args={[1.1, 0.6, 1.1]} /><meshStandardMaterial color={sand} flatShading /></mesh>
      {[[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]].map(([px, pz], i) => (
        <group key={i} position={[px!, 0, pz!]}>
          <mesh position={[0, 0.45, 0]} castShadow><cylinderGeometry args={[0.22, 0.26, 0.9, 8]} /><meshStandardMaterial color={sand} flatShading /></mesh>
          <mesh position={[0, 1.05, 0]}><coneGeometry args={[0.26, 0.35, 8]} /><meshStandardMaterial color="#dcb96a" flatShading /></mesh>
        </group>
      ))}
      <mesh position={[0, 0.95, 0]} castShadow><cylinderGeometry args={[0.3, 0.35, 0.7, 8]} /><meshStandardMaterial color={sand} flatShading /></mesh>
      <mesh position={[0, 1.55, 0]}><cylinderGeometry args={[0.015, 0.015, 0.5, 4]} /><meshStandardMaterial color="#555" /></mesh>
      <mesh position={[0.12, 1.7, 0]}><boxGeometry args={[0.22, 0.14, 0.01]} /><meshStandardMaterial color="#e8453c" side={THREE.DoubleSide} /></mesh>
      {/* seau et pelle */}
      <mesh position={[1.1, 0.2, 0.3]}><cylinderGeometry args={[0.24, 0.18, 0.4, 10]} /><meshStandardMaterial color="#2a9df4" /></mesh>
      <mesh position={[1.0, 0.06, -0.4]} rotation={[0, 0.6, 0]}><boxGeometry args={[0.1, 0.05, 0.7]} /><meshStandardMaterial color="#ffb703" /></mesh>
    </group>
  );
}

/** Barque échouée sur le sable, avec ses rames. */
function Rowboat({ x, y, z, rot }: Spot) {
  const ref = useRef<THREE.Group>(null);
  useOccluderFade(ref, x, y, z, 0.6, 1.8);
  return (
    <group ref={ref} position={[x, y + 0.25, z]} rotation={[0, rot, 0.12]}>
      <mesh rotation={[0, 0, Math.PI]} scale={[1, 0.55, 2.6]} castShadow>
        <sphereGeometry args={[0.75, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#d9572b" side={THREE.DoubleSide} flatShading />
      </mesh>
      <mesh position={[0, -0.02, 0]} scale={[1, 1, 2.6]}><torusGeometry args={[0.74, 0.06, 6, 20]} /><meshStandardMaterial color="#f5efe0" /></mesh>
      <mesh position={[0, -0.12, 0]}><boxGeometry args={[1.3, 0.06, 0.35]} /><meshStandardMaterial color="#8a5a33" /></mesh>
      <mesh position={[0.4, 0.02, 0.2]} rotation={[0, 0.25, 0]}><boxGeometry args={[0.07, 0.05, 2.2]} /><meshStandardMaterial color="#b98552" /></mesh>
    </group>
  );
}

/** Crabe qui fait des allers-retours de côté. */
function Crab({ x, y, z, rot }: Spot) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g || reduceMotion) return;
    const t = clock.getElapsedTime() + rot * 3;
    g.position.x = Math.sin(t * 0.7) * 0.8;
    g.position.y = Math.abs(Math.sin(t * 9)) * 0.03;
  });
  return (
    <group position={[x, y, z]} rotation={[0, rot, 0]}>
      <group ref={ref}>
        <mesh position={[0, 0.16, 0]} scale={[1, 0.55, 0.75]} castShadow><sphereGeometry args={[0.26, 10, 8]} /><meshStandardMaterial color="#e63e2c" /></mesh>
        {[-1, 1].map((sd) => (
          <group key={sd}>
            <mesh position={[sd * 0.3, 0.2, 0.2]} scale={[1, 0.7, 1]}><sphereGeometry args={[0.1, 8, 6]} /><meshStandardMaterial color="#ff5a3c" /></mesh>
            <mesh position={[sd * 0.08, 0.32, 0.12]}><sphereGeometry args={[0.045, 6, 5]} /><meshStandardMaterial color="#ffffff" /></mesh>
            <mesh position={[sd * 0.08, 0.33, 0.155]}><sphereGeometry args={[0.022, 6, 5]} /><meshStandardMaterial color="#111" /></mesh>
          </group>
        ))}
        <SantaHat p={[0, 0.34, -0.02]} s={0.15} />
      </group>
    </group>
  );
}

function BeachBall({ x, y, z, rot }: Spot) {
  return (
    <group position={[x, y + 0.3, z]} rotation={[rot, rot * 2, 0]}>
      <mesh castShadow>
        <sphereGeometry args={[0.3, 14, 10]} />
        <meshStandardMaterial map={stripes('#ffffff', STRIPES[Math.floor(Math.abs(Math.sin(rot * 5)) * 5)]!, 6)} roughness={0.5} />
      </mesh>
    </group>
  );
}

// ─── Jungle ───────────────────────────────────────────────────────────────

function Totem({ x, y, z, s, rot }: Spot) {
  const ref = useRef<THREE.Group>(null);
  useOccluderFade(ref, x, y, z, 1.4 * s, 1.4);
  const cols = ['#c0773a', '#2a9d8f', '#e9c46a'];
  const face = Math.atan2(x, z);
  return (
    <group ref={ref} position={[x, y, z]} rotation={[0, face + Math.sin(rot) * 0.4, 0]} scale={s}>
      {cols.map((c, i) => (
        <group key={i} position={[0, 0.45 + i * 0.85, 0]}>
          <mesh castShadow><boxGeometry args={[0.8, 0.8, 0.7]} /><meshStandardMaterial color={c} flatShading /></mesh>
          {[-0.2, 0.2].map((ex) => (
            <mesh key={ex} position={[ex, 0.12, 0.36]}><boxGeometry args={[0.18, 0.14, 0.04]} /><meshStandardMaterial color="#fff" /></mesh>
          ))}
          <mesh position={[0, -0.2, 0.36]}><boxGeometry args={[i === 1 ? 0.5 : 0.35, 0.1, 0.04]} /><meshStandardMaterial color="#3b1d0e" /></mesh>
        </group>
      ))}
      {/* ailes du haut */}
      <mesh position={[0, 2.55, 0]} castShadow><boxGeometry args={[1.8, 0.18, 0.4]} /><meshStandardMaterial color="#e76f51" flatShading /></mesh>
      <SantaHat p={[0, 2.68, 0]} s={0.42} />
    </group>
  );
}

function Mushroom({ x, y, z, s, rot }: Spot) {
  return (
    <group position={[x, y, z]} rotation={[0, rot, 0.1]} scale={s * 0.7}>
      <mesh position={[0, 0.25, 0]}><cylinderGeometry args={[0.1, 0.13, 0.5, 8]} /><meshStandardMaterial color="#f6ecd6" /></mesh>
      <mesh position={[0, 0.5, 0]} scale={[1, 0.6, 1]} castShadow><sphereGeometry args={[0.35, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#e5383b" /></mesh>
      {[[0.15, 0.62, 0.12], [-0.17, 0.6, 0.05], [0.02, 0.66, -0.16]].map((p, i) => (
        <mesh key={i} position={p as [number, number, number]}><sphereGeometry args={[0.055, 6, 5]} /><meshStandardMaterial color="#fff" /></mesh>
      ))}
    </group>
  );
}

function Log({ x, y, z, s, rot, bark }: Spot & { bark: THREE.Texture }) {
  return (
    <group position={[x, y + 0.3 * s, z]} rotation={[0, rot, 0]} scale={s}>
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.3, 0.32, 1.9, 9]} /><meshStandardMaterial map={bark} /></mesh>
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[sd * 0.96, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.27, 0.27, 0.02, 9]} /><meshStandardMaterial color="#e2b97f" /></mesh>
      ))}
      <mesh position={[0.3, 0.3, 0.05]} scale={[1, 0.5, 1]}><sphereGeometry args={[0.15, 6, 5]} /><meshStandardMaterial color="#5aa845" /></mesh>
    </group>
  );
}

// ─── Ruines ───────────────────────────────────────────────────────────────

function Torch({ x, y, z, rot }: Spot) {
  const flame = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!flame.current || reduceMotion) return;
    const t = clock.getElapsedTime() * 9 + rot * 5;
    flame.current.scale.set(1 + Math.sin(t) * 0.12, 1 + Math.sin(t * 1.7) * 0.22, 1 + Math.cos(t) * 0.12);
  });
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, 0.9, 0]} castShadow><cylinderGeometry args={[0.07, 0.09, 1.8, 6]} /><meshStandardMaterial color="#6d4325" /></mesh>
      <mesh position={[0, 1.85, 0]}><cylinderGeometry args={[0.2, 0.12, 0.25, 8]} /><meshStandardMaterial color="#4b4b4b" metalness={0.4} /></mesh>
      <mesh ref={flame} position={[0, 2.15, 0]}>
        <coneGeometry args={[0.16, 0.5, 8]} />
        <meshStandardMaterial color="#ffb703" emissive="#ff7b00" emissiveIntensity={2.2} />
      </mesh>
    </group>
  );
}

/** Grande tête de pierre, à moitié enfouie. */
function StoneHead({ x, y, z, s }: Spot) {
  const ref = useRef<THREE.Group>(null);
  useOccluderFade(ref, x, y, z, 1.4, 1.6);
  const face = Math.atan2(x, z) + 0.3;
  return (
    <group ref={ref} position={[x, y - 0.1, z]} rotation={[0, face, 0.06]} scale={s}>
      <mesh position={[0, 1.15, 0]} castShadow><boxGeometry args={[1.1, 2.3, 1.0]} /><meshStandardMaterial color="#a99f88" flatShading roughness={1} /></mesh>
      <mesh position={[0, 1.55, 0.5]}><boxGeometry args={[0.9, 0.2, 0.18]} /><meshStandardMaterial color="#8f8672" /></mesh>
      <mesh position={[0, 1.15, 0.58]} rotation={[0.3, 0, 0]}><boxGeometry args={[0.25, 0.6, 0.25]} /><meshStandardMaterial color="#9b917b" /></mesh>
      <mesh position={[0, 0.65, 0.51]}><boxGeometry args={[0.55, 0.1, 0.05]} /><meshStandardMaterial color="#5c5547" /></mesh>
      <mesh position={[0.2, 2.35, 0.1]} scale={[1, 0.4, 1]}><sphereGeometry args={[0.4, 8, 6]} /><meshStandardMaterial color="#5aa845" flatShading /></mesh>
      <PartyHat p={[-0.15, 2.3, 0.1]} s={0.42} r={[0, 0, 0.18]} />
    </group>
  );
}

// ─── Volcan ───────────────────────────────────────────────────────────────

function DangerSign({ x, y, z }: Spot) {
  const face = Math.atan2(x, z);
  return (
    <group position={[x, y, z]} rotation={[0, face, 0.05]}>
      <mesh position={[0, 0.7, 0]}><boxGeometry args={[0.09, 1.4, 0.09]} /><meshStandardMaterial color="#6d4325" /></mesh>
      <mesh position={[0, 1.45, 0.06]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.45, 0.45, 0.06, 3]} /><meshStandardMaterial color="#ffd23f" /></mesh>
      <mesh position={[0, 1.48, 0.1]}><boxGeometry args={[0.08, 0.32, 0.02]} /><meshStandardMaterial color="#222" /></mesh>
      <mesh position={[0, 1.24, 0.1]}><boxGeometry args={[0.08, 0.08, 0.02]} /><meshStandardMaterial color="#222" /></mesh>
    </group>
  );
}

// ─── Autour de l'île ──────────────────────────────────────────────────────

function Islet({ x, z, s, bark }: { x: number; z: number; s: number; bark: THREE.Texture }) {
  return (
    <group position={[x, 0, z]} scale={s}>
      <mesh position={[0, -0.7, 0]} scale={[1, 0.25, 1]} receiveShadow><sphereGeometry args={[2.6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#f0d79a" flatShading /></mesh>
      <mesh position={[0, -0.66, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[2.5, 3.6, 24]} /><meshStandardMaterial color="#59dcef" transparent opacity={0.5} /></mesh>
      <Palm x={0.4} y={-0.3} z={0} s={0.9} rot={s * 2} bark={bark} />
      <mesh position={[-1.2, -0.3, 0.6]} scale={[1, 0.7, 1]}><dodecahedronGeometry args={[0.5, 0]} /><meshStandardMaterial color="#a49a8c" flatShading /></mesh>
    </group>
  );
}

/** Voilier qui fait le tour de l'île au large. */
function Sailboat() {
  const ref = useRef<THREE.Group>(null);
  const hull = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const t = reduceMotion ? 1 : clock.getElapsedTime();
    const a = t * 0.035 + 1;
    const R = 38;
    g.position.set(Math.sin(a) * R, -0.6, Math.cos(a) * R);
    g.rotation.y = a + Math.PI / 2;
    if (hull.current) { hull.current.rotation.z = Math.sin(t * 1.3) * 0.06; hull.current.position.y = Math.sin(t * 1.1) * 0.08; }
  });
  return (
    <group ref={ref}>
      <group ref={hull} scale={1.3}>
        <mesh position={[0, 0.25, 0]} scale={[0.8, 0.5, 2.2]} castShadow><sphereGeometry args={[0.8, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} /><meshStandardMaterial color="#ffffff" side={THREE.DoubleSide} /></mesh>
        <mesh position={[0, 0.27, 0]} scale={[0.8, 1, 2.2]}><cylinderGeometry args={[0.8, 0.8, 0.06, 16]} /><meshStandardMaterial color="#b98552" /></mesh>
        <mesh position={[0, 0.2, 0]} scale={[0.82, 1, 2.22]}><torusGeometry args={[0.8, 0.04, 4, 24]} /><meshStandardMaterial color="#2a9df4" /></mesh>
        <mesh position={[0, 1.9, 0.1]}><cylinderGeometry args={[0.04, 0.05, 3.3, 6]} /><meshStandardMaterial color="#8a5a33" /></mesh>
        <mesh position={[0, 1.95, -0.65]}>
          <shapeGeometry args={[(() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0, 1.5); s.lineTo(0, 2.9); s.lineTo(-1.4, 0); s.closePath(); return s; })()]} />
          <meshStandardMaterial color="#fff6e0" side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 3.6, 0.1]}><boxGeometry args={[0.02, 0.25, 0.4]} /><meshStandardMaterial color="#e8453c" /></mesh>
      </group>
    </group>
  );
}

/** Mouettes qui tournent au-dessus de la plage. */
function Gulls() {
  const ref = useRef<THREE.Group>(null);
  const birds = useMemo(() => Array.from({ length: 5 }, (_, i) => ({ r: 22 + i * 4, y: 13 + (i % 3) * 2.5, sp: 0.18 + (i % 2) * 0.07, ph: i * 1.3, dir: i % 2 ? 1 : -1 })), []);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const t = reduceMotion ? 2 : clock.getElapsedTime();
    g.children.forEach((c, i) => {
      const b = birds[i]!;
      const a = b.ph + t * b.sp * b.dir;
      c.position.set(Math.sin(a) * b.r, b.y + Math.sin(t * 0.7 + i) * 0.6, Math.cos(a) * b.r);
      c.rotation.y = a + (b.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      const flap = reduceMotion ? 0.2 : Math.sin(t * 7 + i) * 0.45;
      (c.children[1] as THREE.Object3D).rotation.z = flap;
      (c.children[2] as THREE.Object3D).rotation.z = -flap;
    });
  });
  return (
    <group ref={ref}>
      {birds.map((_, i) => (
        <group key={i}>
          <mesh scale={[0.18, 0.15, 0.5]}><sphereGeometry args={[1, 8, 6]} /><meshStandardMaterial color="#ffffff" /></mesh>
          <group><mesh position={[0.5, 0, 0]}><boxGeometry args={[0.9, 0.04, 0.3]} /><meshStandardMaterial color="#f2f2f2" /></mesh></group>
          <group><mesh position={[-0.5, 0, 0]}><boxGeometry args={[0.9, 0.04, 0.3]} /><meshStandardMaterial color="#f2f2f2" /></mesh></group>
        </group>
      ))}
    </group>
  );
}

function cloudGeometry() {
  const parts = ([[0, 0, 0, 2.2], [2.2, -0.4, 0.3, 1.6], [-2.1, -0.5, -0.2, 1.5], [0.8, 1.0, 0, 1.5], [-0.9, 0.6, 0.4, 1.3]] as const).map(([x, y, z, r]) => {
    const g = new THREE.SphereGeometry(r, 12, 9);
    g.translate(x, y, z);
    return g;
  });
  return mergeGeometries(parts)!;
}

/** Nuages au loin (une seule forme fusionnée par nuage), qui dérivent lentement. */
function Clouds({ list }: { list: { th: number; rr: number; y: number; s: number }[] }) {
  const ref = useRef<THREE.Group>(null);
  const geo = useMemo(cloudGeometry, []);
  useFrame((_, dt) => { if (ref.current && !reduceMotion) ref.current.rotation.y += dt * 0.006; });
  return (
    <group ref={ref}>
      {list.map((c, i) => {
        const [x, z] = toXZ(c.th, c.rr);
        return (
          <mesh key={i} geometry={geo} position={[x, c.y, z]} scale={c.s} rotation={[0, c.th, 0]}>
            <meshStandardMaterial color="#ffffff" roughness={1} emissive="#ffffff" emissiveIntensity={0.15} />
          </mesh>
        );
      })}
    </group>
  );
}

// ─── Assemblage ───────────────────────────────────────────────────────────

const FLOWER_COLORS = ['#ff5e8a', '#ffd23f', '#ffffff', '#b06cff', '#ff8c42'];

export function Props({ bark }: { bark: THREE.Texture }) {
  const L = useMemo(() => (layout ??= computeLayout()), []);
  const star = useMemo(starGeometry, []);
  const small = useMemo(() => {
    const pick = <T,>(arr: T[], v: number) => arr[Math.floor(Math.abs(Math.sin(v * 17.3)) * arr.length) % arr.length]!;
    return {
      stars: L.stars.map((p) => ({ x: p.x, y: p.y + 0.02, z: p.z, s: p.s * 0.75, ry: p.rot, color: pick(['#ff7a59', '#ff9f1c', '#f25c9a', '#ffcf5a'], p.rot) })),
      shells: L.shells.map((p) => ({ x: p.x, y: p.y + 0.05, z: p.z, s: [p.s * 0.18, p.s * 0.1, p.s * 0.22] as [number, number, number], ry: p.rot, color: pick(['#fff1e0', '#f7c6d0', '#f4dcb0'], p.rot) })),
      seaRocks: L.seaRocks.map((p) => ({ x: p.x, y: p.y, z: p.z, s: [p.s, p.s * 0.9, p.s] as [number, number, number], rx: p.rot, ry: p.rot * 2 })),
      stems: L.flowers.map((p) => ({ x: p.x, y: p.y + 0.15, z: p.z, s: [1, p.s, 1] as [number, number, number] })),
      flowers: L.flowers.map((p) => ({ x: p.x, y: p.y + 0.15 + 0.15 * p.s, z: p.z, s: 0.12 + p.s * 0.04, color: pick(FLOWER_COLORS, p.rot) })),
      tufts: [...L.tufts, ...L.beachTufts.map((p) => ({ ...p, beach: true })), ...L.ruinTufts].map((p) => ({ x: p.x, y: p.y + 0.18 * p.s, z: p.z, s: [p.s * 0.7, p.s, p.s * 0.7] as [number, number, number], ry: p.rot, color: 'beach' in p ? '#8fbf4a' : pick(['#2f9e44', '#3cb44b', '#56c25a'], p.rot) })),
      blocks: L.blocks.map((p) => ({ x: p.x, y: p.y + 0.22 * p.s, z: p.z, s: [p.s * 0.9, p.s * 0.45, p.s * 0.6] as [number, number, number], ry: p.rot, rz: Math.sin(p.rot * 3) * 0.08, color: pick(['#d8cdb4', '#cbbf9f', '#bfb293'], p.rot) })),
      // Jamais dans la coulée de lave.
      crystals: L.crystals.filter((p) => Math.abs(((thetaOf(p.x, p.z) - lavaTheta() + 540) % 360) - 180) > 14).flatMap((p) => [0, 1, 2].map((k) => ({ x: p.x + Math.sin(p.rot + k * 2.1) * 0.3, y: p.y + 0.4, z: p.z + Math.cos(p.rot + k * 2.1) * 0.3, s: [0.22, 0.8 + k * 0.25, 0.22] as [number, number, number], rx: Math.sin(p.rot + k) * 0.35, rz: Math.cos(p.rot + k * 2) * 0.35, ry: p.rot }))),
    };
  }, [L]);

  return (
    <group>
      {/* Plage */}
      {L.bar && <TikiBar {...L.bar} />}
      {L.parasols.map((p, i) => <Parasol key={`pa${i}`} {...p} i={i} />)}
      {L.castles.map((p, i) => <SandCastle key={`sc${i}`} {...p} />)}
      {L.boat && <Rowboat {...L.boat} />}
      {L.crabs.map((p, i) => <Crab key={`cr${i}`} {...p} />)}
      {L.balls.map((p, i) => <BeachBall key={`bb${i}`} {...p} />)}
      <Many items={small.stars}><primitive object={star} attach="geometry" /><meshStandardMaterial color="#ffffff" roughness={0.8} /></Many>
      <Many items={small.shells}><sphereGeometry args={[1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#ffffff" roughness={0.6} /></Many>
      <Many items={small.seaRocks} shadow><dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial color="#8f877b" flatShading roughness={1} /></Many>

      {/* Jungle */}
      {L.totems.map((p, i) => <Totem key={`to${i}`} {...p} />)}
      {L.mushrooms.map((p, i) => <Mushroom key={`mu${i}`} {...p} />)}
      {L.logs.map((p, i) => <Log key={`lo${i}`} {...p} bark={bark} />)}
      <Many items={small.stems}><cylinderGeometry args={[0.025, 0.025, 0.3, 4]} /><meshStandardMaterial color="#2f8f3a" /></Many>
      <Many items={small.flowers}><icosahedronGeometry args={[1, 0]} /><meshStandardMaterial color="#ffffff" flatShading /></Many>
      <Many items={small.tufts}><coneGeometry args={[0.3, 0.55, 5]} /><meshStandardMaterial color="#ffffff" flatShading /></Many>

      {/* Ruines */}
      {L.torches.map((p, i) => <Torch key={`tc${i}`} {...p} />)}
      {L.heads.map((p, i) => <StoneHead key={`sh${i}`} {...p} />)}
      <Many items={small.blocks} shadow><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color="#ffffff" roughness={1} flatShading /></Many>

      {/* Volcan */}
      {L.signs.map((p, i) => <DangerSign key={`ds${i}`} {...p} />)}
      <Many items={small.crystals}><octahedronGeometry args={[0.5, 0]} /><meshStandardMaterial color="#7b2cbf" emissive="#c77dff" emissiveIntensity={0.35} roughness={0.2} flatShading /></Many>

      {/* Autour de l'île */}
      {L.islets.map((p, i) => <Islet key={`is${i}`} {...p} bark={bark} />)}
      <Sailboat />
      <Gulls />
      <Clouds list={L.clouds} />
      <ReveillonProps L={L.fete} />
    </group>
  );
}
