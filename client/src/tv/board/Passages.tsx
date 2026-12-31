import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BOARD, TIERS, type Tile } from '@wii-cuite/shared';
import { Waterfall, edgeRadius, reduceMotion } from './Island.tsx';
import { makeSand, makeStone } from '../textures.ts';

/**
 * Passages d'un étage à l'autre : chaque montée a son style. Deux cases
 * d'escalier sont posées hors de la falaise, à un et deux tiers de la hauteur,
 * puis une vraie case au bord de la terrasse du haut.
 *
 * 1. Plage → jungle : château de sable géant (tours moulées au seau, drapeaux, pelle et seau).
 * 2. Jungle → ruines : grand escalier de temple, colonnes et braseros.
 * 3. Ruines → volcan : cailloux dans une coulée de lave qui tombe du haut.
 * 4. Volcan → sommet : échafaudage de bois, demi-marches et cordes.
 */
export type PassageStyle = 'sable' | 'temple' | 'lave' | 'bois';
const STYLES: PassageStyle[] = ['sable', 'temple', 'lave', 'bois'];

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
    out.push({ style: STYLES[out.length] ?? 'sable', low: BOARD.tiles[t.prev[0]!]!, steps: [t, b], high: BOARD.tiles[b.next[0]!]!, k });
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

interface StepPoint { pos: P3; side: P3; half: boolean }

/**
 * Marches de l'échafaudage : les cases de la montée et une demi-marche au
 * milieu de chaque saut (jamais dans la falaise ni sur une case), dans l'ordre.
 */
function staircase(f: Flight): StepPoint[] {
  const chain: P3[] = [f.low, f.steps[0], f.steps[1], f.high].map((t) => t.pos as unknown as P3);
  const out: StepPoint[] = [];
  const push = (p: P3, q: P3, half: boolean) => {
    const tx = q[0] - p[0], tz = q[2] - p[2];
    const tl = Math.hypot(tx, tz) || 1;
    out.push({ pos: p, side: [-tz / tl, 0, tx / tl], half });
  };
  for (let i = 0; i < chain.length - 1; i++) {
    const a = chain[i]!, b = chain[i + 1]!;
    if (i > 0) push(a, b, false);
    if (i === 2) break; // Les cordes s'arrêtent à la dernière marche, contre la falaise.
    const p = lerpSpiral(a, b, 0.5);
    p[1] = a[1] + (b[1] - a[1]) * 0.5;
    const inCliff = Math.hypot(p[0], p[2]) < edgeAt(f, thetaOf(p)) - 0.05;
    const onTile = BOARD.tiles.some((t) => Math.hypot(t.pos[0] - p[0], t.pos[2] - p[2]) < 1.0 && Math.abs(t.pos[1] - p[1]) < 1.6);
    if (!inCliff && !onTile && b[1] - a[1] > 0.3) push(p, lerpSpiral(a, b, 0.51), true);
  }
  return out;
}

/**
 * Place pour un décor à côté de l'escalier, sur la terrasse du bas : hors de la
 * falaise et à bonne distance de toutes les cases.
 */
function spotNear(f: Flight, th: number, dir: number, r: number): P3 | null {
  const ground = TIERS[f.k - 1]!.y;
  for (let k = 0; k < 18; k++) {
    for (const rr of [r, r + 0.9, r + 1.8, r + 2.7, r + 3.3]) {
      const t = th + dir * k;
      if (rr < edgeAt(f, t) + 0.3 || rr > edgeRadius(f.k - 1, t) - 0.6) continue;
      const p = polarP(t, rr, ground);
      if (BOARD.tiles.every((u) => Math.hypot(u.pos[0] - p[0], u.pos[2] - p[2]) > 1.95 || u.pos[1] > ground + 2.5)) return p;
    }
  }
  return null;
}

let stoneTex: THREE.Texture | null = null;
const stone = () => (stoneTex ??= makeStone());

/** Matériau du pilier d'une case d'escalier, selon le style de sa montée. */
export function StairPillarMat({ style }: { style: PassageStyle }) {
  if (style === 'lave') return <meshStandardMaterial color="#3b302c" roughness={1} flatShading />;
  if (style === 'bois') return <meshStandardMaterial color="#8a5a2b" roughness={0.9} />;
  if (style === 'temple') return <meshStandardMaterial map={stone()} color="#efe3c4" roughness={0.95} />;
  if (style === 'sable') return <meshStandardMaterial map={sand()} color={SAND} roughness={1} />;
  return <meshStandardMaterial map={stone()} color="#efe3c4" roughness={0.95} />;
}

let sandTex: THREE.Texture | null = null;
const sand = () => (sandTex ??= (() => { const t = makeSand(); t.repeat.set(1, 1); return t; })());
const SAND = '#f0cf86';

/**
 * Tour de château de sable sous une case : des seaux de sable démoulés empilés
 * (chacun plus large en bas), des créneaux sous la case et un petit drapeau.
 */
export function SandTower({ height, flag }: { height: number; flag: string }) {
  const n = Math.max(1, Math.round(height / 1.1));
  const h = height / n;
  return (
    <group>
      {Array.from({ length: n }, (_, i) => {
        const w = 1.0 + (n - 1 - i) * 0.12;
        return (
          <group key={i} position={[0, -height + h * (i + 0.5), 0]}>
            <mesh castShadow receiveShadow>
              <cylinderGeometry args={[w * 0.86, w * 1.04, h, 14]} />
              <meshStandardMaterial map={sand()} color={SAND} roughness={1} />
            </mesh>
            {/* Bourrelet du bord du seau. */}
            <mesh position={[0, h / 2 - 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <torusGeometry args={[w * 0.87, 0.06, 6, 18]} />
              <meshStandardMaterial map={sand()} color="#e4bd6c" roughness={1} />
            </mesh>
          </group>
        );
      })}
      {/* Créneaux tout autour, sous le bord de la case. */}
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return (
          <mesh key={`c${i}`} position={[Math.sin(a) * 1.02, -0.02, Math.cos(a) * 1.02]} rotation={[0, a, 0]} castShadow>
            <boxGeometry args={[0.32, 0.36, 0.22]} />
            <meshStandardMaterial map={sand()} color={SAND} roughness={1} />
          </mesh>
        );
      })}
      <group position={[0.75, 0, -0.75]}>
        <mesh position={[0, 0.7, 0]}><cylinderGeometry args={[0.025, 0.025, 1.4, 5]} /><meshStandardMaterial color="#8a6a44" /></mesh>
        <mesh position={[0.22, 1.22, 0]}><planeGeometry args={[0.44, 0.3]} /><meshStandardMaterial color={flag} side={THREE.DoubleSide} /></mesh>
      </group>
    </group>
  );
}

/** Pelle et seau de plage géants plantés à côté du château. */
function BeachToys({ spade, bucket }: { spade: P3 | null; bucket: P3 | null }) {
  return (
    <>
      {spade && (
        <group position={spade} rotation={[0.15, spade[0], -0.18]}>
          <mesh position={[0, 1.4, 0]} castShadow><cylinderGeometry args={[0.08, 0.08, 2.2, 8]} /><meshStandardMaterial color="#ffd23f" /></mesh>
          <mesh position={[0, 2.55, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.09, 0.09, 0.55, 8]} /><meshStandardMaterial color="#ffd23f" /></mesh>
          <mesh position={[0, 0.2, 0]} castShadow><boxGeometry args={[0.75, 0.9, 0.08]} /><meshStandardMaterial color="#1fa4e0" /></mesh>
        </group>
      )}
      {bucket && (
        <group position={bucket}>
          <mesh position={[0, 0.45, 0]} castShadow receiveShadow><cylinderGeometry args={[0.7, 0.52, 0.9, 16, 1, true]} /><meshStandardMaterial color="#ff4d6d" side={THREE.DoubleSide} /></mesh>
          <mesh position={[0, 0.02, 0]}><cylinderGeometry args={[0.52, 0.52, 0.04, 16]} /><meshStandardMaterial color="#e23b5a" /></mesh>
          <mesh position={[0, 0.85, 0]}><cylinderGeometry args={[0.66, 0.66, 0.04, 16]} /><meshStandardMaterial map={sand()} color={SAND} /></mesh>
          <mesh position={[0, 0.9, 0]} rotation={[0, 0, 0]}><torusGeometry args={[0.66, 0.035, 6, 20, Math.PI]} /><meshStandardMaterial color="#ffd23f" /></mesh>
        </group>
      )}
    </>
  );
}

/** Coquillages et étoiles de mer au pied du château. */
function Shells({ around }: { around: P3[] }) {
  return (
    <>
      {around.flatMap((p, i) => [0, 1, 2].map((j) => {
        const a = i * 2.1 + j * 2.4;
        const r = 1.35 + (j % 2) * 0.3;
        return (
          <mesh key={`${i}-${j}`} position={[p[0] + Math.sin(a) * r, p[1] + 0.06, p[2] + Math.cos(a) * r]} rotation={[-Math.PI / 2, 0, a]} scale={[1, 1, 0.5]}>
            <circleGeometry args={[0.16, j === 1 ? 5 : 9]} />
            <meshStandardMaterial color={j === 1 ? '#ff8a65' : '#fff3e0'} side={THREE.DoubleSide} />
          </mesh>
        );
      }))}
    </>
  );
}

/** Demi-marche de l'échafaudage : une planche sur deux poteaux. */
function Plank({ pos, side, ground }: { pos: P3; side: P3; ground: number }) {
  const [x, y, z] = pos;
  const h = Math.max(0.3, y - ground);
  const rot = Math.atan2(side[0], side[2]);
  return (
    <group>
      <mesh position={[x, y - 0.12, z]} rotation={[0, rot, 0]} castShadow receiveShadow><boxGeometry args={[0.7, 0.14, 1.5]} /><meshStandardMaterial color="#a8743f" /></mesh>
      {[-0.7, 0.7].map((k) => (
        <mesh key={k} position={[x + side[0] * k, ground + (h + 1) / 2, z + side[2] * k]} castShadow><cylinderGeometry args={[0.07, 0.09, h + 1, 6]} /><meshStandardMaterial color="#6e4a2a" /></mesh>
      ))}
    </group>
  );
}

/** Colonne de temple surmontée d'un brasero. */
function Column({ p }: { p: P3 }) {
  const flame = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!flame.current || reduceMotion) return;
    const t = clock.getElapsedTime() * 9 + p[0];
    flame.current.scale.set(1, 1 + Math.sin(t) * 0.18 + Math.sin(t * 2.3) * 0.08, 1);
  });
  return (
    <group position={p}>
      <mesh position={[0, 0.15, 0]} castShadow receiveShadow><boxGeometry args={[1.0, 0.3, 1.0]} /><meshStandardMaterial color="#d8ccb0" roughness={1} /></mesh>
      <mesh position={[0, 1.6, 0]} castShadow><cylinderGeometry args={[0.3, 0.36, 2.6, 10]} /><meshStandardMaterial color="#e3d8bf" roughness={1} flatShading /></mesh>
      <mesh position={[0, 3.0, 0]} castShadow><cylinderGeometry args={[0.45, 0.3, 0.3, 10]} /><meshStandardMaterial color="#3d3d3d" metalness={0.5} /></mesh>
      <mesh ref={flame} position={[0, 3.45, 0]}><coneGeometry args={[0.3, 0.7, 8]} /><meshStandardMaterial color="#ffb347" emissive="#ff7a00" emissiveIntensity={2} /></mesh>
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

/** Angle de la coulée : entre les deux marches, côté marche du bas (la case du haut reste à l'écart). */
export const lavaTheta = () => {
  const f = FLIGHTS.find((x) => x.style === 'lave')!;
  const th0 = thetaOf(f.steps[0].pos), th1 = thetaOf(f.steps[1].pos);
  return th0 + (th1 - th0) * 0.25;
};

/** Ruban continu qui suit un profil (rayon, hauteur, largeur) : aucune couture entre plat et chute. */
function ribbon(theta: number, profile: [number, number, number][], extra: number, lift: number) {
  const curve = new THREE.CatmullRomCurve3(profile.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');
  const N = 90, len = curve.getLength(), sn = Math.sin(deg(theta)), cs = Math.cos(deg(theta));
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, p = curve.getPoint(u), t = curve.getTangent(u);
    const at = u * (profile.length - 1), j = Math.min(profile.length - 2, Math.floor(at));
    const w = (THREE.MathUtils.lerp(profile[j]![2], profile[j + 1]![2], at - j) + extra) / 2;
    // Décalé vers l'extérieur du relief (perpendiculaire à la pente).
    const r = p.x - t.y * lift, y = p.y + t.x * lift;
    for (const d of [-1, 1]) {
      const side = d * (w + Math.sin(i * 0.45 + d * 1.3) * 0.07 + Math.sin(i * 0.21 + d) * 0.06);
      pos.push(sn * r + cs * side, y, cs * r - sn * side);
      uv.push(d < 0 ? 0 : 1, 1 - (u * len) / 2.6);
    }
    if (i < N) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Flaque au bord irrégulier. */
function puddle(halfW: number, halfD: number, grow: number) {
  const s = new THREE.Shape();
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2, k = 1 + 0.06 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 5);
    // Entre l'ellipse et le rectangle arrondi.
    const c = Math.cos(a), n = Math.sin(a);
    const x = Math.sign(c) * Math.abs(c) ** 0.7 * halfW * k + Math.sign(c) * grow, y = Math.sign(n) * Math.abs(n) ** 0.7 * halfD * k + Math.sign(n) * grow;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  return new THREE.ShapeGeometry(s);
}

/**
 * Coulée de lave : elle déborde du sommet, traverse la terrasse du volcan (à
 * l'écart des cases), passe le bord et tombe dans une flaque sous les cailloux
 * de l'escalier. Un seul ruban de haut en bas, avec une croûte sombre autour.
 */
function LavaFlow({ f }: { f: Flight }) {
  const tex = useMemo(lavaTexture, []);
  const flat = useMemo(() => { const t = lavaTexture(); t.repeat.set(0.4, 0.4); return t; }, []);
  useFrame((_, dt) => { if (!reduceMotion) { tex.offset.y += dt * 0.3; flat.offset.y += dt * 0.06; } });
  const g = useMemo(() => {
    const th0 = thetaOf(f.steps[0].pos), th1 = thetaOf(f.steps[1].pos), mid = (th0 + th1) / 2, fall = lavaTheta();
    const high = TIERS[f.k + 1]!.y, top = TIERS[f.k]!.y, low = TIERS[f.k - 1]!.y;
    const e0 = edgeRadius(f.k + 1, fall), e1 = edgeRadius(f.k, fall);
    const r0 = e1 + 0.45, r1 = Math.hypot(f.low.pos[0], f.low.pos[2]) - 0.75;
    const width = ((Math.abs(th1 - th0) + 16) * Math.PI / 180) * ((r0 + r1) / 2);
    const profile: [number, number, number][] = [
      [e0 - 0.45, high + 0.03, 0.5], [e0 - 0.05, high + 0.04, 1.2], [e0 + 0.35, high - 0.08, 1.4], [e0 + 0.56, high - 0.4, 1.4],
      [e0 + 0.58, (high + top) / 2, 1.4], [e0 + 0.62, top + 0.5, 1.45], [e0 + 0.95, top + 0.12, 1.6], [e0 + 1.6, top + 0.05, 1.55],
      [(e0 + e1) / 2 + 0.4, top + 0.05, 1.5], [e1 - 0.35, top + 0.05, 1.6], [e1 + 0.1, top + 0.04, 1.7], [e1 + 0.42, top - 0.14, 1.75], [e1 + 0.57, top - 0.5, 1.8],
      [e1 + 0.58, (top + low) / 2, 1.85], [e1 + 0.62, low + 0.55, 1.95], [e1 + 0.95, low + 0.16, 2.2], [e1 + 1.4, low + 0.06, 2.3],
    ];
    const pr = (r0 + r1) / 2;
    return {
      mid, top, low, fall, e: (e0 + e1) / 2, pr,
      lava: ribbon(fall, profile, 0, 0.06), crust: ribbon(fall, profile, 0.34, 0.03),
      pool: puddle(width / 2, (r1 - r0) / 2, 0), rim: puddle(width / 2, (r1 - r0) / 2, 0.15),
    };
  }, [f]);
  const [px, , pz] = polarP(g.mid, g.pr, 0);
  const [sx, , sz] = polarP(g.fall, g.e, 0);
  return (
    <group>
      <mesh geometry={g.crust} receiveShadow><meshStandardMaterial color="#2a1c18" roughness={1} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={g.lava}><meshStandardMaterial map={tex} emissive="#ff4500" emissiveMap={tex} emissiveIntensity={1.15} side={THREE.DoubleSide} /></mesh>
      <group position={[px, g.low, pz]} rotation={[-Math.PI / 2, 0, deg(g.mid)]}>
        <mesh geometry={g.rim} position={[0, 0, 0.045]} receiveShadow><meshStandardMaterial color="#2a1c18" roughness={1} /></mesh>
        <mesh geometry={g.pool} position={[0, 0, 0.08]}><meshStandardMaterial map={flat} emissive="#ff4500" emissiveMap={flat} emissiveIntensity={1.15} /></mesh>
      </group>
      <pointLight position={[px, g.low + 1.5, pz]} color="#ff6a00" intensity={18} distance={8} />
      <pointLight position={[sx, g.top + 1.2, sz]} color="#ff6a00" intensity={10} distance={6} />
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
  const temple = useMemo(() => new Map(FLIGHTS.filter((f) => f.style === 'temple').map((f) => {
    const th0 = thetaOf(f.steps[0].pos), th1 = thetaOf(f.steps[1].pos);
    const r = Math.hypot(f.steps[0].pos[0], f.steps[0].pos[2]);
    return [f, [spotNear(f, th0 - 5, -1, r), spotNear(f, th1 + 5, 1, r)].filter((p): p is P3 => !!p)] as const;
  })), []);
  const beach = useMemo(() => new Map(FLIGHTS.filter((f) => f.style === 'sable').map((f) => {
    const th1 = thetaOf(f.steps[1].pos);
    const r = Math.hypot(f.steps[1].pos[0], f.steps[1].pos[2]);
    return [f, [spotNear(f, th1 + 7, 1, r + 0.9), spotNear(f, th1 + 13, 1, r + 0.4)] as [P3 | null, P3 | null]] as const;
  })), []);
  return (
    <group>
      {FLIGHTS.map((f, i) => {
        const ground = TIERS[f.k - 1]!.y;
        const th0 = thetaOf(f.steps[0].pos);
        return (
          <group key={i}>
            {f.style === 'sable' && (
              <>
                <Waterfall theta={th0 - 7} r={edgeRadius(f.k, th0 - 7) + 0.6} from={TIERS[f.k]!.y + 0.05} to={ground + 0.05} width={2.2} />
                <BeachToys spade={beach.get(f)![0]} bucket={beach.get(f)![1]} />
                <Shells around={f.steps.map((t) => [t.pos[0], ground, t.pos[2]] as P3)} />
              </>
            )}
            {f.style === 'temple' && temple.get(f)!.map((p, j) => <Column key={j} p={p} />)}
            {f.style === 'lave' && <LavaFlow f={f} />}
            {f.style === 'bois' && <Scaffold f={f} ground={ground} />}
          </group>
        );
      })}
    </group>
  );
}

function Scaffold({ f, ground }: { f: Flight; ground: number }) {
  const steps = useMemo(() => staircase(f), [f]);
  return (
    <>
      {steps.filter((s) => s.half).map((s, j) => <Plank key={j} pos={s.pos} side={s.side} ground={ground} />)}
      <Ropes steps={steps} />
    </>
  );
}
