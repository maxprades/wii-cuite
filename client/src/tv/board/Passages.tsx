import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BOARD, TIERS, type Tile } from '@wii-cuite/shared';
import { Waterfall, edgeRadius, reduceMotion } from './Island.tsx';
import { makeStone } from '../textures.ts';

/**
 * Passages d'un étage à l'autre : chaque montée a son style, et des marches
 * intermédiaires relient la terrasse du bas, les deux cases d'escalier et la
 * terrasse du haut. Les cases d'escalier sont posées hors de la falaise.
 *
 * 1. Plage → jungle : escalier de pierre moussue, à côté d'une cascade.
 * 2. Jungle → ruines : grand escalier de temple, colonnes et torches.
 * 3. Ruines → volcan : cailloux au-dessus d'une coulée de lave.
 * 4. Volcan → sommet : échafaudage et échelle de bois.
 */
export type PassageStyle = 'cascade' | 'temple' | 'lave' | 'bois';
const STYLES: PassageStyle[] = ['cascade', 'temple', 'lave', 'bois'];

const deg = (d: number) => (d * Math.PI) / 180;
const thetaOf = (p: readonly number[]) => ((Math.atan2(p[0]!, p[2]!) * 180) / Math.PI + 360) % 360;

interface Flight { style: PassageStyle; low: Tile; steps: [Tile, Tile]; high: Tile; k: number }

/** Les quatre montées, de la plage au sommet. */
export const FLIGHTS: Flight[] = (() => {
  const out: Flight[] = [];
  for (const t of BOARD.tiles) {
    if (t.deck !== 'escalier' || BOARD.tiles[t.prev[0]!]!.deck === 'escalier') continue;
    const b = BOARD.tiles[t.next[0]!]!;
    const k = TIERS.findIndex((x) => x.zone === t.zone) + 1;
    out.push({ style: STYLES[out.length] ?? 'cascade', low: BOARD.tiles[t.prev[0]!]!, steps: [t, b], high: BOARD.tiles[b.next[0]!]!, k });
  }
  return out;
})();

/** Style de chaque case d'escalier (pour son pilier). */
export const STAIR_STYLE = new Map<number, PassageStyle>(FLIGHTS.flatMap((f) => f.steps.map((s) => [s.id, f.style] as const)));

type P3 = [number, number, number];
const polarP = (thDeg: number, r: number, y: number): P3 => [Math.sin(deg(thDeg)) * r, y, Math.cos(deg(thDeg)) * r];
const lerpSpiral = (a: P3, b: P3, f: number): P3 => {
  const tA = Math.atan2(a[0], a[2]), tB = Math.atan2(b[0], b[2]);
  let d = tB - tA;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  const rA = Math.hypot(a[0], a[2]), rB = Math.hypot(b[0], b[2]);
  const th = tA + d * f, r = rA + (rB - rA) * f;
  return [Math.sin(th) * r, a[1] + (b[1] - a[1]) * f, Math.cos(th) * r];
};

const edgeAt = (f: Flight, th: number) => edgeRadius(f.k, th) * 1.03 + 0.75;

/** Palier collé à la falaise, entre la dernière case d'escalier et la terrasse du haut (dessus de la marche). */
function landingOf(f: Flight): P3 {
  const th2 = thetaOf(f.steps[1].pos), thH = thetaOf(f.high.pos);
  let dir = thH - th2;
  dir = ((dir + 540) % 360) - 180;
  const sgn = Math.sign(dir) || 1;
  const th = th2 + sgn * 6;
  return polarP(th, edgeAt(f, th), TIERS[f.k]!.y - 0.05);
}

// Calculé à la première utilisation (Island et Passages s'importent mutuellement).
let landings: Map<string, THREE.Vector3> | null = null;
/** Point de passage du pion entre la dernière marche et la terrasse du haut (dans les deux sens). */
export function climbVia(from: number, to: number) {
  landings ??= new Map(FLIGHTS.flatMap((f) => {
    const v = new THREE.Vector3(...landingOf(f));
    return [[`${f.steps[1].id}>${f.high.id}`, v], [`${f.high.id}>${f.steps[1].id}`, v]] as [string, THREE.Vector3][];
  }));
  return landings.get(`${from}>${to}`) ?? null;
}

/**
 * Points de l'escalier : terrasse du bas → deux cases d'escalier → palier collé
 * à la falaise, chacun avec son axe de marche (pour les cordes). Seul le palier
 * est une marche ajoutée : les cases reposent sur leurs propres piliers ronds.
 */
function staircase(f: Flight): { pos: P3; rot: number; side: P3; landing: boolean }[] {
  const chain: P3[] = [f.low.pos as unknown as P3, f.steps[0].pos as unknown as P3, f.steps[1].pos as unknown as P3, landingOf(f)];
  return chain.slice(1).map((p, i) => {
    const prev = chain[i]!;
    const tx = p[0] - prev[0], tz = p[2] - prev[2];
    const tl = Math.hypot(tx, tz) || 1;
    return { pos: p, rot: Math.atan2(tx, tz), side: [-tz / tl, 0, tx / tl] as P3, landing: i === 2 };
  });
}

let stoneTex: THREE.Texture | null = null;
const stone = () => (stoneTex ??= makeStone());

/** Matériau du pilier d'une case d'escalier, selon le style de sa montée. */
export function StairPillarMat({ style }: { style: PassageStyle }) {
  if (style === 'lave') return <meshStandardMaterial color="#3b302c" roughness={1} flatShading />;
  if (style === 'bois') return <meshStandardMaterial color="#8a5a2b" roughness={0.9} />;
  if (style === 'temple') return <meshStandardMaterial map={stone()} color="#efe3c4" roughness={0.95} />;
  return <meshStandardMaterial map={stone()} color="#b9d6a4" roughness={0.95} />;
}

function Filler({ style, pos, rot, side, ground }: { style: PassageStyle; pos: [number, number, number]; rot: number; side: P3; ground: number }) {
  const [x, y, z] = pos;
  const h = Math.max(0.3, y - ground);
  if (style === 'lave') {
    // Cailloux qui dépassent de la coulée.
    return (
      <mesh position={[x, (ground + y) / 2 - 0.1, z]} rotation={[0.3, rot * 3, 0.2]} scale={[0.75, Math.max(0.45, (y - ground) / 2 + 0.1), 0.75]} castShadow receiveShadow>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#2f2725" roughness={1} flatShading />
      </mesh>
    );
  }
  if (style === 'bois') {
    return (
      <group>
        <mesh position={[x, y - 0.12, z]} castShadow receiveShadow><cylinderGeometry args={[0.95, 0.95, 0.16, 20]} /><meshStandardMaterial color="#a8743f" /></mesh>
        <mesh position={[x, ground + (h - 0.2) / 2, z]} castShadow><cylinderGeometry args={[0.18, 0.22, h - 0.2, 8]} /><meshStandardMaterial color="#6e4a2a" /></mesh>
        {[-0.95, 0.95].map((k) => (
          <mesh key={k} position={[x + side[0] * k, ground + (h + 1) / 2, z + side[2] * k]} castShadow><cylinderGeometry args={[0.07, 0.09, h + 1, 6]} /><meshStandardMaterial color="#6e4a2a" /></mesh>
        ))}
      </group>
    );
  }
  return (
    <mesh position={[x, ground + (h - 0.12) / 2, z]} castShadow receiveShadow>
      <cylinderGeometry args={[0.95, 1.0, h - 0.12, 28]} />
      <StairPillarMat style={style} />
    </mesh>
  );
}

/** Torche de temple : flamme qui vacille. */
function Torch({ x, y, z }: { x: number; y: number; z: number }) {
  const flame = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!flame.current || reduceMotion) return;
    const t = clock.getElapsedTime() * 9 + x;
    flame.current.scale.set(1, 1 + Math.sin(t) * 0.18 + Math.sin(t * 2.3) * 0.08, 1);
  });
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, 0.9, 0]} castShadow><cylinderGeometry args={[0.09, 0.12, 1.8, 6]} /><meshStandardMaterial color="#5a3a1e" /></mesh>
      <mesh position={[0, 1.85, 0]}><cylinderGeometry args={[0.22, 0.12, 0.25, 8]} /><meshStandardMaterial color="#3d3d3d" metalness={0.5} /></mesh>
      <mesh ref={flame} position={[0, 2.2, 0]}><coneGeometry args={[0.2, 0.6, 8]} /><meshStandardMaterial color="#ffb347" emissive="#ff7a00" emissiveIntensity={2} /></mesh>
    </group>
  );
}

function lavaTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#ffcf3a'); grad.addColorStop(0.5, '#ff6a00'); grad.addColorStop(1, '#ffcf3a');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = i % 2 ? 'rgba(120,20,0,.55)' : 'rgba(255,240,150,.6)';
    g.beginPath(); g.ellipse((i * 47) % 128, (i * 29) % 128, 10 + (i % 5) * 4, 3 + (i % 3), 0.2, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Coulée de lave : chute le long de la falaise du volcan, puis nappe sous les cailloux. */
function LavaFlow({ f }: { f: Flight }) {
  const tex = useMemo(() => { const t = lavaTexture(); t.repeat.set(1, 2); return t; }, []);
  const flat = useMemo(() => { const t = lavaTexture(); t.repeat.set(2, 1); return t; }, []);
  useFrame((_, dt) => { if (!reduceMotion) { tex.offset.y += dt * 0.5; flat.offset.y -= dt * 0.25; } });
  const th0 = thetaOf(f.steps[0].pos), th1 = thetaOf(f.steps[1].pos);
  const mid = (th0 + th1) / 2;
  const top = TIERS[f.k]!.y, low = TIERS[f.k - 1]!.y;
  const edge = edgeRadius(f.k, mid);
  const r0 = edge + 0.45, r1 = Math.hypot(f.low.pos[0], f.low.pos[2]) - 0.75;
  const width = ((Math.abs(th1 - th0) + 16) * Math.PI / 180) * ((r0 + r1) / 2);
  const [fx, fz] = [Math.sin(deg(mid)) * (edge + 0.62), Math.cos(deg(mid)) * (edge + 0.62)];
  const [px, pz] = [Math.sin(deg(mid)) * ((r0 + r1) / 2), Math.cos(deg(mid)) * ((r0 + r1) / 2)];
  return (
    <group>
      <mesh position={[fx, (top + low) / 2, fz]} rotation={[0, deg(mid), 0]}>
        <planeGeometry args={[2.2, top - low + 0.2]} />
        <meshStandardMaterial map={tex} emissive="#ff4500" emissiveMap={tex} emissiveIntensity={1.1} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[px, low + 0.07, pz]} rotation={[-Math.PI / 2, 0, deg(mid)]}>
        <planeGeometry args={[width, r1 - r0]} />
        <meshStandardMaterial map={flat} emissive="#ff4500" emissiveMap={flat} emissiveIntensity={1} />
      </mesh>
      <pointLight position={[px, low + 1.5, pz]} color="#ff6a00" intensity={18} distance={8} />
    </group>
  );
}

/** Garde-corps de corde de part et d'autre des marches de bois. */
function Ropes({ steps }: { steps: { pos: P3; side: P3 }[] }) {
  const curves = useMemo(() => [-1.05, 1.05].map((k) => steps.length > 1
    ? new THREE.CatmullRomCurve3(steps.map((s) => new THREE.Vector3(s.pos[0] + s.side[0] * k, s.pos[1] + 0.85, s.pos[2] + s.side[2] * k)))
    : null), [steps]);
  return (
    <>
      {curves.map((c, i) => c && (
        <mesh key={i}>
          <tubeGeometry args={[c, 30, 0.045, 5, false]} />
          <meshStandardMaterial color="#d9b77a" />
        </mesh>
      ))}
    </>
  );
}

export function Passages() {
  return (
    <group>
      {FLIGHTS.map((f, i) => {
        const ground = TIERS[f.k - 1]!.y;
        const th0 = thetaOf(f.steps[0].pos), th1 = thetaOf(f.steps[1].pos);
        const r = Math.hypot(f.steps[0].pos[0], f.steps[0].pos[2]);
        const side = (th: number, rr = r) => [Math.sin(deg(th)) * rr, ground, Math.cos(deg(th)) * rr] as const;
        const steps = staircase(f);
        return (
          <group key={i}>
            {steps.filter((p) => p.landing).map((p, j) => <Filler key={j} style={f.style} pos={p.pos} rot={p.rot} side={p.side} ground={ground} />)}
            {/* Pas sur la terrasse du haut : du palier jusqu'à la première case de l'étage. */}
            {[1 / 3, 2 / 3].map((k) => {
              const q = lerpSpiral(landingOf(f), f.high.pos as unknown as P3, k);
              return (
                <mesh key={`pas${k}`} position={[q[0], TIERS[f.k]!.y + 0.05, q[2]]} receiveShadow castShadow>
                  <cylinderGeometry args={[0.55, 0.6, 0.12, 16]} />
                  <StairPillarMat style={f.style} />
                </mesh>
              );
            })}
            {f.style === 'cascade' && (
              <Waterfall theta={th0 - 7} r={edgeRadius(f.k, th0 - 7) + 0.6} from={TIERS[f.k]!.y + 0.05} to={ground + 0.05} width={2.2} />
            )}
            {f.style === 'temple' && [th0 - 5, th1 + 5].map((th) => {
              const [x, y, z] = side(th);
              return <Torch key={th} x={x} y={y} z={z} />;
            })}
            {f.style === 'temple' && [th0 - 5, th1 + 5].map((th) => {
              const [x, y, z] = side(th, r + 1.2);
              return (
                <mesh key={`c${th}`} position={[x, y + 1.4, z]} castShadow>
                  <cylinderGeometry args={[0.32, 0.38, 2.8, 10]} />
                  <meshStandardMaterial color="#e3d8bf" roughness={1} flatShading />
                </mesh>
              );
            })}
            {f.style === 'lave' && <LavaFlow f={f} />}
            {f.style === 'bois' && <Ropes steps={steps} />}
          </group>
        );
      })}
    </group>
  );
}
