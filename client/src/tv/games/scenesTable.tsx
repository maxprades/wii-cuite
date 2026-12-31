import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Avatar3D } from '../../common/avatar3d/Avatar3D.tsx';
import { Arc, Box, Cone, Cyl, G, Hemi, Ring, Sph } from '../../common/avatar3d/parts.tsx';
import { reduceMotion } from '../board/Island.tsx';
import { canvasTexture, speckle } from '../textures.ts';
import { Bob, Extra, Floor, Palm, Picture, Puffs, Wall, tex, useDrawing, useTex, type Fx } from './kit.tsx';

/** Décors des jeux de cartes et de hasard : Roulette, PMU, 99, Pyramide, Carré. */

/** Pyramide à degrés : de vraies rangées de pierres, et une pointe dorée. */
function StepPyramid({ p, base, h, n }: { p: [number, number, number]; base: number; h: number; n: number }) {
  const stone = useTex(() => [0, 1, 2].map((v) => canvasTexture(256, (g, s) => {
    speckle(['#d8b26e', '#cfa55f', '#dfbd7e'][v]!, ['#c1934a', '#ecd09a'], 700, 3, 31 + v)(g, s);
    g.strokeStyle = '#8f6a30'; g.lineWidth = 9; g.strokeRect(0, 0, s, s); g.lineWidth = 6;
    for (let i = 1; i < 6; i++) { const x = i * 43 + ((i * 17 + v * 11) % 13) - 6; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, s); g.stroke(); }
  }, 1)));
  const step = h / n;
  return (
    <G p={p}>
      {Array.from({ length: n }, (_, i) => { const w = base * (1 - i / n) * 0.97; return <mesh key={i} position={[0, step * (i + 0.5), 0]} scale={[w, step, w]}><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial map={stone[i % 3]} roughness={1} /></mesh>; })}
      <mesh position={[0, h + base / n * 0.42, 0]} rotation={[0, Math.PI / 4, 0]}><coneGeometry args={[(base / n) * 0.75, (base / n) * 0.95, 4]} /><meshStandardMaterial color="#ffd23f" emissive="#b87a00" emissiveIntensity={0.5} metalness={0.5} roughness={0.25} /></mesh>
    </G>
  );
}

/** Touristes qui grimpent la grande pyramide, malgré le panneau. */
function Climbers() {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => g.current?.children.forEach((c, i) => {
    const t = reduceMotion ? 4 : clock.getElapsedTime() * 0.35 + i * 5, k = (Math.sin(t * 0.5) + 1) / 2 * 8 + 2, row = Math.floor(k), f = k - row;
    const y = (row + Math.min(1, f * 3)) * (17 / 15);
    c.position.set((i ? 1 : -1) * (6.2 - k * 0.35), y, 13.3 - (row + Math.min(1, f * 3)) * 0.875);
  }));
  return <group ref={g}>{['vacancier-perdu', 'pigeon-costard'].map((id) => <group key={id} scale={0.75}><Avatar3D id={id} anim="walk" /></group>)}</group>;
}

/** Ciel d'Égypte : dégradé, soleil à lunettes, nuages, montgolfières, ibis et avion à banderole. */
function EgyptSky() {
  const sky = useDrawing(64, 512, (g) => { const d = g.createLinearGradient(0, 0, 0, 512); ([[0, '#3f7fd0'], [0.4, '#7fbbe6'], [0.68, '#ffd9a0'], [1, '#ffb15e']] as const).forEach(([k, c]) => d.addColorStop(k, c)); g.fillStyle = d; g.fillRect(0, 0, 64, 512); });
  const ad = useDrawing(768, 96, (g) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, 768, 96); g.fillStyle = '#e63e2c'; g.textAlign = 'center'; g.font = '900 54px Nunito, sans-serif'; g.fillText('MOMIES : -50 % SUR LES BANDAGES', 384, 67, 740); });
  const rays = useRef<THREE.Group>(null), plane = useRef<THREE.Group>(null), birds = useRef<THREE.Group>(null), clouds = useRef<THREE.Group>(null), prop = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const t = reduceMotion ? 9 : clock.getElapsedTime();
    if (rays.current) rays.current.rotation.z = t * 0.12;
    if (plane.current) plane.current.position.set(-48 + ((t * 3.2 + 30) % 105), 16.6 + Math.sin(t * 0.8) * 0.5, -40);
    if (prop.current) prop.current.rotation.x = t * 25;
    clouds.current?.children.forEach((c, i) => { c.position.x = -44 + ((t * (0.35 + i * 0.08) + i * 21) % 88); });
    birds.current?.children.forEach((b, i) => {
      const a = t * 0.3 + i * 0.35;
      b.position.set(9 + Math.sin(a) * 9, 14.5 + Math.sin(t + i) * 0.4 - i * 0.5, -26 + Math.cos(a) * 4);
      b.rotation.y = a + Math.PI / 2;
      b.children[1]!.rotation.z = Math.sin(t * 6 + i) * 0.5; b.children[2]!.rotation.z = -Math.sin(t * 6 + i) * 0.5;
    });
  });
  return (
    <>
      <mesh position={[0, 14, -62]}><planeGeometry args={[130, 46]} /><meshBasicMaterial map={sky} fog={false} /></mesh>
      {/* Soleil à lunettes noires */}
      <G p={[-30, 15.2, -46]}>
        <group ref={rays}>{Array.from({ length: 12 }, (_, i) => <G key={i} r={[0, 0, (i * Math.PI) / 6]}><mesh position={[0, 4.4, -0.3]}><coneGeometry args={[0.55, 1.7, 3]} /><meshBasicMaterial color="#ffd23f" fog={false} /></mesh></G>)}</group>
        <mesh><circleGeometry args={[3.1, 32]} /><meshBasicMaterial color="#ffe566" fog={false} /></mesh>
        {[-1.15, 1.15].map((x) => <mesh key={x} position={[x, 0.55, 0.1]} scale={[1, 0.75, 1]}><circleGeometry args={[0.95, 20]} /><meshBasicMaterial color="#1d1b2e" fog={false} /></mesh>)}
        <mesh position={[0, 0.8, 0.1]}><planeGeometry args={[1.2, 0.2]} /><meshBasicMaterial color="#1d1b2e" fog={false} /></mesh>
        <mesh position={[0, -0.7, 0.1]} rotation={[0, 0, Math.PI]}><ringGeometry args={[0.85, 1.08, 20, 1, 0, Math.PI]} /><meshBasicMaterial color="#c97a12" fog={false} /></mesh>
      </G>
      <group ref={clouds}>{[21, 16.5, 23.5, 18].map((y, i) => <group key={y} position={[0, y, -52 + i]}>{[[0, 0, 2], [2, -0.3, 1.5], [-2, -0.35, 1.4], [0.8, 0.8, 1.4]].map(([x, dy, r], k) => <mesh key={k} position={[x!, dy!, 0]} scale={[r! * 1.3, r! * 0.7, 0.5]}><sphereGeometry args={[1, 14, 10]} /><meshBasicMaterial color={dy! < 0 ? '#fff1dc' : '#ffffff'} fog={false} /></mesh>)}</group>)}</group>
      {/* Montgolfières */}
      {([[15.5, 14.5, -36, '#e63e2c', '#ffe14d', 1], [-9.5, 16, -44, '#2e7de1', '#ffffff', 0.8], [27, 17, -48, '#2fb456', '#fff1c4', 0.8]] as const).map(([x, y, z, a, b, k], i) => (
        <G key={x} p={[x, y, z]} s={k}><Bob amp={0.6} speed={0.6} phase={i * 2}>
          {Array.from({ length: 8 }, (_, n) => <mesh key={n} rotation={[0, (n * Math.PI) / 4, 0]} scale={[2, 2.3, 2]}><sphereGeometry args={[1, 5, 14, 0, Math.PI / 4]} /><meshStandardMaterial color={n % 2 ? a : b} roughness={0.7} /></mesh>)}
          <Cone p={[0, -2.2, 0]} r={[Math.PI, 0, 0]} s={[0.95, 1.1, 0.95]} c={a} /><Box p={[0, -3.6, 0]} s={[0.9, 0.7, 0.9]} c="#8a5a32" />{[-0.35, 0.35].map((d) => <Cyl key={d} p={[d, -3, 0]} s={[0.03, 1, 0.03]} c="#5a3a1e" />)}
        </Bob></G>
      ))}
      {/* Vol d'ibis */}
      <group ref={birds}>{[0, 1, 2, 3].map((i) => <group key={i} scale={0.8}><Sph s={[0.22, 0.2, 0.6]} c="#ffffff" /><group><Box p={[0.65, 0, 0]} s={[1.2, 0.05, 0.4]} c="#ffffff" /><Box p={[1.3, 0, 0]} s={[0.25, 0.06, 0.38]} c="#111111" /></group><group><Box p={[-0.65, 0, 0]} s={[1.2, 0.05, 0.4]} c="#ffffff" /><Box p={[-1.3, 0, 0]} s={[0.25, 0.06, 0.38]} c="#111111" /></group><Sph p={[0, 0.1, 0.75]} s={0.15} c="#111111" /><Cone p={[0, 0, 1.05]} r={[Math.PI / 2 + 0.4, 0, 0]} s={[0.05, 0.5, 0.05]} c="#111111" /></group>)}</group>
      {/* Avion publicitaire */}
      <group ref={plane} position={[0, 16.6, -40]}>
        <Sph s={[1.5, 0.45, 0.45]} c="#e63e2c" /><Box p={[0.2, 0.35, 0]} s={[0.8, 0.12, 3.6]} c="#ffe14d" /><Box p={[-1.3, 0.4, 0]} s={[0.45, 0.9, 0.1]} c="#ffe14d" /><Box mref={prop} p={[1.55, 0, 0]} s={[0.06, 1.3, 0.16]} c="#333333" /><Sph p={[0.2, 0.55, 0]} s={0.3} c="#8a5a33" />
        <Box p={[-2.7, 0, 0]} s={[2, 0.04, 0.04]} c="#333333" /><Picture map={ad} p={[-10.2, 0, 0]} s={[13, 1.65]} />
      </group>
    </>
  );
}

/** Chameau blasé : il mâche, regarde ailleurs, et soupire. */
function Camel({ p, ry }: { p: [number, number, number]; ry: number }) {
  const neck = useRef<THREE.Group>(null), jaw = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (reduceMotion) return;
    const t = clock.getElapsedTime();
    if (jaw.current) jaw.current.position.x = Math.sin(t * 5) * 0.09;
    if (neck.current) neck.current.rotation.y = Math.sin(t * 0.4) > 0.3 ? 0.5 : -0.1;
  });
  return (
    <G p={p} r={[0, ry, 0]}>
      <Sph p={[0, 2.1, 0]} s={[0.85, 0.8, 1.5]} c="#c9954f" shadow />
      <Sph p={[0, 2.9, 0.4]} s={[0.45, 0.6, 0.5]} c="#b9843f" /><Sph p={[0, 2.9, -0.6]} s={[0.45, 0.6, 0.5]} c="#b9843f" />
      <Box p={[0, 2.75, -0.1]} s={[1.75, 0.16, 0.7]} c="#c0392b" />{[-1, 1].map((d) => <Box key={d} p={[d * 0.86, 2.3, -0.1]} s={[0.06, 0.9, 0.7]} c="#f1c40f" />)}
      {[[-0.45, 0.9], [0.45, 0.9], [-0.45, -0.9], [0.45, -0.9]].map(([x, z], i) => <G key={i}><Cyl p={[x!, 0.8, z!]} s={[0.17, 1.7, 0.17]} c="#c9954f" /><Sph p={[x!, 0.12, z! + 0.08]} s={[0.25, 0.14, 0.3]} c="#8a6230" /></G>)}
      <Cyl p={[0, 2.9, 1.55]} r={[0.45, 0, 0]} s={[0.28, 1.9, 0.28]} c="#c9954f" />
      <G gref={neck} p={[0, 3.9, 1.95]}>
        <Sph p={[0, 0, 0.1]} s={[0.42, 0.42, 0.55]} c="#c9954f" shadow /><Sph p={[0, -0.08, 0.62]} s={[0.36, 0.28, 0.35]} c="#e3b878" /><Sph mref={jaw} p={[0, -0.32, 0.6]} s={[0.28, 0.13, 0.28]} c="#d6a662" />
        {/* Paupières à mi-hauteur : rien ne l'impressionne */}
        {[-1, 1].map((d) => <G key={d}><Sph p={[d * 0.24, 0.2, 0.45]} s={0.16} c="#ffffff" /><Sph p={[d * 0.24, 0.15, 0.58]} s={0.07} c="#111111" /><Sph p={[d * 0.24, 0.28, 0.46]} s={[0.19, 0.11, 0.18]} c="#a8773a" /><Sph p={[d * 0.4, 0.35, -0.1]} s={[0.16, 0.1, 0.07]} c="#b9843f" /></G>)}
      </G>
    </G>
  );
}

/** Sarcophage dont le couvercle s'entrouvre sur une paire d'yeux. */
function Sarcophagus({ p, ry, phase, fx }: { p: [number, number, number]; ry: number; phase: number; fx: Fx }) {
  const lid = useRef<THREE.Group>(null);
  useFrame(({ clock }, dt) => {
    if (!lid.current) return;
    const want = fx.event ? 1.25 : reduceMotion ? 0.35 : Math.max(0, Math.sin(clock.getElapsedTime() * 0.8 + phase)) * 0.55;
    lid.current.rotation.y += (-want - lid.current.rotation.y) * Math.min(1, dt * 6);
  });
  return (
    <G p={p} r={[0, ry, 0]}>
      <Box p={[0, 2.1, -0.35]} s={[2.1, 4.2, 0.7]} c="#8a5f2a" /><Box p={[0, 2.1, 0.02]} s={[1.75, 3.85, 0.06]} c="#1a0f06" />
      <Extra p={[0, 0.25, 0.12]} id="momie" s={1.12} anim={fx.event ? 'surprise' : 'idle'} />
      <G gref={lid} p={[-1.05, 0, 0.62]}><G p={[1.05, 0, 0]}>
        <Box p={[0, 2.1, 0.15]} s={[2.1, 4.2, 0.3]} c="#d9a53a" />
        <Sph p={[0, 3.3, 0.32]} s={[0.55, 0.65, 0.25]} c="#f0c98a" /><Box p={[0, 3.35, 0.24]} s={[1.6, 1.4, 0.2]} c="#2459a8" />{[-0.6, 0.6].map((x) => <Box key={x} p={[x, 3.35, 0.36]} s={[0.16, 1.4, 0.05]} c="#ffd23f" />)}
        {[-0.2, 0.2].map((x) => <Sph key={x} p={[x, 3.4, 0.55]} s={[0.09, 0.05, 0.04]} c="#111111" />)}
        <Cyl p={[0, 2.5, 0.35]} s={[0.1, 0.55, 0.1]} c="#2459a8" />
        {[0, 1, 2, 3].map((k) => <Box key={k} p={[0, 1.9 - k * 0.45, 0.31]} s={[1.5, 0.2, 0.05]} c={k % 2 ? '#c0392b' : '#2459a8'} />)}
      </G></G>
    </G>
  );
}

export function Pyramide({ fx }: { fx: Fx }) {
  const sand = useTex(tex.sand);
  const hiero = useTex(tex.hiero);
  const neon = useDrawing(768, 192, (g) => { g.textAlign = 'center'; g.fillStyle = '#6a1f8f'; g.beginPath(); g.roundRect(6, 6, 756, 180, 40); g.fill(); g.strokeStyle = '#ffe14d'; g.lineWidth = 10; g.stroke(); g.fillStyle = '#ffffff'; g.font = '900 92px Nunito, sans-serif'; g.fillText('KHÉOPS-BAR', 384, 104); g.fillStyle = '#ffe14d'; g.font = '700 42px Nunito, sans-serif'; g.fillText('ouvert depuis 4 500 ans', 384, 160); });
  const pupils = useRef<THREE.Group>(null), roll = useRef(0);
  // Le sphinx lève les yeux au ciel de temps en temps, et à chaque mauvaise réponse.
  useFrame(({ clock }, dt) => {
    if (!pupils.current) return;
    const up = fx.event || (!reduceMotion && clock.getElapsedTime() % 7 > 5);
    roll.current += ((up ? 1 : 0) - roll.current) * Math.min(1, dt * 5);
    pupils.current.position.set(Math.sin(roll.current * Math.PI) * 0.12, roll.current * 0.2, 0);
  });
  return (
    <>
      <Floor map={sand} />
      <EgyptSky />
      {/* Grande pyramide habitée, ses deux petites sœurs et les dunes */}
      <G p={[0, 0, -30]} s={0.88}>
        <StepPyramid p={[0, 0, 0]} base={27} h={17} n={15} />
        {/* Escalier et entrée, avec son paillasson et son néon */}
        <Box p={[0, 1.6, 13.4]} s={[4.4, 3.2, 1.2]} c="#a87b3c" /><Box p={[0, 1.4, 14.02]} s={[2.2, 2.8, 0.1]} c="#1a0f06" />
        <Cone p={[0, 3.95, 13.5]} s={[3.1, 1.5, 0.8]} c="#c0392b" />
        {[-1.6, 1.6].map((x) => <Cyl key={x} p={[x, 1.6, 14.15]} s={[0.3, 3.2, 0.3]} c="#e8cf96" />)}
        <Picture map={neon} p={[0, 6.5, 10.9]} s={[8, 2]} r={[-0.35, 0, 0]} />
        {/* Fenêtres allumées, parabole et linge qui sèche : quelqu'un habite là */}
        {[[-5.5, 5.2, 10.1], [5.5, 5.2, 10.1], [-3.2, 9.7, 6.5], [3.2, 9.7, 6.5], [0, 12, 4.7]].map(([x, y, z], i) => <G key={i} p={[x!, y!, z!]}><Box s={[1.3, 1.1, 0.12]} c="#6b4a1e" /><Box p={[0, 0, 0.07]} s={[1, 0.8, 0.06]} c="#ffe98a" k="glow" /><Box p={[0, 0, 0.11]} s={[0.09, 0.8, 0.05]} c="#6b4a1e" /></G>)}
        <G p={[7.2, 7.4, 8.4]} r={[-0.5, 0.5, 0]}><Hemi r={[Math.PI / 2, 0, 0]} s={[1, 0.4, 1]} c="#f2f2f2" /><Cyl p={[0, 0, 0.5]} r={[Math.PI / 2, 0, 0]} s={[0.05, 0.9, 0.05]} c="#555555" /></G>
        <Box p={[-6.6, 8.2, 9.2]} s={[4.2, 0.05, 0.05]} c="#ffffff" />{['#e84393', '#ffffff', '#2e7de1', '#ffffff'].map((c, i) => <Bob key={i} axis="rz" amp={0.015} speed={2} phase={i}><Box p={[-8.1 + i, 7.65, 9.2]} s={[0.65, i % 2 ? 1.1 : 0.8, 0.05]} c={c} /></Bob>)}
        <Climbers />
      </G>
      <StepPyramid p={[-23, 0, -40]} base={19} h={12} n={10} />
      <StepPyramid p={[24, 0, -44]} base={17} h={11} n={9} />
      {([[-15, -24, 9, 1.7], [13, -26, 11, 1.9], [-30, -30, 14, 3], [31, -32, 13, 3.2]] as const).map(([x, z, w, h]) => <Sph key={x} p={[x, 0, z]} s={[w, h, 4]} c="#e6bd72" />)}
      {/* Sphinx sarcastique */}
      <G p={[11.6, 0, -8.5]} r={[0, -0.45, 0]} s={1.15}>
        <Box p={[0, 1, -1]} s={[3, 2, 6]} c="#d1ad6a" />
        {[-1, 1].map((d) => <G key={d}><Box p={[d * 1.05, 0.45, 2.9]} s={[0.8, 0.9, 2.6]} c="#d1ad6a" />{[-0.22, 0, 0.22].map((k) => <Box key={k} p={[d * 1.05 + k, 0.35, 4.22]} s={[0.05, 0.5, 0.05]} c="#8a6230" />)}</G>)}
        <Box p={[0, 3.6, 1.6]} s={[3.5, 3, 1.4]} c="#3b6fb5" />{[-1.55, 1.55].map((x) => [0, 1, 2].map((k) => <Box key={`${x}${k}`} p={[x, 2.6 + k * 0.8, 2.32]} s={[0.45, 0.28, 0.06]} c="#ffd23f" />))}
        <Sph p={[0, 3.6, 2.1]} s={[1.2, 1.35, 1]} c="#d8b675" />
        <Cone p={[0, 3.35, 3.15]} s={[0.22, 0.55, 0.22]} c="#b98f4e" />
        {[-1, 1].map((d) => <G key={d}><Sph p={[d * 0.45, 3.95, 2.9]} s={[0.33, 0.27, 0.16]} c="#fffaf0" /><Box p={[d * 0.45, 4.4, 2.95]} r={[0, 0, d > 0 ? -0.35 : -0.05]} s={[0.7, 0.13, 0.14]} c="#5a3a18" /></G>)}
        <G gref={pupils}>{[-1, 1].map((d) => <Sph key={d} p={[d * 0.45, 3.88, 3.03]} s={0.11} c="#111111" />)}</G>
        <Box p={[0.12, 2.82, 2.95]} r={[0, 0, 0.14]} s={[0.75, 0.09, 0.12]} c="#7a4a26" />
        <Cyl p={[0, 2.1, 2.85]} s={[0.17, 0.8, 0.17]} c="#3b6fb5" />
      </G>
      {[-5.6, 6.2].map((x) => <G key={x} p={[x, 0, -11]}><mesh position={[0, 3.5, 0]}><boxGeometry args={[1.6, 7, 1.6]} /><meshStandardMaterial map={hiero} /></mesh><Box p={[0, 7.2, 0]} s={[2.1, 0.45, 2.1]} c="#c9a15c" /></G>)}
      <Sarcophagus p={[-7.6, 0, -6.6]} ry={0.25} phase={0} fx={fx} />
      <Sarcophagus p={[5.9, 0, -7]} ry={-0.15} phase={2.4} fx={fx} />
      <Camel p={[-12, 0, -4.6]} ry={0.75} />
      <Palm p={[-17, 0, -8]} />
      <Palm p={[18, 0, -4]} />
      {/* Le trésor : amphores et… un cubi */}
      {[0, 1].map((i) => <G key={i} p={[-9.6 + i * 1.1, 0, -4.2 - i * 0.5]}><Sph p={[0, 0.65, 0]} s={[0.45, 0.6, 0.45]} c="#b5532a" /><Cyl p={[0, 1.3, 0]} s={[0.2, 0.45, 0.2]} c="#b5532a" /><Cyl p={[0, 1.52, 0]} s={[0.29, 0.1, 0.29]} c="#8a3a1a" /></G>)}
      <Bob axis="ry" amp={0.2} speed={0.8}><Extra p={[1, 0, -6.5]} id="momie" anim="walk" s={0.9} ry={0.6} /></Bob>
    </>
  );
}

/** Chien vautré qui remue la queue, une oreille en alerte. */
function BarDog({ p, ry, fx }: { p: [number, number, number]; ry: number; fx: Fx }) {
  const tail = useRef<THREE.Group>(null), belly = useRef<THREE.Mesh>(null), head = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (reduceMotion) return;
    const t = clock.getElapsedTime();
    if (tail.current) tail.current.rotation.y = Math.sin(t * (fx.event ? 18 : 5)) * 0.6;
    if (belly.current) belly.current.scale.y = 0.5 + Math.sin(t * 2) * 0.03;
    if (head.current) head.current.position.y = fx.event ? 0.95 + Math.abs(Math.sin(t * 8)) * 0.15 : 0.55;
  });
  return (
    <G p={p} r={[0, ry, 0]}>
      <Sph mref={belly} p={[0, 0.45, 0]} s={[1.15, 0.5, 0.6]} c="#c68642" shadow />
      <Sph p={[0.35, 0.62, 0.12]} s={[0.4, 0.34, 0.5]} c="#8a5626" />
      {[0.75, 0.35, -0.6].map((x) => <Sph key={x} p={[x, 0.15, 0.62]} s={[0.17, 0.14, 0.42]} c="#e3b27a" />)}
      <G gref={tail} p={[-1.1, 0.5, 0]}><Cyl p={[-0.35, 0.12, 0]} r={[0, 0, 1.2]} s={[0.08, 0.8, 0.08]} c="#c68642" /></G>
      <G gref={head} p={[1.15, 0.55, 0.3]}>
        <Sph s={[0.45, 0.42, 0.45]} c="#c68642" shadow /><Sph p={[0.08, -0.12, 0.42]} s={[0.25, 0.2, 0.28]} c="#f0d2a6" /><Sph p={[0.1, 0, 0.68]} s={0.09} c="#111111" />
        {[-1, 1].map((d) => <G key={d}><Sph p={[d * 0.17, 0.12, 0.38]} s={0.08} c="#111111" /><Sph p={[d * 0.44, 0, 0]} r={[0, 0, d * 0.3]} s={[0.12, 0.36, 0.2]} c="#8a5626" /></G>)}
        <Box p={[0.1, -0.33, 0.5]} s={[0.14, 0.2, 0.04]} c="#ff7b9c" />
      </G>
      <Cyl p={[2.4, 0.15, 0.5]} s={[0.5, 0.3, 0.5]} c="#e63e2c" /><Cyl p={[2.4, 0.31, 0.5]} s={[0.4, 0.03, 0.4]} c="#f5b400" />
    </G>
  );
}

export function Pmu({ fx }: { fx: Fx }) {
  const floor = useTex(() => tex.checker('#c9b48a', '#8a6b48', 12));
  const slate = useDrawing(384, 512, (g) => {
    g.fillStyle = '#24332b'; g.fillRect(0, 0, 384, 512); g.strokeStyle = '#8a5a32'; g.lineWidth = 18; g.strokeRect(9, 9, 366, 494);
    g.textAlign = 'center'; g.fillStyle = '#ffe14d'; g.font = '900 46px Nunito, sans-serif'; g.fillText('MENU DU JOUR', 192, 80);
    g.fillStyle = '#ffffff'; g.font = '700 34px Nunito, sans-serif'; ['Cacahuètes', 'Cacahuètes froides', 'Suggestion :', 'cacahuètes'].forEach((t, i) => g.fillText(t, 192, 160 + i * 58));
    g.fillStyle = '#ff9c9c'; g.font = '700 30px Nunito, sans-serif'; g.fillText('La maison ne fait', 192, 420); g.fillText('plus crédit à Gégé', 192, 458);
  });
  return (
    <>
      <Floor map={floor} />
      <Wall color="#b9864f" />
      {/* Fond de bar : étagères de bouteilles, visibles au-dessus de la piste */}
      {[5.6, 7.6].map((y) => <Box key={y} p={[1.5, y, -13.4]} s={[13, 0.16, 0.9]} c="#6b4426" />)}
      {Array.from({ length: 22 }, (_, i) => { const y = i < 11 ? 5.7 : 7.7, x = -4 + (i % 11) * 1.1, c = ['#2e8b57', '#c0392b', '#f5b400', '#2e7de1', '#e8f1f5'][(i * 3) % 5]!; return <G key={i} p={[x, y, -13.3]}><Cyl p={[0, 0.4, 0]} s={[0.21, 0.8, 0.21]} c={c} k="shiny" /><Cyl p={[0, 0.95, 0]} s={[0.08, 0.35, 0.08]} c={c} k="shiny" /></G>; })}
      {/* Vieille télé de course */}
      <G p={[-10.6, 8.2, -12.8]} r={[0, 0.25, 0]}>
        <Box s={[5.5, 4, 1.6]} c="#3a3a3a" />
        <mesh position={[0, 0.1, 0.82]}><planeGeometry args={[4.4, 3]} /><meshStandardMaterial color="#79c96a" emissive="#4f8f3e" emissiveIntensity={0.7} /></mesh>
        <Bob speed={3} amp={0.6} axis="y"><Sph p={[0, -0.6, 0.9]} s={[0.4, 0.3, 0.05]} c="#5a3a18" /></Bob>
        {[-1, 1].map((d) => <Cyl key={d} p={[d * 0.6, 2.8, 0]} r={[0, 0, d * -0.5]} s={[0.05, 1.8, 0.05]} c="#9aa3ab" k="shiny" />)}
      </G>
      <Picture map={slate} p={[11.4, 8, -13.6]} s={[3.6, 4.8]} />
      {/* Zinc de droite : machine à café, percolateur fumant, demi pression */}
      <G p={[14.6, 0, -6.2]} r={[0, -0.5, 0]}>
        <Box p={[0, 1.5, 0]} s={[4.8, 3, 1.8]} c="#a8483a" /><Box p={[0, 3.05, 0]} s={[5.2, 0.18, 2.2]} c="#dfe6e9" k="shiny" />
        <Box p={[-0.5, 4, -0.2]} s={[2.2, 1.7, 1.1]} c="#c0392b" /><Box p={[-0.5, 4.95, -0.2]} s={[2.4, 0.2, 1.3]} c="#dfe6e9" k="shiny" /><Box p={[-0.5, 3.75, 0.37]} s={[1.9, 0.5, 0.06]} c="#2b2b2b" />
        {[-1, 0].map((x) => <G key={x}><Cyl p={[x, 3.95, 0.55]} s={[0.15, 0.2, 0.15]} c="#2b2b2b" /><Cyl p={[x, 3.27, 0.6]} s={[0.17, 0.26, 0.17]} c="#ffffff" /></G>)}
        <Puffs p={[-0.5, 5.1, 0]} n={4} height={1.8} amount={() => 0.45} />
        <Cyl p={[1.6, 3.55, 0.3]} s={[0.26, 0.8, 0.26]} c="#f5b400" k="shiny" /><Sph p={[1.6, 3.98, 0.3]} s={[0.3, 0.14, 0.3]} c="#ffffff" />
      </G>
      {/* Piliers de bar, vissés à leur tabouret */}
      {([[-13.1, -4.4, 'tonton-claquettes', 0.7], [-13.6, -7.2, 'capybara-peignoir', 0.6], [12.6, -3, 'cadre-demissionnaire', -0.6]] as const).map(([x, z, id, ry], i) => (
        <G key={id} p={[x, 0, z]} r={[0, ry, 0]}>
          <Cyl p={[0, 0.75, 0]} s={[0.09, 1.5, 0.09]} c="#9aa3ab" k="shiny" /><Cyl p={[0, 0.06, 0]} s={[0.5, 0.12, 0.5]} c="#9aa3ab" k="shiny" /><Cyl p={[0, 1.55, 0]} s={[0.65, 0.18, 0.65]} c="#c0392b" />
          <Bob axis="rz" amp={0.09} speed={1.1} phase={i * 2}><Extra p={[0, 1.6, 0]} id={id} s={1.1} anim={fx.event ? 'joy' : 'idle'} /></Bob>
        </G>
      ))}
      <BarDog p={[8.4, 0, -1.5]} ry={-0.15} fx={fx} />
      {Array.from({ length: 14 }, (_, i) => <Box key={i} p={[Math.sin(i * 7) * 12, 0.02, Math.cos(i * 3) * 2 + 0.5]} r={[-Math.PI / 2, 0, i]} s={[0.6, 0.35, 0.01]} c="#f4efe2" />)}
      <pointLight position={[0, 9, -4]} intensity={60} color="#ffcf8a" />
    </>
  );
}

/** Machine de la centrale : plus le total monte, plus elle tremble, fume et rougit. */
function Machine({ x, z, i, c, fx }: { x: number; z: number; i: number; c: string; fx: Fx }) {
  const g = useRef<THREE.Group>(null), needle = useRef<THREE.Group>(null), glow = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }, dt) => {
    const t = clock.getElapsedTime(), h = fx.event ? 1 : fx.level, a = reduceMotion ? 0 : h * h * 0.16;
    if (g.current) { g.current.position.set(x + Math.sin(t * 47 + i) * a, Math.abs(Math.sin(t * 31 + i * 2)) * a, z); g.current.rotation.z = Math.sin(t * 39 + i) * a * 0.35; }
    if (needle.current) needle.current.rotation.z += ((1.9 - h * 3.8) + (reduceMotion ? 0 : Math.sin(t * 13 + i) * 0.12) - needle.current.rotation.z) * Math.min(1, dt * 4);
    if (glow.current) glow.current.emissiveIntensity = Math.max(0, h - 0.45) * (1.1 + (reduceMotion ? 0 : Math.sin(t * 8 + i) * 0.4));
  });
  return (
    <group ref={g} position={[x, 0, z]}>
      <mesh position={[0, 2.3, 0]} castShadow><boxGeometry args={[3.6, 4.6, 2.4]} /><meshStandardMaterial ref={glow} color={c} emissive="#ff3b1f" emissiveIntensity={0} roughness={0.6} /></mesh>
      <Box p={[0, 0.2, 0]} s={[3.9, 0.4, 2.7]} c="#33424c" /><Box p={[0, 4.65, 0]} s={[3.9, 0.25, 2.7]} c="#33424c" />
      {/* Manomètre */}
      <G p={[0, 3.1, 1.24]}><Cyl r={[Math.PI / 2, 0, 0]} s={[0.95, 0.12, 0.95]} c="#dfe6e9" k="shiny" /><Cyl p={[0, 0, 0.05]} r={[Math.PI / 2, 0, 0]} s={[0.82, 0.08, 0.82]} c="#fffdf2" />
        <Box p={[0.55, 0.38, 0.1]} r={[0, 0, -0.95]} s={[0.12, 0.3, 0.02]} c="#e63e2c" /><Box p={[0.68, 0, 0.1]} r={[0, 0, -1.57]} s={[0.12, 0.3, 0.02]} c="#e63e2c" /><Box p={[-0.6, 0.2, 0.1]} r={[0, 0, 1.2]} s={[0.12, 0.3, 0.02]} c="#2fb456" />
        <G gref={needle}><Box p={[0, 0.32, 0.13]} s={[0.07, 0.7, 0.03]} c="#111111" /></G><Sph p={[0, 0, 0.14]} s={0.1} c="#111111" /></G>
      {[-1.1, -0.4, 0.4, 1.1].map((k, n) => <Bob key={k} axis="ry" amp={0.5} speed={3 + n}><Sph p={[k, 1.4, 1.22]} s={0.2} c={['#ff5252', '#ffd23f', '#52ff7a', '#52d6ff'][n]!} k="glow" /></Bob>)}
      <Box p={[0, 0.85, 1.22]} s={[2.6, 0.12, 0.06]} c="#1f2a31" />
      <Cyl p={[0.9, 5.4, 0]} s={[0.35, 1.5, 0.35]} c="#9aa3ab" /><Cyl p={[0.9, 6.15, 0]} s={[0.45, 0.14, 0.45]} c="#6f7a83" />
      <Puffs p={[0.9, 6.2, 0]} n={5} height={3} color={i % 2 ? '#c4ccd1' : '#e8f1f5'} amount={() => 0.25 + (fx.event ? 1 : fx.level) * 0.85} />
    </group>
  );
}

export function Nonante({ fx }: { fx: Fx }) {
  const metal = useTex(tex.metal);
  const alarm = useRef<THREE.PointLight>(null), beacon = useRef<THREE.Group>(null), papers = useRef<THREE.Group>(null);
  const warn = useDrawing(512, 160, (g) => { g.fillStyle = '#ffd23f'; g.fillRect(0, 0, 512, 160); g.fillStyle = '#111111'; for (let i = -1; i < 14; i++) { g.save(); g.beginPath(); g.moveTo(i * 44, 0); g.lineTo(i * 44 + 20, 0); g.lineTo(i * 44, 24); g.lineTo(i * 44 - 20, 24); g.fill(); g.beginPath(); g.moveTo(i * 44, 136); g.lineTo(i * 44 + 20, 136); g.lineTo(i * 44, 160); g.lineTo(i * 44 - 20, 160); g.fill(); g.restore(); } g.textAlign = 'center'; g.font = '900 44px Nunito, sans-serif'; g.fillText('NE PAS DÉPASSER 99', 256, 78); g.font = '700 28px Nunito, sans-serif'; g.fillText('(on t’aura prévenu)', 256, 116); });
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime(), h = fx.event ? 1 : fx.level, hot = h > 0.8;
    if (alarm.current) alarm.current.intensity = hot ? (reduceMotion ? 60 : 60 + Math.sin(t * 7) * 60) : 0;
    if (beacon.current && hot && !reduceMotion) beacon.current.rotation.y = t * 6;
    papers.current?.children.forEach((c, i) => { const k = reduceMotion ? 0.3 : (t * (0.1 + h * 0.25) + i / 7) % 1; c.position.set(Math.sin(i * 4 + k * 5) * 11, 5.5 - k * 5.4, -4.5 + Math.cos(i * 3) * 1.6); c.rotation.set(k * 9, i, k * 7); });
  });
  return (
    <>
      <Floor map={metal} />
      <Wall color="#3f5c6d" />
      {([[-12.4, -7, '#5d7a8a'], [-6.3, -10, '#6b8a5a'], [6.3, -10, '#a8713f'], [12.4, -7, '#5a6b8a']] as const).map(([x, z, c], i) => <Machine key={x} x={x} z={z} i={i} c={c} fx={fx} />)}
      {[-1, 1].map((sgn) => <Cyl key={sgn} p={[sgn * 18, 8, -12.6]} r={[0, 0, Math.PI / 2]} s={[0.6, 14, 0.6]} c="#8a9aa3" />)}
      {[-3, 0, 3].map((x, i) => <G key={x}><Cyl p={[x, 4, -13]} s={[0.4, 8, 0.4]} c={['#b5532a', '#8a9aa3', '#b5532a'][i]!} /><Ring p={[x, 2.4, -12.5]} s={[0.55, 0.55, 0.9]} c="#e63e2c" /></G>)}
      <Picture map={warn} p={[0, 1.7, -9.6]} s={[4.8, 1.5]} />
      <Box p={[0, 1.7, -9.7]} s={[5, 1.7, 0.1]} c="#33424c" />{[-2, 2].map((x) => <Cyl key={x} p={[x, 0.45, -9.7]} s={[0.08, 0.95, 0.08]} c="#33424c" />)}
      {/* Gyrophare, extincteur, seau */}
      <G p={[9.4, 0, -6.2]}><Cyl p={[0, 1.6, 0]} s={[0.1, 3.2, 0.1]} c="#9aa3ab" /><Sph p={[0, 3.4, 0]} s={[0.42, 0.45, 0.42]} c="#ff3b1f" k="glow" /><G gref={beacon} p={[0, 3.4, 0]}><Box p={[0.45, 0, 0]} s={[0.12, 0.5, 0.4]} c="#fff0c0" k="glow" /></G></G>
      <G p={[-9.3, 0, -4.6]}><Cyl p={[0, 0.75, 0]} s={[0.36, 1.4, 0.36]} c="#e63e2c" k="shiny" /><Cyl p={[0, 1.55, 0]} s={[0.12, 0.3, 0.12]} c="#222222" /><Cyl p={[0.28, 1.35, 0.1]} r={[0, 0, 0.8]} s={[0.06, 0.7, 0.06]} c="#222222" /></G>
      <group ref={papers}>{Array.from({ length: 7 }, (_, i) => <group key={i}><Box s={[0.5, 0.02, 0.7]} c="#f7f7f2" /></group>)}</group>
      <Extra p={[-10.4, 0, -3.4]} id="raton-comptable" anim={fx.level > 0.75 || fx.event ? 'defeat' : 'surprise'} s={1.15} ry={0.5} />
      <Extra p={[10.8, 0, -3.8]} id="capybara-stagiaire" anim={fx.event ? 'fall' : 'idle'} s={1.15} ry={-0.5} />
      <pointLight ref={alarm} position={[0, 7, -4]} intensity={0} color="#ff3b1f" />
    </>
  );
}

/** Le cheval du saloon : il passe la tête par la porte, juge l'ambiance, et repart. */
function NosyHorse({ fx }: { fx: Fx }) {
  const g = useRef<THREE.Group>(null), dl = useRef<THREE.Group>(null), dr = useRef<THREE.Group>(null);
  const k = useRef(0);
  useFrame(({ clock }, dt) => {
    const t = clock.getElapsedTime(), out = fx.event || reduceMotion || t % 9 > 3.5;
    k.current += ((out ? 1 : 0) - k.current) * Math.min(1, dt * 4);
    if (g.current) { g.current.position.z = -3.2 + k.current * 3.1; g.current.rotation.y = reduceMotion ? 0 : Math.sin(t * 1.3) * 0.25 * k.current; }
    if (dl.current) dl.current.rotation.y = -k.current * 1.15;
    if (dr.current) dr.current.rotation.y = k.current * 1.15;
  });
  return (
    <G p={[13.2, 0, -9.6]} r={[0, -0.5, 0]}>
      <Box p={[0, 3.4, -0.75]} s={[3.6, 6.8, 0.05]} c="#ffcf7a" k="glow" />
      {[-1, 1].map((d) => <Box key={d} p={[d * 2.05, 3.5, 0]} s={[0.5, 7, 0.7]} c="#5a3a1e" />)}<Box p={[0, 7.1, 0]} s={[4.8, 0.6, 0.8]} c="#5a3a1e" />
      <G gref={dl} p={[-1.8, 0, 0.1]}><Box p={[0.88, 2.2, 0]} s={[1.7, 2.6, 0.16]} c="#b57b42" />{[1.4, 2, 2.6].map((y) => <Box key={y} p={[0.88, y, 0.1]} s={[1.3, 0.2, 0.06]} c="#8a5a32" />)}</G>
      <G gref={dr} p={[1.8, 0, 0.1]}><Box p={[-0.88, 2.2, 0]} s={[1.7, 2.6, 0.16]} c="#b57b42" />{[1.4, 2, 2.6].map((y) => <Box key={y} p={[-0.88, y, 0.1]} s={[1.3, 0.2, 0.06]} c="#8a5a32" />)}</G>
      <G gref={g} p={[0, 0, -3.2]}>
        <Cyl p={[0, 3.2, 0]} r={[0.6, 0, 0]} s={[0.6, 2.8, 0.6]} c="#8a5a32" /><Sph p={[0, 4.4, 0.8]} s={[0.68, 0.75, 0.8]} c="#8a5a32" shadow /><Sph p={[0, 4, 1.7]} s={[0.5, 0.5, 0.7]} c="#a8713f" /><Sph p={[0, 3.88, 2.2]} s={[0.44, 0.4, 0.3]} c="#e3c29a" />
        {[-1, 1].map((d) => <G key={d}><Sph p={[d * 0.16, 3.98, 2.46]} s={0.07} c="#3a2412" /><Sph p={[d * 0.45, 4.7, 1.3]} s={0.21} c="#ffffff" /><Sph p={[d * 0.48, 4.68, 1.47]} s={0.1} c="#111111" /><Cone p={[d * 0.4, 5.3, 0.6]} r={[0, 0, d * -0.2]} s={[0.17, 0.65, 0.12]} c="#8a5a32" /></G>)}
        <Box p={[0, 3.62, 2.42]} s={[0.5, 0.12, 0.1]} c="#ffffff" />
        {[0, 1, 2].map((i) => <Sph key={i} p={[0, 5.1 - i * 0.55, 0.3 - i * 0.35]} s={[0.17, 0.42, 0.3]} c="#2b1a0e" />)}
        <Cyl p={[0, 5.2, 0.85]} s={[0.95, 0.08, 0.95]} c="#d9b36c" /><Cyl p={[0, 5.45, 0.85]} s={[0.48, 0.5, 0.48]} c="#d9b36c" /><Cyl p={[0, 5.3, 0.85]} s={[0.5, 0.12, 0.5]} c="#8e1b1b" />
      </G>
    </G>
  );
}

function Tumbleweeds() {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => g.current?.children.forEach((c, i) => {
    const t = clock.getElapsedTime(), k = reduceMotion ? 0.25 + i * 0.4 : (t * 0.075 + i * 0.5) % 1;
    c.position.set(-20 + k * 40, 0.6 + Math.abs(Math.sin(k * 26 + i)) * 0.7, -2.2 - i * 1.4);
    c.rotation.z = -k * 34;
  }));
  return <group ref={g}>{[0, 1].map((i) => <group key={i}>{[0, 1, 2, 3, 4].map((k) => <Ring key={k} r={[k * 0.65, k * 1.1, k * 0.4]} s={[0.55 - k * 0.03, 0.55, 0.45]} c={k % 2 ? '#c9a15c' : '#a8823f'} />)}</group>)}</group>;
}

export function Carre({ fx }: { fx: Fx }) {
  const planks = useTex(() => tex.planks('#9c6a3c', '#6e4622', 4));
  const wanted = useDrawing(256, 340, (g) => {
    g.fillStyle = '#f1deb0'; g.fillRect(0, 0, 256, 340); g.fillStyle = '#3a2a1a'; g.textAlign = 'center';
    g.font = '900 46px Georgia, serif'; g.fillText('WANTED', 128, 54); g.beginPath(); g.arc(128, 150, 58, 0, 7); g.fill(); g.fillRect(50, 98, 156, 16); g.fillRect(88, 62, 80, 40);
    g.fillStyle = '#f1deb0'; for (const x of [108, 148]) { g.beginPath(); g.arc(x, 142, 9, 0, 7); g.fill(); } g.fillRect(98, 170, 60, 7);
    g.fillStyle = '#8e1b1b'; g.font = '900 28px Georgia, serif'; g.fillText('LE BLUFFEUR', 128, 252); g.font = '700 23px Georgia, serif'; g.fillText('Récompense :', 128, 288); g.fillText('une tournée', 128, 318);
  });
  const keys = useDrawing(512, 48, (g) => { g.fillStyle = '#fffdf2'; g.fillRect(0, 0, 512, 48); g.fillStyle = '#111111'; for (let i = 0; i < 21; i++) { g.fillRect(i * 25, 0, 2, 48); if (![2, 6].includes(i % 7)) g.fillRect(i * 25 + 17, 0, 14, 30); } });
  const notes = useRef<THREE.Group>(null), pianist = useRef<THREE.Group>(null);
  // Le pianiste s'arrête net quand quelqu'un crie « Menteur ! ».
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime(), play = !fx.event && !reduceMotion;
    if (pianist.current) pianist.current.rotation.z = play ? Math.sin(t * 5) * 0.09 : 0;
    notes.current?.children.forEach((c, i) => { const k = (t * 0.4 + i / 4) % 1; c.visible = play; c.position.set(Math.sin(i * 3 + k * 4) * 0.7, k * 2.6, 0); c.scale.setScalar(k > 0.8 ? (1 - k) * 5 : Math.min(1, k * 5) + 0.001); });
  });
  return (
    <>
      <Floor map={planks} />
      <Wall color="#a8713f" map={planks} />
      <Picture map={wanted} p={[-3.4, 5.6, -13.8]} s={[2.4, 3.2]} r={[0, 0, 0.05]} /><Picture map={wanted} p={[6.9, 6.4, -13.8]} s={[2.4, 3.2]} r={[0, 0, -0.07]} />
      <NosyHorse fx={fx} />
      {/* Bar : miroir, bouteilles, barman qui essuie le même verre depuis 1874 */}
      <G p={[-11.8, 0, -7.4]} r={[0, 0.38, 0]}>
        <Box p={[0, 5, -2.2]} s={[8, 6.4, 0.3]} c="#5a361c" /><Box p={[0, 6.6, -2]} s={[3, 2.2, 0.08]} c="#bfe0ea" k="shiny" />
        {[4.3, 5.5].map((y) => <Box key={y} p={[0, y - 0.1, -1.8]} s={[7.6, 0.14, 0.7]} c="#8a5a32" />)}
        {Array.from({ length: 16 }, (_, i) => { const row = Math.floor(i / 10), x = row ? [-3.3, -2.6, -1.9, 1.9, 2.6, 3.3][i - 10]! : -3.4 + i * 0.75, c = ['#2e8b57', '#c0392b', '#f5b400', '#6b3fa0', '#d98a4a'][(i * 2) % 5]!; return <G key={i} p={[x, 4.25 + row * 1.2, -1.75]}><Cyl p={[0, 0.35, 0]} s={[0.2, 0.7, 0.2]} c={c} k="shiny" /><Cyl p={[0, 0.82, 0]} s={[0.07, 0.3, 0.07]} c={c} k="shiny" /></G>; })}
        <Extra p={[0.4, 1.75, -0.9]} id="croupier" s={1.35} anim={fx.event ? 'surprise' : 'idle'} />
        <Box p={[0, 1.5, 0.5]} s={[8.2, 3, 1.4]} c="#7a4a26" /><Box p={[0, 3.05, 0.5]} s={[8.6, 0.2, 1.8]} c="#a8713f" />{[-3, -1, 1, 3].map((x) => <Box key={x} p={[x, 1.6, 1.22]} s={[1.6, 2, 0.06]} c="#8f5a30" />)}
        <Cyl p={[0, 0.45, 1.5]} r={[0, 0, Math.PI / 2]} s={[0.07, 8, 0.07]} c="#d4a017" k="shiny" />
        {[-2.6, 2.4].map((x) => <G key={x} p={[x, 3.15, 0.6]}><Cyl p={[0, 0.35, 0]} s={[0.24, 0.7, 0.24]} c="#f5b400" k="shiny" /><Sph p={[0, 0.74, 0]} s={[0.28, 0.14, 0.28]} c="#ffffff" /><Ring p={[0.3, 0.35, 0]} s={[0.17, 0.2, 0.3]} c="#e8f1f5" /></G>)}
      </G>
      {/* Piano droit et son virtuose */}
      <G p={[7.6, 0, -5.4]} r={[0, -0.75, 0]}>
        <Box p={[0, 1.55, -0.7]} s={[3.6, 3.1, 1]} c="#4a2616" /><Box p={[0, 3.15, -0.7]} s={[3.9, 0.16, 1.25]} c="#6b3a20" /><Box p={[0, 1.4, 0.1]} s={[3.6, 0.25, 0.9]} c="#6b3a20" />
        <mesh position={[0, 1.54, 0.2]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[3.3, 0.55]} /><meshStandardMaterial map={keys} /></mesh>
        {[-1.6, 1.6].map((x) => <Cyl key={x} p={[x, 0.65, 0.4]} s={[0.1, 1.3, 0.1]} c="#6b3a20" />)}
        <Box p={[0, 2.35, -0.17]} r={[-0.15, 0, 0]} s={[1.1, 0.8, 0.04]} c="#f7f2df" />
        <Cyl p={[0, 0.45, 1.6]} s={[0.55, 0.9, 0.55]} c="#8e1b1b" />
        <G gref={pianist} p={[0, 0.7, 1.45]}><G r={[0, Math.PI, 0]}><Avatar3D id="manchot-danseur" anim={fx.event ? 'surprise' : 'walk'} seed={4} /></G></G>
        <group ref={notes} position={[0, 3.6, -0.4]}>{[0, 1, 2, 3].map((i) => <group key={i}><Sph s={[0.2, 0.15, 0.1]} c="#ffe14d" /><Box p={[0.17, 0.38, 0]} s={[0.05, 0.75, 0.05]} c="#ffe14d" /><Box p={[0.3, 0.7, 0]} r={[0, 0, -0.4]} s={[0.3, 0.09, 0.05]} c="#ffe14d" /></group>)}</group>
      </G>
      <Tumbleweeds />
      {[-8, 0, 8].map((x, i) => <Bob key={x} axis="rz" amp={0.08} speed={1.2} phase={i}><G p={[x, 9.4, -6]}><Cyl p={[0, 1, 0]} s={[0.03, 2, 0.03]} c="#222" /><Sph s={0.45} c="#ffcf6b" k="glow" /></G></Bob>)}
      <pointLight position={[0, 8, -2]} intensity={70} color="#ffc98a" />
    </>
  );
}

/** Machine à sous : les rouleaux tournent pendant le lancer. */
function Slot({ x, z, ry, i, c, fx }: { x: number; z: number; ry: number; i: number; c: string; fx: Fx }) {
  const reel = useTex(() => {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256;
    const g = cv.getContext('2d')!; g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 256); g.textAlign = 'center'; g.font = '900 46px Nunito, sans-serif';
    [['7', '#e63e2c'], ['★', '#f5b400'], ['♥', '#e84393'], ['♣', '#2fb456']].forEach(([t, col], k) => { g.fillStyle = col!; g.fillText(t!, 32, 48 + k * 64); });
    return [0, 1, 2].map((k) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapT = THREE.RepeatWrapping; t.repeat.y = 0.25; t.offset.y = ((k + i) % 4) / 4; return t; });
  });
  const lever = useRef<THREE.Group>(null), top = useRef<THREE.Mesh>(null);
  useFrame(({ clock }, dt) => {
    const spin = fx.level > 0.5 && !reduceMotion, t = clock.getElapsedTime();
    // À l'arrêt, chaque rouleau se cale sur un symbole ; au gain, tous s'alignent sur le 7.
    reel.forEach((r, k) => { if (spin) r.offset.y = (r.offset.y + dt * (1.6 + k * 0.4)) % 1; else { const goal = fx.event ? 0.75 : Math.round(r.offset.y * 4) / 4; r.offset.y += (goal - r.offset.y) * Math.min(1, dt * 5); } });
    if (lever.current) lever.current.rotation.x += ((spin ? 1.1 : 0) - lever.current.rotation.x) * Math.min(1, dt * 6);
    if (top.current) top.current.visible = reduceMotion || !fx.event || t % 0.4 < 0.22;
  });
  return (
    <G p={[x, 0, z]} r={[0, ry, 0]}>
      <Box p={[0, 1, 0]} s={[2.1, 2, 1.5]} c={c} /><Box p={[0, 2.9, -0.15]} s={[2.1, 2, 1.2]} c={c} /><Box p={[0, 1.95, 0.35]} r={[0.35, 0, 0]} s={[2.1, 0.2, 1]} c="#f5d16b" k="shiny" />
      <Box p={[0, 3, 0.46]} s={[1.85, 1.1, 0.06]} c="#f5d16b" k="shiny" />
      {reel.map((m, k) => <mesh key={k} position={[(k - 1) * 0.56, 3, 0.5]}><planeGeometry args={[0.5, 0.85]} /><meshStandardMaterial map={m} emissive="#ffffff" emissiveMap={m} emissiveIntensity={0.25} /></mesh>)}
      <Cyl p={[0, 3.95, -0.15]} r={[Math.PI / 2, 0, 0]} s={[1, 1.1, 0.75]} c="#f5d16b" k="shiny" /><Sph mref={top} p={[0, 4.85, -0.15]} s={0.26} c="#ff4f4f" k="glow" />
      <Box p={[0, 0.7, 0.8]} s={[1.4, 0.45, 0.4]} c="#2b0a12" />{[-0.35, 0, 0.35].map((k) => <Cyl key={k} p={[k, 0.95, 0.85]} r={[0.3, 0, k]} s={[0.2, 0.06, 0.2]} c="#ffd23f" k="shiny" />)}
      <G gref={lever} p={[1.15, 2.3, 0]}><Cyl p={[0, 0.55, 0]} s={[0.06, 1.1, 0.06]} c="#dfe6e9" k="shiny" /><Sph p={[0, 1.15, 0]} s={0.18} c="#e63e2c" /></G>
    </G>
  );
}

/** Pluie de pièces (un seul appel de dessin), visible seulement quand quelqu'un gagne. */
function CoinRain({ fx }: { fx: Fx }) {
  const m = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  const N = 90;
  useFrame(({ clock }) => {
    if (!m.current) return;
    m.current.visible = fx.event && !reduceMotion;
    if (!m.current.visible) return;
    const t = clock.getElapsedTime();
    for (let i = 0; i < N; i++) {
      const k = (t * (0.45 + (i % 5) * 0.06) + i * 0.137) % 1;
      o.position.set(Math.sin(i * 12.9) * 13, 13 - k * 13, -5 + Math.cos(i * 7.3) * 6);
      o.rotation.set(t * 5 + i, i, t * 3);
      o.updateMatrix(); m.current.setMatrixAt(i, o.matrix);
    }
    m.current.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={m} args={[undefined, undefined, N]} visible={false} frustumCulled={false}><cylinderGeometry args={[0.26, 0.26, 0.07, 12]} /><meshStandardMaterial color="#ffd23f" metalness={0.5} roughness={0.25} emissive="#a86a00" emissiveIntensity={0.5} /></instancedMesh>;
}

const CHIP = ['#e74c3c', '#2ecc71', '#3498db', '#f1c40f', '#8e44ad'];

export function Roulette({ fx }: { fx: Fx }) {
  const velvet = useTex(tex.velvet);
  const rules = useDrawing(512, 128, (g) => { g.textAlign = 'center'; g.fillStyle = '#ffd56b'; g.font = '900 60px Georgia, serif'; g.fillText('CASINO BLING', 256, 62); g.font = '700 30px Georgia, serif'; g.fillText('(presque tout est en plastique)', 256, 108); });
  return (
    <>
      <Floor map={velvet} />
      <Wall color="#7a1a2e" />
      {[-15, -8, 8, 15].map((x) => <G key={x} p={[x, 0, -12]}><Cyl p={[0, 6, 0]} s={[0.8, 12, 0.8]} c="#e2b64a" k="shiny" /><Sph p={[0, 12.2, 0]} s={1} c="#f5d16b" k="shiny" /><Cyl p={[0, 0.35, 0]} s={[1.2, 0.7, 1.2]} c="#f5d16b" k="shiny" /></G>)}
      {[-6, 6].map((x, i) => <Bob key={x} axis="ry" amp={0.3} speed={0.6} phase={i}><G p={[x, 11, -6]}><Cone r={[Math.PI, 0, 0]} s={[1.4, 1.6, 1.4]} c="#f5d16b" k="shiny" />{Array.from({ length: 8 }, (_, k) => <Sph key={k} p={[Math.cos(k) * 1.2, -1, Math.sin(k) * 1.2]} s={0.15} c="#fff6d0" k="glow" />)}</G></Bob>)}
      <Picture map={rules} p={[0, 4.8, -13.8]} s={[9, 2.25]} />
      {/* Table et croupier muet */}
      <G p={[0, 0, -6.8]}>
        <Box p={[0, 1.2, 0]} s={[8.6, 0.4, 2.6]} c="#5a2f16" /><Box p={[0, 1.42, 0]} s={[8.1, 0.08, 2.2]} c="#1e7a45" />{[-3.6, 3.6].map((x) => <Cyl key={x} p={[x, 0.55, 0]} s={[0.3, 1.1, 0.3]} c="#e2b64a" k="shiny" />)}
        {[-3, -2, 2.2, 3].map((x, i) => Array.from({ length: 3 + (i % 3) }, (_, k) => <Cyl key={`${x}${k}`} p={[x, 1.52 + k * 0.13, 0.5 - (i % 2) * 0.6]} s={[0.3, 0.11, 0.3]} c={CHIP[(i + k) % 5]!} />))}
      </G>
      <Extra p={[0, 0.4, -8.6]} id="croupier" anim={fx.event ? 'surprise' : 'idle'} s={1.45} />
      {/* Trois machines à sous, dont une occupée par une mémé très concentrée */}
      <Slot x={7.7} z={-6.8} ry={-0.3} i={0} c="#c0392b" fx={fx} />
      <Slot x={10.4} z={-5.8} ry={-0.45} i={1} c="#6b3fa0" fx={fx} />
      <Slot x={13} z={-4.6} ry={-0.6} i={2} c="#1f8a8a" fx={fx} />
      <Extra p={[9.5, 0, -3.8]} id="prof-sure-elle" s={0.95} ry={2.7} anim={fx.event ? 'joy' : 'idle'} />
      {/* Montagnes de jetons, gardées par un videur qui n'a rien vu */}
      {Array.from({ length: 9 }, (_, i) => { const h = 4 + ((i * 5) % 9), a = i * 2.3, r = 0.3 + (i % 3) * 0.62; return <G key={i} p={[-9.4 + Math.cos(a) * r, 0, -3.6 + Math.sin(a) * r * 0.8]}>{Array.from({ length: Math.ceil(h / 2) }, (_, k) => <Cyl key={k} p={[Math.sin(k * 3 + i) * 0.04, 0.12 + k * 0.25, 0]} s={[0.42, 0.22, 0.42]} c={CHIP[(i + k) % 5]!} />)}</G>; })}
      <Extra p={[-12, 0, -4.4]} id="hamster-videur" s={1.3} ry={0.6} anim={fx.event ? 'surprise' : 'idle'} />
      <G p={[-10.7, 0, -5.8]}><Arc p={[0, 0.9, 0]} s={[0.7, 0.6, 1]} c="#6b3a1e" /><Box p={[0, 0.5, 0]} s={[1.9, 1, 1.1]} c="#8a5a32" /><Box p={[0, 0.5, 0.57]} s={[0.35, 0.4, 0.05]} c="#ffd23f" k="shiny" />{[-0.5, 0, 0.5].map((x) => <Sph key={x} p={[x, 1.02, 0.1]} s={[0.32, 0.18, 0.32]} c="#ffd23f" k="shiny" />)}</G>
      <CoinRain fx={fx} />
      <pointLight position={[0, 9, -3]} intensity={75} color="#ffd56b" />
    </>
  );
}
