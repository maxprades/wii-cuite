import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BOARD, TIERS } from '@wii-cuite/shared';
import { groundTextures, makeWater } from './boardTextures.ts';
import { makeBark } from '../textures.ts';
import { Passages } from './Passages.tsx';
import { onPrefs, prefs } from '../../common/prefs.ts';
import { Props } from './Props.tsx';

/** Animations réduites (préférence système ou réglage du Mac) : liaison vivante, relue à chaque image. */
export let reduceMotion = prefs.reduceMotion;
onPrefs(() => { reduceMotion = prefs.reduceMotion; });

/**
 * Décor qui masque les pions : la caméra indique ce qu'elle regarde (le joueur
 * actif), et les arbres, palmiers et colonnes placés entre elle et ce point
 * deviennent presque transparents.
 */
export const occlusion = { focus: new THREE.Vector3(), on: false };
const _seg = new THREE.Vector3();
const _rel = new THREE.Vector3();

/** Fondu d'un élément de décor (centre approximatif x, y + mid, z) qui cache le point regardé. */
export function useOccluderFade(ref: React.RefObject<THREE.Group | null>, x: number, y: number, z: number, mid: number, radius: number) {
  const alpha = useRef(1);
  useFrame(({ camera }, dt) => {
    const g = ref.current;
    if (!g) return;
    let want = 1;
    if (occlusion.on) {
      // Distance du décor au segment caméra → point regardé (seulement s'il est devant ce point).
      _seg.copy(occlusion.focus).sub(camera.position);
      const len = _seg.length();
      _rel.set(x, y + mid, z).sub(camera.position);
      const tAlong = _rel.dot(_seg) / (len * len);
      if (tAlong > 0 && tAlong < 1) {
        const closest = _seg.multiplyScalar(tAlong);
        if (_rel.distanceTo(closest) < radius) want = 0.18;
      }
    }
    if (alpha.current === want) return;
    const a = alpha.current + (want - alpha.current) * Math.min(1, dt * 8);
    alpha.current = Math.abs(a - want) < 0.01 ? want : a;
    g.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (!m || Array.isArray(m)) return;
      m.transparent = alpha.current < 1;
      m.opacity = alpha.current;
      m.depthWrite = alpha.current >= 1;
    });
  });
}

/** Rayons visuels des terrasses (le graphe n'en dépend pas). */
const VISUAL_R = [27, 20.5, 14.6, 9.8, 4.4];
const BEVEL = 0.5;
const deg = (d: number) => (d * Math.PI) / 180;
export const toXZ = (theta: number, r: number) => [r * Math.sin(deg(theta)), r * Math.cos(deg(theta))] as const;
export const thetaOf = (x: number, z: number) => ((Math.atan2(x, z) * 180) / Math.PI + 360) % 360;

export function edgeRadius(k: number, thetaDeg: number) {
  const a = deg(thetaDeg);
  const amp = k === 0 ? 1 : 0.8;
  return VISUAL_R[k]! * (1 + amp * (0.012 * Math.sin(3 * a + k * 1.7) + 0.008 * Math.sin(5 * a + k * 0.9) + 0.004 * Math.sin(11 * a + k)));
}

/** Ravin sous le pont de corde de la jungle : calculé à partir des cases « pont ». */
export const RAVINE = (() => {
  const ponts = BOARD.tiles.filter((t) => t.deck === 'pont');
  const th = ponts.map((t) => thetaOf(t.pos[0], t.pos[2]));
  const a = Math.min(...th) + 5, b = Math.max(...th) - 5;
  return { a, b, mid: (a + b) / 2, rIn: 15.0, rOut: 18.1 };
})();

/** Rivière qui descend des ruines vers la mer, côté avant gauche. */
export const RIVER = { theta: 302, width: 2.4 };

function shapeFor(k: number) {
  const shape = new THREE.Shape();
  const N = 160;
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * 360;
    const r = edgeRadius(k, th);
    const x = r * Math.sin(deg(th)), y = -r * Math.cos(deg(th));
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  if (k === 1) {
    const hole = new THREE.Path();
    const pts: [number, number][] = [];
    for (let i = 0; i <= 12; i++) pts.push([RAVINE.a + ((RAVINE.b - RAVINE.a) * i) / 12, RAVINE.rOut - Math.sin((i / 12) * Math.PI) * 0.4]);
    for (let i = 12; i >= 0; i--) pts.push([RAVINE.a + ((RAVINE.b - RAVINE.a) * i) / 12, RAVINE.rIn]);
    pts.forEach(([th, r], i) => {
      const x = r * Math.sin(deg(th)), y = -r * Math.cos(deg(th));
      if (i === 0) hole.moveTo(x, y); else hole.lineTo(x, y);
    });
    shape.holes.push(hole);
  }
  return shape;
}

function Tier({ k, top, side, emissive }: { k: number; top: THREE.Texture; side: THREE.Texture; emissive?: THREE.Texture }) {
  const tierTop = TIERS[k]!.y;
  const bottom = k === 0 ? -3 : TIERS[k - 1]!.y - 0.6;
  const depth = tierTop - bottom - 2 * 0.3;
  const geo = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(shapeFor(k), { depth, bevelEnabled: true, bevelThickness: 0.3, bevelSize: BEVEL, bevelSegments: 2, curveSegments: 4, steps: 1 });
    g.rotateX(-Math.PI / 2);
    g.computeVertexNormals();
    return g;
  }, [k, depth]);
  return (
    <mesh geometry={geo} position={[0, bottom + 0.3, 0]} castShadow receiveShadow>
      <meshStandardMaterial attach="material-0" map={top} roughness={0.95} emissiveMap={emissive ?? null} emissive={emissive ? '#ff5a10' : '#000'} emissiveIntensity={emissive ? 0.9 : 0} />
      <meshStandardMaterial attach="material-1" map={side} roughness={1} />
    </mesh>
  );
}

function Sea() {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(260, 260, 64, 64);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const base = useMemo(() => Float32Array.from(geo.attributes.position!.array as Float32Array), [geo]);
  useFrame(({ clock }) => {
    if (reduceMotion) return;
    const t = clock.getElapsedTime();
    const pos = geo.attributes.position!;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3]!, z = base[i * 3 + 2]!;
      pos.setY(i, Math.sin(x * 0.16 + t * 1.0) * 0.16 + Math.cos(z * 0.19 + t * 0.8) * 0.16);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  });
  return (
    <group>
      <mesh geometry={geo} position={[0, -0.75, 0]} receiveShadow>
        <meshStandardMaterial color="#1593d8" roughness={0.22} metalness={0.05} flatShading />
      </mesh>
      <mesh position={[0, -0.62, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[25, 36, 96]} />
        <meshStandardMaterial color="#59dcef" transparent opacity={0.5} />
      </mesh>
    </group>
  );
}

/** Chute d'eau : plan à texture défilante. */
export function Waterfall({ theta, r, from, to, width, outward = true }: { theta: number; r: number; from: number; to: number; width: number; outward?: boolean }) {
  const water = useMemo(() => { const t = makeWater(); t.repeat.set(1, (from - to) / 3); return t; }, [from, to]);
  useFrame((_, dt) => { if (!reduceMotion) water.offset.y += dt * 1.6; });
  const [x, z] = toXZ(theta, r);
  const h = from - to;
  return (
    <group position={[x, to + h / 2, z]} rotation={[0, deg(theta) + (outward ? 0 : Math.PI), 0]}>
      <mesh>
        <planeGeometry args={[width, h]} />
        <meshStandardMaterial map={water} transparent opacity={0.88} side={THREE.DoubleSide} roughness={0.1} emissive="#3fb7e6" emissiveIntensity={0.25} />
      </mesh>
      <mesh position={[0, -h / 2 + 0.15, 0.6]} scale={[1.4, 0.45, 1]}>
        <sphereGeometry args={[width * 0.55, 12, 8]} />
        <meshStandardMaterial color="#ffffff" transparent opacity={0.7} />
      </mesh>
    </group>
  );
}

/** Bande d'eau à plat (rivière, fond du ravin). */
export function River({ theta, r0, r1, y, width }: { theta: number; r0: number; r1: number; y: number; width: number }) {
  const water = useMemo(() => { const t = makeWater(); t.repeat.set(1, (r1 - r0) / 3); return t; }, [r0, r1]);
  useFrame((_, dt) => { if (!reduceMotion) water.offset.y -= dt * 0.6; });
  const [x, z] = toXZ(theta, (r0 + r1) / 2);
  return (
    <mesh position={[x, y, z]} rotation={[-Math.PI / 2, 0, deg(theta)]}>
      <planeGeometry args={[width, r1 - r0]} />
      <meshStandardMaterial map={water} transparent opacity={0.92} roughness={0.1} />
    </mesh>
  );
}

// ─── Décors ──────────────────────────────────────────────────────────────

export function rand(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

const tilesXZ = BOARD.tiles.map((t) => [t.pos[0], t.pos[1], t.pos[2]] as const);
const stairsXZ = BOARD.tiles.filter((t) => t.deck === 'escalier').map((t) => [t.pos[0], t.pos[1], t.pos[2]] as const);
export function freeSpot(x: number, z: number, y: number, clear: number) {
  for (const [tx, ty, tz] of tilesXZ) if (Math.abs(ty - y) < 3.2 && Math.hypot(tx - x, tz - z) < clear) return false;
  // Montées entre étages : on garde la vue dégagée devant les escaliers.
  for (const [tx, , tz] of stairsXZ) if (Math.hypot(tx - x, tz - z) < 4.5) return false;
  const th = thetaOf(x, z), r = Math.hypot(x, z);
  if (Math.abs(th - RIVER.theta) < 8) return false;
  if (th > RAVINE.a - 4 && th < RAVINE.b + 4 && r > RAVINE.rIn - 1 && r < RAVINE.rOut + 1.5) return false;
  return true;
}

function scatter(seed: number, count: number, k: number, rMin: number, rMax: number, clear: number) {
  const r = rand(seed);
  const out: { x: number; z: number; y: number; s: number; rot: number }[] = [];
  const y = TIERS[k]!.y;
  for (let tries = 0; tries < count * 30 && out.length < count; tries++) {
    const th = r() * 360, rr = rMin + r() * (rMax - rMin);
    const [x, z] = toXZ(th, rr);
    if (rr > edgeRadius(k, th) - 0.6) continue;
    if (!freeSpot(x, z, y, clear)) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < clear * 0.9)) continue;
    out.push({ x, z, y, s: 0.75 + r() * 0.5, rot: r() * Math.PI * 2 });
  }
  return out;
}

export function Palm({ x, y, z, s, rot, bark }: { x: number; y: number; z: number; s: number; rot: number; bark: THREE.Texture }) {
  const ref = useRef<THREE.Group>(null);
  const outer = useRef<THREE.Group>(null);
  useOccluderFade(outer, x, y, z, 3 * s, 2.6 * s);
  const lean = (Math.sin(rot * 3) * 0.25);
  useFrame(({ clock }) => { if (ref.current && !reduceMotion) ref.current.rotation.z = lean + Math.sin(clock.getElapsedTime() * 0.8 + x) * 0.035; });
  return (
    <group ref={outer} position={[x, y, z]} rotation={[0, rot, 0]} scale={s * 0.8}>
      <group ref={ref} rotation={[0, 0, lean]}>
        {Array.from({ length: 5 }, (_, i) => (
          <mesh key={i} position={[0, 0.55 + i * 1.0, 0]} castShadow>
            <cylinderGeometry args={[0.3 - i * 0.02, 0.36 - i * 0.02, 1.02, 8]} />
            <meshStandardMaterial map={bark} />
          </mesh>
        ))}
        {Array.from({ length: 7 }, (_, i) => (
          <group key={`l${i}`} position={[0, 5.2, 0]} rotation={[0, (i / 7) * Math.PI * 2, 0]}>
            <mesh position={[1.5, -0.35, 0]} rotation={[0, 0, -0.45]} scale={[2.1, 0.12, 0.65]} castShadow>
              <sphereGeometry args={[1, 10, 6]} />
              <meshStandardMaterial color={i % 2 ? '#2f9e44' : '#3dbb5a'} flatShading />
            </mesh>
          </group>
        ))}
        <mesh position={[0.2, 4.9, 0.3]}><sphereGeometry args={[0.28, 8, 6]} /><meshStandardMaterial color="#6b4423" /></mesh>
      </group>
    </group>
  );
}

function Tree({ x, y, z, s, rot }: { x: number; y: number; z: number; s: number; rot: number }) {
  const tones = ['#2e9b3e', '#3cb44b', '#268236', '#4fc35a'];
  const c = tones[Math.floor(Math.abs(Math.sin(rot * 7)) * tones.length)]!;
  const ref = useRef<THREE.Group>(null);
  useOccluderFade(ref, x, y, z, 2.2 * s, 2.2 * s);
  return (
    <group ref={ref} position={[x, y, z]} rotation={[0, rot, 0]} scale={s}>
      <mesh position={[0, 0.9, 0]} castShadow><cylinderGeometry args={[0.22, 0.32, 1.8, 7]} /><meshStandardMaterial color="#7a5233" /></mesh>
      <mesh position={[0, 2.4, 0]} castShadow><sphereGeometry args={[1.25, 12, 9]} /><meshStandardMaterial color={c} flatShading /></mesh>
      <mesh position={[0.6, 2.0, 0.3]} castShadow><sphereGeometry args={[0.85, 10, 8]} /><meshStandardMaterial color={c} flatShading /></mesh>
      <mesh position={[-0.5, 2.9, -0.2]} castShadow><sphereGeometry args={[0.8, 10, 8]} /><meshStandardMaterial color={c} flatShading /></mesh>
    </group>
  );
}

function Bush({ x, y, z, s }: { x: number; y: number; z: number; s: number }) {
  return (
    <group position={[x, y, z]} scale={s * 0.7}>
      <mesh position={[0, 0.35, 0]} castShadow><sphereGeometry args={[0.7, 10, 8]} /><meshStandardMaterial color="#3aa845" flatShading /></mesh>
      <mesh position={[0.55, 0.25, 0.2]}><sphereGeometry args={[0.5, 8, 6]} /><meshStandardMaterial color="#47bd52" flatShading /></mesh>
      <mesh position={[0.1, 0.55, 0.5]}><sphereGeometry args={[0.18, 8, 6]} /><meshStandardMaterial color="#ff5e8a" /></mesh>
    </group>
  );
}

function Column({ x, y, z, s, rot, broken }: { x: number; y: number; z: number; s: number; rot: number; broken: boolean }) {
  const h = broken ? 1.2 + s : 3.2;
  const ref = useRef<THREE.Group>(null);
  useOccluderFade(ref, x, y, z, h / 2, 1.6);
  return (
    <group ref={ref} position={[x, y, z]} rotation={[0, rot, broken ? 0.08 : 0]}>
      <mesh position={[0, 0.2, 0]} castShadow receiveShadow><boxGeometry args={[1.2, 0.4, 1.2]} /><meshStandardMaterial color="#d8cdb4" roughness={1} /></mesh>
      <mesh position={[0, 0.4 + h / 2, 0]} castShadow><cylinderGeometry args={[0.42, 0.48, h, 10]} /><meshStandardMaterial color="#e3d8bf" roughness={1} flatShading /></mesh>
      {!broken && <mesh position={[0, 0.4 + h + 0.2, 0]} castShadow><boxGeometry args={[1.25, 0.4, 1.25]} /><meshStandardMaterial color="#d8cdb4" /></mesh>}
      {broken && <mesh position={[0.9, 0.3, 0.4]} rotation={[0, 0.5, Math.PI / 2]} castShadow><cylinderGeometry args={[0.42, 0.42, 1.2, 10]} /><meshStandardMaterial color="#e3d8bf" flatShading /></mesh>}
      <mesh position={[0, 0.9, 0.42]} scale={[1, 0.6, 0.2]}><sphereGeometry args={[0.35, 6, 5]} /><meshStandardMaterial color="#5aa845" /></mesh>
    </group>
  );
}

function Rock({ x, y, z, s, rot, dark }: { x: number; y: number; z: number; s: number; rot: number; dark?: boolean }) {
  return (
    <mesh position={[x, y + 0.3 * s, z]} rotation={[rot, rot * 2, 0]} scale={[s, s * 0.75, s]} castShadow>
      <dodecahedronGeometry args={[0.8, 0]} />
      <meshStandardMaterial color={dark ? '#4b3d38' : '#a49a8c'} flatShading roughness={1} />
    </mesh>
  );
}

/** Petit temple à degrés au fond des ruines. */
function Temple() {
  const [x, z] = toXZ(165, 12.2);
  const y = TIERS[2]!.y;
  return (
    <group position={[x, y, z]} rotation={[0, deg(165), 0]}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[0, 0.5 + i * 1, 0]} castShadow receiveShadow>
          <boxGeometry args={[4.4 - i * 1.2, 1, 3.4 - i * 0.9]} />
          <meshStandardMaterial color={i % 2 ? '#cbbf9f' : '#d8cdb0'} roughness={1} />
        </mesh>
      ))}
      <mesh position={[0, 3.5, 0]} castShadow><boxGeometry args={[1.2, 1, 1]} /><meshStandardMaterial color="#e6d9b8" /></mesh>
      <mesh position={[0, 3.5, 0.51]}><boxGeometry args={[0.5, 0.6, 0.02]} /><meshStandardMaterial color="#3b2f25" /></mesh>
      {/* tête de statue géante, couchée */}
      <mesh position={[2.8, 0.8, 1.4]} rotation={[0.2, -0.6, 0.3]} castShadow><boxGeometry args={[1.3, 1.6, 1.2]} /><meshStandardMaterial color="#b9ae95" flatShading /></mesh>
    </group>
  );
}

/** Cratère fumant sur la terrasse du volcan. */
function Crater() {
  const [x, z] = toXZ(334, 7.15);
  const y = TIERS[3]!.y;
  const smoke = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = smoke.current;
    if (!g || reduceMotion) return;
    g.children.forEach((c, i) => {
      const t = (clock.getElapsedTime() * 0.35 + i / g.children.length) % 1;
      c.position.set(Math.sin(i * 2.1 + t * 2) * 0.6 * t, 3.4 + t * 6, Math.cos(i * 1.3) * 0.4 * t);
      c.scale.setScalar(0.6 + t * 1.6);
      ((c as THREE.Mesh).material as THREE.MeshStandardMaterial).opacity = 0.55 * (1 - t);
    });
  });
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, 1.6, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.35, 2.4, 3.4, 14, 1, true]} />
        <meshStandardMaterial color="#5a4640" flatShading roughness={1} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 3.0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.38, 14]} />
        <meshStandardMaterial color="#ff7a1a" emissive="#ff4500" emissiveIntensity={1.3} />
      </mesh>
      <pointLight position={[0, 4, 0]} color="#ff6a00" intensity={30} distance={12} />
      <group ref={smoke}>
        {Array.from({ length: 7 }, (_, i) => (
          <mesh key={i}><sphereGeometry args={[0.6, 8, 6]} /><meshStandardMaterial color="#d9d2cc" transparent opacity={0.4} depthWrite={false} /></mesh>
        ))}
      </group>
    </group>
  );
}

/** Sommet : drapeau et trophée. */
function Summit() {
  const y = TIERS[4]!.y;
  const flag = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => { if (flag.current && !reduceMotion) flag.current.rotation.y = Math.sin(clock.getElapsedTime() * 2.2) * 0.25; });
  const [fx, fz] = toXZ(120, 2.6);
  const [tx, tz] = toXZ(200, 2.7);
  return (
    <group>
      <group position={[fx, y, fz]}>
        <mesh position={[0, 2.6, 0]} castShadow><cylinderGeometry args={[0.08, 0.1, 5.2, 8]} /><meshStandardMaterial color="#f2f2f2" metalness={0.4} /></mesh>
        <mesh position={[0, 5.3, 0]}><sphereGeometry args={[0.18, 10, 8]} /><meshStandardMaterial color="#ffd700" metalness={0.6} roughness={0.3} /></mesh>
        <mesh ref={flag} position={[0, 4.5, 0]}>
          <mesh position={[0.85, 0, 0]}><boxGeometry args={[1.7, 1.1, 0.05]} /><meshStandardMaterial color="#e8453c" /></mesh>
        </mesh>
      </group>
      <group position={[tx, y, tz]}>
        <mesh position={[0, 0.5, 0]} castShadow><cylinderGeometry args={[0.7, 0.85, 1, 8]} /><meshStandardMaterial color="#d8cdb4" /></mesh>
        <mesh position={[0, 1.4, 0]} castShadow><cylinderGeometry args={[0.55, 0.2, 0.9, 16]} /><meshStandardMaterial color="#ffd23f" metalness={0.75} roughness={0.25} /></mesh>
        <mesh position={[0, 1.95, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.5, 0.08, 8, 20]} /><meshStandardMaterial color="#ffd23f" metalness={0.75} roughness={0.25} /></mesh>
      </group>
    </group>
  );
}

/** Décor de base (positions fixes, partagées avec les accessoires pour éviter les chevauchements). */
export const DECOR = {
  palms: scatter(101, 16, 0, 21.5, 26.2, 2.4),
  junglePalms: scatter(103, 8, 1, 15.8, 19.8, 2.4),
  trees: scatter(107, 34, 1, 15.6, 20, 2.0),
  bushes: scatter(109, 18, 1, 15.4, 20.2, 1.6),
  beachRocks: scatter(113, 8, 0, 21, 26.5, 1.6),
  columns: scatter(127, 14, 2, 10.6, 14.0, 2.0),
  ruinBushes: scatter(131, 10, 2, 10.4, 14.2, 1.5),
  volcRocks: scatter(137, 12, 3, 5.4, 9.4, 1.6),
};

export function Island() {
  const tx = useMemo(groundTextures, []);
  const bark = useMemo(makeBark, []);
  const decor = DECOR;

  return (
    <group>
      <Sea />
      <Tier k={0} top={tx.sand} side={tx.cliff} />
      <Tier k={1} top={tx.grass} side={tx.cliff} />
      <Tier k={2} top={tx.ruins} side={tx.cliff} />
      <Tier k={3} top={tx.lava} side={tx.darkCliff} emissive={tx.lavaGlow} />
      <Tier k={4} top={tx.summit} side={tx.darkCliff} />

      {/* Ravin et cascade sous le pont de corde */}
      <River theta={RAVINE.mid} r0={RAVINE.rIn - 0.6} r1={RAVINE.rOut + 0.4} y={1.6} width={(RAVINE.b - RAVINE.a) * 0.3} />
      <Waterfall theta={RAVINE.mid} r={14.9} from={TIERS[2]!.y + 0.2} to={1.6} width={2.4} />
      {/* Rivière : source dans la falaise des ruines, cascade de la jungle vers la plage, puis la mer */}
      <Waterfall theta={RIVER.theta} r={14.95} from={TIERS[2]!.y - 0.6} to={TIERS[1]!.y + 0.05} width={RIVER.width} />
      <River theta={RIVER.theta} r0={14.8} r1={edgeRadius(1, RIVER.theta) + 0.3} y={TIERS[1]!.y + 0.06} width={RIVER.width} />
      <Waterfall theta={RIVER.theta} r={edgeRadius(1, RIVER.theta) + 0.55} from={TIERS[1]!.y + 0.06} to={TIERS[0]!.y + 0.05} width={RIVER.width} />
      <River theta={RIVER.theta} r0={edgeRadius(1, RIVER.theta) + 0.4} r1={edgeRadius(0, RIVER.theta) + 1.2} y={TIERS[0]!.y + 0.06} width={RIVER.width + 0.4} />

      {decor.palms.map((p, i) => <Palm key={`p${i}`} {...p} bark={bark} />)}
      {decor.junglePalms.map((p, i) => <Palm key={`jp${i}`} {...p} bark={bark} />)}
      {decor.trees.map((p, i) => <Tree key={`t${i}`} {...p} />)}
      {decor.bushes.map((p, i) => <Bush key={`b${i}`} {...p} />)}
      {decor.ruinBushes.map((p, i) => <Bush key={`rb${i}`} {...p} />)}
      {decor.beachRocks.map((p, i) => <Rock key={`br${i}`} {...p} />)}
      {decor.columns.map((p, i) => <Column key={`c${i}`} {...p} broken={i % 3 !== 0} />)}
      {decor.volcRocks.map((p, i) => <Rock key={`vr${i}`} {...p} dark />)}
      <Temple />
      <Crater />
      <Summit />
      <Props bark={bark} />
      <Passages />
    </group>
  );
}
