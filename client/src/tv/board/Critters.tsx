import { useMemo, useRef, useState, type ComponentType, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BOARD, TIERS, type Zone } from '@wii-cuite/shared';
import { Avatar3D } from '../../common/avatar3d/Avatar3D.tsx';
import { Box, Cone, Cyl, G, Hemi, Ring, Sph, type V3 } from '../../common/avatar3d/parts.tsx';
import { RAVINE, edgeRadius, reduceMotion, thetaOf } from './Island.tsx';
import { obstacles } from './Props.tsx';
import type { Live } from './BoardScene.tsx';

/**
 * Passages surprise : de temps en temps, un animal traverse le décor près du
 * joueur actif, un seul à la fois (fluidité). Purement décoratif et local au
 * grand écran : rien ne passe par le réseau et le jeu n'attend jamais un animal.
 */
type Terrain = 'sol' | 'vol' | 'mur' | 'mer';
interface Motion { t: number; p: number; stopped: boolean; mock: boolean }
type Body = ComponentType<{ m: MutableRefObject<Motion> }>;
interface Species { zones: Zone[]; terrain: Terrain; speed: number; scale: number; stop?: number; Body: Body }
export interface Run { id: CritterId; tier: number; theta: number; dir: 1 | -1; r: number; half: number; mock: boolean; key: number }

const ref3 = () => useRef<THREE.Group>(null);

function Eyes({ y, z, x = 0.1, s = 0.07 }: { y: number; z: number; x?: number; s?: number }) {
  return <>{[-1, 1].map((d) => <G key={d} p={[d * x, y, z]}><Sph s={s} c="#ffffff" /><Sph p={[0, 0, s * 0.75]} s={s * 0.5} c="#111111" /></G>)}</>;
}

/** Quatre pattes qui trottent. */
function Legs({ m, x, z, h, w, c, rate = 11 }: { m: MutableRefObject<Motion>; x: number; z: number; h: number; w: number; c: string; rate?: number }) {
  const g = ref3();
  useFrame(() => {
    g.current?.children.forEach((l, i) => { l.rotation.x = m.current.stopped ? 0 : Math.sin(m.current.t * rate + (i % 3 ? Math.PI : 0)) * 0.55; });
  });
  return <group ref={g}>{[[-x, z], [x, z], [-x, -z], [x, -z]].map(([a, b], i) => <G key={i} p={[a!, h, b!]}><Cyl p={[0, -h / 2, 0]} s={[w, h, w]} c={c} /></G>)}</group>;
}

// ─── Plage ────────────────────────────────────────────────────────────────

/** Crabe voleur : il file de côté en brandissant une tong. */
function CrabeTong({ m }: { m: MutableRefObject<Motion> }) {
  const g = ref3(), shoe = ref3();
  useFrame(() => {
    const t = m.current.t;
    if (g.current) { g.current.position.y = Math.abs(Math.sin(t * 16)) * 0.08; g.current.rotation.z = Math.sin(t * 16) * 0.07; }
    if (shoe.current) shoe.current.rotation.z = Math.sin(t * 7) * 0.3;
  });
  return (
    // Un crabe avance de côté : le corps est tourné d'un quart de tour.
    <G r={[0, Math.PI / 2, 0]}><G gref={g}>
      <Sph p={[0, 0.38, 0]} s={[0.55, 0.32, 0.42]} c="#e63e2c" shadow />
      {[-1, 1].map((d) => [-0.2, 0, 0.2].map((z) => <Cyl key={`${d}${z}`} p={[d * 0.55, 0.18, z]} r={[0, 0, d * 0.7]} s={[0.04, 0.45, 0.04]} c="#c4301f" />))}
      {[-1, 1].map((d) => <G key={d}><Cyl p={[d * 0.45, 0.8, 0.15]} r={[0, 0, d * -0.2]} s={[0.06, 0.6, 0.06]} c="#e63e2c" /><Sph p={[d * 0.38, 1.1, 0.15]} s={[0.17, 0.2, 0.12]} c="#ff5a3c" /></G>)}
      <Eyes y={0.75} z={0.25} x={0.14} s={0.09} />
      <G p={[0, 1.3, 0.15]} gref={shoe}>
        <Box s={[0.95, 0.09, 0.36]} c="#2a9df4" shadow />
        <Box p={[0, 0.06, 0]} s={[0.85, 0.04, 0.3]} c="#ffe14d" />
        <Box p={[0.12, 0.16, 0.08]} r={[0, 0.5, 0]} s={[0.4, 0.05, 0.05]} c="#ff4fa0" />
        <Box p={[0.12, 0.16, -0.08]} r={[0, -0.5, 0]} s={[0.4, 0.05, 0.05]} c="#ff4fa0" />
      </G>
    </G></G>
  );
}

/** Mouette qui file avec une barquette de frites. */
function MouetteFrite({ m }: { m: MutableRefObject<Motion> }) {
  const a = ref3(), b = ref3(), g = ref3();
  useFrame(() => {
    const t = m.current.t, f = Math.sin(t * 11) * 0.6;
    if (a.current) a.current.rotation.z = f;
    if (b.current) b.current.rotation.z = -f;
    if (g.current) g.current.position.y = Math.sin(t * 2.5) * 0.25;
  });
  return (
    <G gref={g}>
      <Sph s={[0.34, 0.32, 0.65]} c="#ffffff" shadow />
      <Sph p={[0, 0.3, 0.55]} s={0.27} c="#ffffff" />
      <Cone p={[0, 0.25, 0.9]} r={[Math.PI / 2, 0, 0]} s={[0.1, 0.35, 0.1]} c="#ff9f1c" />
      <Eyes y={0.38} z={0.75} x={0.13} />
      <Box p={[0, 0.05, -0.7]} s={[0.35, 0.06, 0.35]} c="#dfe6e9" />
      <G gref={a} p={[0.25, 0.1, 0]}><Box p={[0.6, 0, 0]} s={[1.2, 0.07, 0.42]} c="#cfd8dc" shadow /></G>
      <G gref={b} p={[-0.25, 0.1, 0]}><Box p={[-0.6, 0, 0]} s={[1.2, 0.07, 0.42]} c="#cfd8dc" shadow /></G>
      <G p={[0, -0.55, 0.15]}>
        <Box s={[0.42, 0.34, 0.24]} c="#e63e2c" />
        {[-0.15, -0.05, 0.06, 0.15].map((x, i) => <Box key={x} p={[x, 0.26, (i % 2) * 0.1 - 0.05]} r={[0, 0, -x]} s={[0.06, 0.4, 0.06]} c="#ffd23f" />)}
      </G>
    </G>
  );
}

// ─── Jungle ───────────────────────────────────────────────────────────────

/** Singe : il s'arrête, vise la caméra avec sa banane, puis repart l'air de rien. */
function Singe({ m }: { m: MutableRefObject<Motion> }) {
  const g = ref3(), arm = ref3(), ban = ref3();
  const since = useRef(0);
  useFrame((_, dt) => {
    const { t, stopped, mock } = m.current;
    since.current = stopped ? since.current + dt : 0;
    const s = since.current;
    if (g.current) { g.current.position.y = stopped ? 0 : Math.abs(Math.sin(t * 9)) * 0.25; g.current.rotation.z = stopped ? Math.sin(t * 5) * 0.08 : Math.sin(t * 9) * 0.12; }
    // Armé puis lancé.
    if (arm.current) arm.current.rotation.x = mock ? -2.6 + Math.sin(t * 14) * 0.4 : stopped ? (s < 0.8 ? -3 * (s / 0.8) : Math.max(-3, -3 + (s - 0.8) * 14 > -0.6 ? -0.6 : -3 + (s - 0.8) * 14)) : Math.sin(t * 9) * 0.5;
    if (ban.current) {
      const f = Math.max(0, s - 0.9);
      ban.current.visible = !mock && (m.current.p < 0.5 || (stopped && f < 1.3));
      ban.current.position.set(0.42, 1.0 + (s > 0 ? Math.min(1, s / 0.8) * 0.7 : 0) + f * 5 - f * f * 5, 0.15 + f * 6);
      ban.current.rotation.x = f * 14;
    }
  });
  return (
    <G gref={g}>
      <Sph p={[0, 0.72, 0]} s={[0.36, 0.45, 0.3]} c="#8a5a33" shadow />
      <Sph p={[0, 0.7, 0.14]} s={[0.24, 0.32, 0.2]} c="#e8bd8c" />
      <Sph p={[0, 1.4, 0.02]} s={0.38} c="#8a5a33" shadow />
      <Sph p={[0, 1.33, 0.2]} s={[0.28, 0.25, 0.22]} c="#e8bd8c" />
      {[-1, 1].map((d) => <Sph key={d} p={[d * 0.4, 1.42, 0]} s={[0.14, 0.16, 0.08]} c="#e8bd8c" />)}
      <Eyes y={1.45} z={0.33} x={0.11} />
      <Sph p={[0, 1.22, 0.38]} s={[0.12, 0.05, 0.04]} c="#5a2a1a" />
      {[-1, 1].map((d) => <G key={d}><Cyl p={[d * 0.18, 0.2, 0]} s={[0.1, 0.42, 0.1]} c="#8a5a33" /><Sph p={[d * 0.18, 0.05, 0.08]} s={[0.12, 0.07, 0.18]} c="#e8bd8c" /></G>)}
      <G gref={arm} p={[0.36, 0.98, 0]}><Cyl p={[0, -0.3, 0]} s={[0.08, 0.6, 0.08]} c="#8a5a33" /><Sph p={[0, -0.62, 0]} s={0.1} c="#e8bd8c" /></G>
      <Cyl p={[-0.42, 0.72, 0]} r={[0, 0, -0.35]} s={[0.08, 0.6, 0.08]} c="#8a5a33" />
      <Ring p={[0, 0.75, -0.45]} r={[0, Math.PI / 2, 0]} s={[0.3, 0.3, 0.5]} c="#6b4423" />
      <G gref={ban}><Sph p={[0, 0, 0]} s={[0.1, 0.32, 0.1]} c="#ffe14d" /><Sph p={[0, 0.32, 0]} s={0.05} c="#6b4423" /></G>
    </G>
  );
}

/** Paresseux : il traverse très, très lentement. Il a sa pancarte. */
function Paresseux({ m }: { m: MutableRefObject<Motion> }) {
  const g = ref3();
  const sign = useMemo(() => label('PRESSÉ', '#fff6d8', '#5a3a1e'), []);
  useFrame(() => { if (g.current) { g.current.rotation.z = Math.sin(m.current.t * 1.1) * 0.13; g.current.rotation.x = Math.sin(m.current.t * 0.55) * 0.05; } });
  return (
    <G gref={g}>
      <Sph p={[0, 0.6, 0]} s={[0.45, 0.55, 0.4]} c="#a08a6c" shadow />
      <Sph p={[0, 1.3, 0.08]} s={[0.36, 0.33, 0.32]} c="#a08a6c" shadow />
      <Sph p={[0, 1.28, 0.24]} s={[0.27, 0.23, 0.2]} c="#efe0c0" />
      {[-1, 1].map((d) => <G key={d}><Sph p={[d * 0.13, 1.33, 0.39]} r={[0, 0, d * -0.5]} s={[0.1, 0.06, 0.05]} c="#5a4630" /><Sph p={[d * 0.12, 1.33, 0.43]} s={[0.035, 0.018, 0.02]} c="#ffffff" /><Cyl p={[d * 0.46, 0.55, 0.15]} r={[0, 0, d * 0.2]} s={[0.1, 0.8, 0.1]} c="#8f7a5e" /><Sph p={[d * 0.22, 0.1, 0.1]} s={[0.16, 0.1, 0.22]} c="#8f7a5e" /></G>)}
      <Box p={[0, 1.22, 0.45]} s={[0.12, 0.05, 0.05]} c="#2b1d12" />
      <Cyl p={[0.55, 1.2, 0.1]} s={[0.035, 1.9, 0.035]} c="#8a5a33" />
      <sprite position={[0.55, 2.3, 0.1]} scale={[1.35, 0.5, 1]}><spriteMaterial map={sign} /></sprite>
    </G>
  );
}

// ─── Ruines ───────────────────────────────────────────────────────────────

/** Momie qui court après son rouleau de papier toilette. */
function Momie({ m }: { m: MutableRefObject<Motion> }) {
  const roll = ref3(), strip = ref3();
  useFrame(() => {
    const { t, mock } = m.current;
    if (roll.current) { roll.current.visible = !mock; roll.current.rotation.x = t * 9; roll.current.position.y = 0.42 + Math.abs(Math.sin(t * 5)) * 0.18; }
    if (strip.current) { strip.current.visible = !mock; strip.current.children.forEach((c, i) => { c.position.y = 0.1 + Math.abs(Math.sin(t * 6 - i * 0.7)) * 0.16; }); }
  });
  return (
    <G>
      <Avatar3D id="momie" anim={m.current.mock ? 'joy' : 'walk'} seed={2} />
      <G gref={roll} p={[0, 0.42, 2.7]}><Cyl r={[0, 0, Math.PI / 2]} s={[0.42, 0.55, 0.42]} c="#ffffff" shadow /><Cyl r={[0, 0, Math.PI / 2]} s={[0.16, 0.57, 0.16]} c="#b08a5a" /></G>
      <G gref={strip}>{Array.from({ length: 6 }, (_, i) => <Box key={i} p={[0, 0.1, 2.3 - i * 0.42]} r={[Math.sin(i) * 0.25, 0, 0]} s={[0.48, 0.025, 0.42]} c="#f7f7f2" />)}</G>
    </G>
  );
}

// ─── Volcan ───────────────────────────────────────────────────────────────

/** Poule en combinaison ignifugée, le croupion qui fume. */
function Poule({ m }: { m: MutableRefObject<Motion> }) {
  const g = ref3(), smoke = ref3();
  useFrame(() => {
    const t = m.current.t;
    if (g.current) { g.current.position.y = Math.abs(Math.sin(t * 13)) * 0.16; g.current.rotation.x = Math.sin(t * 13) * 0.1; }
    smoke.current?.children.forEach((c, i) => { const k = (t * 1.3 + i / 4) % 1; c.position.set(Math.sin(i * 4) * 0.15, 0.9 + k * 1.3, -0.65 - k * 0.8); c.scale.setScalar(0.1 + k * 0.22); });
  });
  return (
    <G>
      <G gref={g}>
        <Sph p={[0, 0.72, 0]} s={[0.42, 0.42, 0.55]} c="#c9d3da" k="shiny" shadow />
        <Box p={[0, 0.72, 0]} s={[0.87, 0.12, 0.6]} c="#ff7b22" />
        <Sph p={[0, 1.25, 0.35]} s={0.24} c="#ffffff" />
        <Cone p={[0, 1.22, 0.65]} r={[Math.PI / 2, 0, 0]} s={[0.08, 0.22, 0.08]} c="#ff9f1c" />
        <Eyes y={1.32} z={0.53} x={0.1} />
        <Hemi p={[0, 1.34, 0.32]} s={[0.3, 0.26, 0.3]} c="#e63e2c" shadow />
        <Cyl p={[0, 1.34, 0.36]} s={[0.36, 0.05, 0.38]} c="#e63e2c" />
        <Cone p={[0, 0.98, -0.55]} r={[-0.8, 0, 0]} s={[0.2, 0.5, 0.1]} c="#3a2a22" />
        {[-1, 1].map((d) => <Sph key={d} p={[d * 0.42, 0.75, -0.05]} s={[0.08, 0.24, 0.34]} c="#aab7bf" k="shiny" />)}
      </G>
      <Legs m={m} x={0.16} z={0.02} h={0.4} w={0.05} c="#ff9f1c" rate={13} />
      <G gref={smoke}>{[0, 1, 2, 3].map((i) => <Sph key={i} s={0.1} c="#8d8d8d" />)}</G>
    </G>
  );
}

/** Chèvre de falaise : elle marche à l'horizontale sur la paroi, sans se poser de question. */
function Chevre({ m }: { m: MutableRefObject<Motion> }) {
  const head = ref3();
  useFrame(() => { if (head.current) head.current.rotation.x = m.current.stopped ? Math.sin(m.current.t * 9) * 0.25 : Math.sin(m.current.t * 5) * 0.08; });
  return (
    <G>
      <Sph p={[0, 0.85, 0]} s={[0.36, 0.38, 0.62]} c="#fbf7ee" shadow />
      <Legs m={m} x={0.2} z={0.35} h={0.6} w={0.07} c="#e6dcc8" rate={8} />
      <G p={[0, 1.15, 0.55]} gref={head}>
        <Sph p={[0, 0.2, 0.12]} s={[0.22, 0.26, 0.32]} c="#fbf7ee" shadow />
        <Sph p={[0, 0.1, 0.38]} s={[0.13, 0.12, 0.12]} c="#e9b9a4" />
        <Eyes y={0.3} z={0.33} x={0.13} />
        <Cone p={[0, -0.18, 0.32]} r={[Math.PI, 0, 0]} s={[0.08, 0.3, 0.08]} c="#cfc3aa" />
        {[-1, 1].map((d) => <G key={d}><Cone p={[d * 0.12, 0.52, -0.02]} r={[-0.5, 0, d * -0.15]} s={[0.07, 0.42, 0.07]} c="#6b5a48" /><Sph p={[d * 0.28, 0.2, 0]} r={[0, 0, d * -0.4]} s={[0.14, 0.05, 0.08]} c="#e6dcc8" /></G>)}
      </G>
      <Sph p={[0, 1.1, -0.6]} s={[0.07, 0.16, 0.07]} c="#fbf7ee" />
    </G>
  );
}

// ─── Mer ──────────────────────────────────────────────────────────────────

/** Aileron inquiétant… porté par un canard gonflable qui finit par émerger. */
function CanardRequin({ m }: { m: MutableRefObject<Motion> }) {
  const g = ref3(), duck = ref3();
  useFrame(() => {
    const { t, p } = m.current;
    const up = THREE.MathUtils.smoothstep(p, 0.32, 0.42) * (1 - THREE.MathUtils.smoothstep(p, 0.93, 1));
    // L'eau est translucide : le canard ne se montre qu'en émergeant, pour ne pas vendre la mèche.
    if (duck.current) duck.current.visible = up > 0.03;
    if (g.current) { g.current.position.y = -1.95 + up * 1.85 + Math.sin(t * 3) * 0.06; g.current.rotation.z = Math.sin(t * 2.4) * 0.1 * up; }
  });
  return (
    <G gref={g}>
      <G gref={duck}>
      <Ring p={[0, 0.3, 0]} r={[Math.PI / 2, 0, 0]} s={[0.75, 0.95, 2.6]} c="#ffd92e" shadow />
      <Sph p={[0, 0.25, 0]} s={[0.7, 0.2, 0.9]} c="#ffd92e" />
      <Cyl p={[0, 0.8, 0.75]} s={[0.24, 0.8, 0.24]} c="#ffd92e" />
      <Sph p={[0, 1.35, 0.8]} s={0.42} c="#ffd92e" shadow />
      <Sph p={[0, 1.25, 1.22]} s={[0.24, 0.09, 0.2]} c="#ff7b22" />
      <Eyes y={1.48} z={1.1} x={0.17} s={0.1} />
        <Cyl p={[0, 0.55, -0.35]} s={[0.05, 0.8, 0.05]} c="#8a5a33" />
      </G>
      <G p={[0, 1.35, -0.55]}><Cone p={[0, 0.65, 0]} r={[-0.35, 0, 0]} s={[0.12, 1.5, 0.55]} c="#5f7384" /></G>
    </G>
  );
}

/** Baleine : elle sort, éclabousse, et replonge. */
function Baleine({ m }: { m: MutableRefObject<Motion> }) {
  const g = ref3(), jet = ref3();
  useFrame(() => {
    const { t, p } = m.current;
    const k = Math.sin(Math.min(1, p) * Math.PI);
    if (g.current) { g.current.position.y = -2.2 + k * 2; g.current.rotation.x = (p - 0.5) * 1.1; }
    if (jet.current) {
      jet.current.visible = p > 0.28 && p < 0.72;
      jet.current.children.forEach((c, i) => { const f = (t * 1.4 + i / 12) % 1; const a = i * 2.4; c.position.set(Math.cos(a) * f * 0.9, 1.5 + f * 3.4 - f * f * 2.6, 0.3 + Math.sin(a) * f * 0.9); });
    }
  });
  return (
    <G gref={g}>
      <Sph p={[0, 0.4, 0]} s={[1, 0.95, 1.7]} c="#3f7fc1" shadow />
      <Sph p={[0, 0.15, 0.2]} s={[0.92, 0.75, 1.6]} c="#d9ecf7" />
      {[-1, 1].map((d) => <G key={d}><Sph p={[d * 0.82, 0.6, 0.95]} s={0.13} c="#ffffff" /><Sph p={[d * 0.9, 0.6, 1.04]} s={0.07} c="#111111" /><Sph p={[d * 1.1, 0.1, 0.1]} r={[0, 0, d * -0.5]} s={[0.55, 0.09, 0.3]} c="#356da6" /><Sph p={[d * 0.45, 0.75, -2.05]} r={[0, d * 0.5, 0]} s={[0.55, 0.09, 0.28]} c="#356da6" /></G>)}
      <Cone p={[0, 0.5, -1.55]} r={[-Math.PI / 2 + 0.25, 0, 0]} s={[0.5, 1.2, 0.4]} c="#3f7fc1" />
      <G gref={jet}>{Array.from({ length: 12 }, (_, i) => <Sph key={i} s={0.12} c="#eaf9ff" />)}</G>
    </G>
  );
}

/** Renne du réveillon : il zigzague, s'arrête, hoquette et repart avec sa chope. */
function Renne({ m }: { m: MutableRefObject<Motion> }) {
  const g = ref3(), hic = ref3();
  const bubble = useMemo(() => label('HIC !', '#ffffff', '#c2410c'), []);
  useFrame(() => {
    const { t, stopped } = m.current;
    const hop = stopped ? Math.max(0, Math.sin(t * 6)) ** 6 : 0;
    if (g.current) { g.current.position.set(Math.sin(t * 2.2) * 0.35, hop * 0.3, 0); g.current.rotation.set(0, stopped ? 0 : Math.cos(t * 2.2) * 0.35, Math.sin(t * 2.6) * 0.16); }
    if (hic.current) hic.current.visible = stopped;
  });
  return (
    <G gref={g}>
      <Sph p={[0, 0.95, 0]} s={[0.36, 0.36, 0.62]} c="#a5673a" shadow />
      <Legs m={m} x={0.19} z={0.36} h={0.75} w={0.07} c="#8a5230" rate={7} />
      <Cyl p={[0, 1.3, 0.55]} r={[0.5, 0, 0]} s={[0.15, 0.6, 0.15]} c="#a5673a" />
      <Ring p={[0, 1.28, 0.55]} r={[2, 0, 0]} s={[0.19, 0.19, 0.8]} c="#e02b3c" />
      <Sph p={[0, 1.65, 0.78]} s={[0.25, 0.25, 0.34]} c="#a5673a" shadow />
      <Sph p={[0, 1.6, 1.12]} s={0.13} c="#ff2b2b" k="glow" />
      <Eyes y={1.78} z={0.98} x={0.12} />
      {[-1, 1].map((d) => <G key={d}><Cyl p={[d * 0.24, 2.1, 0.65]} r={[0, 0, d * -0.45]} s={[0.035, 0.6, 0.035]} c="#e8cfa0" /><Cyl p={[d * 0.36, 2.12, 0.65]} r={[0, 0, d * -1.2]} s={[0.03, 0.32, 0.03]} c="#e8cfa0" /><Sph p={[d * 0.31, 1.78, 0.68]} s={[0.15, 0.06, 0.08]} c="#8a5230" /></G>)}
      <G p={[0, 1.83, 0.66]}><Cone p={[0, 0.26, 0]} s={[0.19, 0.5, 0.19]} c="#e02b3c" /><Sph p={[0, 0.54, 0]} s={0.08} c="#ffffff" /></G>
      <Sph p={[0, 1.1, -0.62]} s={0.1} c="#ffffff" />
      {/* Tonnelet autour du cou */}
      <Cyl p={[0, 0.98, 0.78]} r={[0, 0, Math.PI / 2]} s={[0.15, 0.36, 0.15]} c="#c98a3d" />
      <G gref={hic}><sprite position={[0, 2.95, 0.6]} scale={[1.2, 0.45, 1]}><spriteMaterial map={bubble} /></sprite></G>
    </G>
  );
}

export type CritterId = 'renne' | 'crabe' | 'mouette' | 'canard' | 'baleine' | 'singe' | 'paresseux' | 'momie' | 'poule' | 'chevre';
export const CRITTERS: Record<CritterId, Species> = {
  renne: { zones: ['plage', 'jungle', 'ruines'], terrain: 'sol', speed: 2.6, scale: 1, stop: 2.4, Body: Renne },
  crabe: { zones: ['plage'], terrain: 'sol', speed: 3.4, scale: 1.15, Body: CrabeTong },
  mouette: { zones: ['plage', 'jungle'], terrain: 'vol', speed: 4.2, scale: 1.15, Body: MouetteFrite },
  canard: { zones: ['plage'], terrain: 'mer', speed: 2.2, scale: 0.95, Body: CanardRequin },
  baleine: { zones: ['plage'], terrain: 'mer', speed: 1.1, scale: 0.8, Body: Baleine },
  singe: { zones: ['jungle'], terrain: 'sol', speed: 3.2, scale: 1.1, stop: 2.6, Body: Singe },
  paresseux: { zones: ['jungle'], terrain: 'sol', speed: 0.32, scale: 1, Body: Paresseux },
  momie: { zones: ['ruines'], terrain: 'sol', speed: 3.2, scale: 0.75, Body: Momie },
  poule: { zones: ['volcan', 'sommet'], terrain: 'sol', speed: 3.4, scale: 1.1, Body: Poule },
  chevre: { zones: ['ruines', 'volcan'], terrain: 'mur', speed: 1.6, scale: 1.15, stop: 1.6, Body: Chevre },
};
/** Qui se moque quand un joueur tombe dans un piège. */
const MOCKERS: Record<Zone, CritterId> = { plage: 'mouette', jungle: 'singe', ruines: 'momie', volcan: 'poule', sommet: 'poule' };

function label(text: string, bg: string, fg: string) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = bg; g.beginPath(); g.roundRect(4, 4, 248, 88, 26); g.fill();
  g.lineWidth = 6; g.strokeStyle = fg; g.stroke();
  g.fillStyle = fg; g.font = '900 50px Nunito, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 51);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const rad = (d: number) => (d * Math.PI) / 180;
const MOCK_S = 3.2;

/** Gêne d'un point de la terrasse : décor traversé, escalier, ravin, bord. */
function cost(theta: number, r: number, tier: number, terrain: Terrain) {
  const x = Math.sin(rad(theta)) * r, z = Math.cos(rad(theta)) * r, y = TIERS[tier]!.y;
  let c = 0;
  if (terrain === 'sol') {
    if (r > edgeRadius(tier, theta) - 0.6) c += 6;
    const th = (theta + 360) % 360;
    if (tier === 1 && th > RAVINE.a - 3 && th < RAVINE.b + 3 && r > RAVINE.rIn - 0.6 && r < RAVINE.rOut + 0.6) c += 20;
    for (const o of obstacles()) if (Math.abs(o.y - y) < 1 && Math.hypot(o.x - x, o.z - z) < 0.9) c += 2;
  }
  for (const t of BOARD.tiles) {
    const d = Math.hypot(t.pos[0] - x, t.pos[2] - z);
    if (terrain === 'mur') { if (t.deck === 'escalier' && Math.abs(t.pos[1] - y) < 3 && d < 3) c += 20; }
    else if (terrain === 'mer') { if (t.deck === 'ponton' && d < 1.6) c += 20; }
    else if (d < 1.2 && Math.abs(t.pos[1] - y) < 3) c += t.pos[1] - y > 0.6 ? 6 : 0.8;
  }
  return c;
}

const onPier = (tile: number) => BOARD.tiles[tile]!.deck === 'ponton';

/** Prépare un passage autour de la case `tile` : le couloir le plus dégagé, ou rien si tout est encombré. */
export function planRun(id: CritterId, tile: number, mock = false, dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1): Run | null {
  const sp = CRITTERS[id];
  const pos = BOARD.tiles[tile]!.pos;
  let tier = 0;
  TIERS.forEach((t, i) => { if (t.y <= pos[1] + 0.1) tier = i; });
  const theta = thetaOf(pos[0], pos[2]), pr = Math.hypot(pos[0], pos[2]);
  const base = { id, tier, theta, dir, mock, key: Math.random() };
  if (mock) {
    // À côté du joueur, un peu vers la caméra.
    let best = Infinity, at = { th: theta, r: pr };
    for (const dth of [2.4, -2.4, 3, -3]) for (const dr of [0, 0.8, -0.8, 1.4]) {
      const r = Math.max(1.5, pr + dr), th = theta + ((dth / r) * 180) / Math.PI;
      const c = cost(th, r, tier, 'sol') + Math.abs(dr) * 0.1;
      if (c < best) { best = c; at = { th, r }; }
    }
    return best > 5 ? null : { ...base, theta: at.th, r: at.r, half: 0 };
  }
  // La mer ne se voit bien que depuis le ponton.
  if (tier === 4 || (sp.terrain === 'mer' && !onPier(tile))) return null;
  const inner = edgeRadius(tier + 1, theta), outer = edgeRadius(tier, theta);
  const lanes: number[] = [];
  if (sp.terrain === 'mur') lanes.push(inner + 0.5);
  else if (sp.terrain === 'vol') lanes.push(Math.min(outer, pr + 2));
  else if (sp.terrain === 'mer') lanes.push(Math.max(outer, pr) + 2);
  else for (let r = inner + 1; r < outer - 0.6; r += 0.4) lanes.push(r);
  // Le paresseux et la baleine restent au centre de l'image ; les autres la traversent.
  const reach = id === 'paresseux' ? 4.5 : id === 'baleine' ? 2.5 : 11;
  let best: Run | null = null, bestCost = Infinity;
  for (const r of lanes) {
    const half = Math.min(1.25, reach / r);
    // Devant le joueur de préférence : derrière, il cacherait l'animal.
    let c = Math.abs(r - (pr + 2)) * 0.6 + (sp.terrain === 'sol' && r < pr + 1.2 ? 9 : 0);
    if (sp.terrain !== 'vol') for (let i = 0; i <= 24; i++) c += cost(theta + ((i / 12 - 1) * half * 180) / Math.PI, r, tier, sp.terrain);
    if (c < bestCost) { bestCost = c; best = { ...base, r, half }; }
  }
  return bestCost >= 30 ? null : best;
}

export function runLength(run: Run) {
  const sp = CRITTERS[run.id];
  return run.mock ? MOCK_S : (2 * run.half * run.r) / sp.speed + (sp.stop ?? 0);
}

const _up = new THREE.Vector3(), _fw = new THREE.Vector3(), _rt = new THREE.Vector3(), _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();

/** Un passage. `at` fige l'instant (captures) ; `frozen` suit la pause de la partie. */
export function Critter({ run, onEnd, at, frozen }: { run: Run; onEnd?: () => void; at?: number; frozen?: () => boolean }) {
  const sp = CRITTERS[run.id];
  const g = useRef<THREE.Group>(null);
  const laugh = useRef<THREE.Sprite>(null);
  const haha = useMemo(() => (run.mock ? label('HA HA !', '#ffffff', '#e63e2c') : null), [run.mock]);
  const m = useRef<Motion>({ t: at ?? 0, p: 0, stopped: run.mock, mock: run.mock });
  const ended = useRef(false);
  const total = runLength(run);
  useFrame(({ camera }, dt) => {
    const grp = g.current;
    if (!grp || ended.current) return;
    const s = m.current;
    if (at === undefined && !frozen?.()) s.t += Math.min(dt, 0.1);
    if (s.t >= total && at === undefined) { ended.current = true; grp.visible = false; onEnd?.(); return; }
    const stop = sp.stop ?? 0, walk = total - stop, mid = walk / 2;
    s.stopped = run.mock || (stop > 0 && s.t > mid && s.t < mid + stop);
    const walked = s.t < mid ? s.t : s.t < mid + stop ? mid : s.t - stop;
    s.p = run.mock ? s.t / total : walked / walk;
    const th = rad(run.theta) + run.dir * (s.p * 2 - 1) * run.half;
    const sn = Math.sin(th), cs = Math.cos(th);
    const y = TIERS[run.tier]!.y;
    // Apparition et disparition en douceur : l'animal grandit puis rétrécit.
    const edge = Math.min(1, s.t / 0.35, Math.max(0, total - s.t) / 0.35);
    grp.scale.setScalar(sp.scale * Math.max(0.001, edge));
    if (sp.terrain === 'mur' && !run.mock) {
      const r = edgeRadius(run.tier + 1, (th * 180) / Math.PI) + 0.5;
      grp.position.set(sn * r, y + 1.7, cs * r);
      _up.set(sn, 0, cs);
      _fw.set(cs * run.dir, 0, -sn * run.dir);
      _rt.crossVectors(_up, _fw);
      grp.quaternion.setFromRotationMatrix(_m.makeBasis(_rt, _up, _fw));
      return;
    }
    const x = sn * run.r, z = cs * run.r;
    let ground = y;
    if (sp.terrain === 'vol' && !run.mock) ground = y + 2.3;
    else if (sp.terrain === 'mer') ground = -0.7;
    else for (const t of BOARD.tiles) if (Math.abs(t.pos[1] - y) < 0.6 && Math.hypot(t.pos[0] - x, t.pos[2] - z) < 1.25) ground = t.pos[1]; // il saute sur la case
    if (run.mock && sp.terrain === 'vol') ground += 0.5;
    const py = at !== undefined || s.t < 0.05 ? ground : grp.position.y + (ground - grp.position.y) * Math.min(1, dt * 12);
    grp.position.set(x, py, z);
    const yaw = s.stopped ? Math.atan2(camera.position.x - x, camera.position.z - z) : Math.atan2(cs * run.dir, -sn * run.dir);
    _q.setFromAxisAngle(_up.set(0, 1, 0), yaw);
    if (s.t < 0.05 || at !== undefined) grp.quaternion.copy(_q); else grp.quaternion.slerp(_q, Math.min(1, dt * 9));
    if (run.mock) {
      grp.position.y += Math.abs(Math.sin(s.t * 11)) * 0.18;
      if (laugh.current) laugh.current.material.rotation = Math.sin(s.t * 13) * 0.12;
    }
  });
  return (
    <group ref={g} scale={0.001}>
      <sp.Body m={m} />
      {haha && <sprite ref={laugh} position={[0, 2.35 / Math.min(1, sp.scale * 1.05), 0]} scale={[1.7 / sp.scale, 0.64 / sp.scale, 1]}><spriteMaterial map={haha} /></sprite>}
    </group>
  );
}

/** Gardé hors du composant : le plateau est démonté pendant les mini-jeux. */
const memory = { wait: 7, last: null as CritterId | null, trap: '' };

/** Décide quand un animal passe : au calme, pendant qu'on attend le dé, et jamais deux à la fois. */
export function Critters({ live }: { live: MutableRefObject<Live> }) {
  const [run, setRun] = useState<Run | null>(null);
  const calm = useRef(0);
  const busy = useRef(false);
  const start = (r: Run | null) => { if (!r) return false; busy.current = true; memory.last = r.id; setRun(r); return true; };
  useFrame((_, dt) => {
    const { board: b, frozenAt } = live.current;
    if (busy.current || frozenAt !== null || reduceMotion) return;
    const step = Math.min(dt, 0.1);
    memory.wait -= step;
    calm.current = b.step === 'roll' ? calm.current + step : 0;
    const tile = b.pawns[b.order[b.current]!]?.tile ?? BOARD.start;
    const zone = BOARD.tiles[tile]!.zone;
    if (b.step === 'effect' && b.effect?.kind === 'piege' && b.effect.phase === 'trap') {
      // Une moquerie par piège, pas plus.
      const key = `${b.turn}:${b.effect.player}`;
      if (memory.trap !== key) { memory.trap = key; start(planRun(MOCKERS[zone], tile, true)); }
      return;
    }
    if (memory.wait > 0 || calm.current < 0.9) return;
    const choices = (Object.keys(CRITTERS) as CritterId[]).filter((id) => CRITTERS[id].zones.includes(zone) && (CRITTERS[id].terrain === 'mer') === onPier(tile));
    const fresh = choices.filter((id) => id !== memory.last);
    const pool = fresh.length ? fresh : choices;
    if (!start(pool.length ? planRun(pool[Math.floor(Math.random() * pool.length)]!, tile) : null)) memory.wait = 3;
  });
  if (!run) return null;
  return <Critter key={run.key} run={run} frozen={() => live.current.frozenAt !== null} onEnd={() => { busy.current = false; memory.wait = 16 + Math.random() * 16; setRun(null); }} />;
}
