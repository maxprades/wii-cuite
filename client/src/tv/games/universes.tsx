import { CROWDED } from '../playerColors.ts';
import { useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { GameId } from '@wii-cuite/shared';
import { Avatar3D, type AvatarAnim } from '../../common/avatar3d/Avatar3D.tsx';
import { Arc, Box, Cone, Cyl, G, Hemi, Ring, Sph, Star } from '../../common/avatar3d/parts.tsx';
import { canvasTexture, speckle } from '../textures.ts';
import { reduceMotion } from '../board/Island.tsx';

/**
 * Décors 3D des mini-jeux (section 6). Chaque univers a sa palette, ses
 * accessoires et ses figurants ; les joueurs y sont présents en personnage 3D,
 * alignés face à la caméra, avec l'animation que leur donne le jeu.
 * Tout est construit en formes simples : aucune ressource externe.
 */
export interface Cast { id: string; avatarId: string; anim: AvatarAnim; highlight?: boolean; label?: string }

interface Palette { sky: string; fog: string; hemi: [string, string]; sun: string; sunI: number }
export const PALETTES: Record<GameId, Palette> = {
  pyramide: { sky: '#ffb86b', fog: '#ffcf8f', hemi: ['#fff1d6', '#c98b3c'], sun: '#ffe2b0', sunI: 2.4 },
  pmu: { sky: '#3b2a1f', fog: '#4a3424', hemi: ['#ffe6b8', '#5a3b22'], sun: '#ffd28a', sunI: 1.6 },
  nonante: { sky: '#1b3a4b', fog: '#24485c', hemi: ['#c9f6ff', '#203040'], sun: '#a8ecff', sunI: 1.8 },
  carre: { sky: '#5a3a22', fog: '#6b4628', hemi: ['#ffe0b0', '#4a2e18'], sun: '#ffc070', sunI: 1.8 },
  tribunal: { sky: '#2d2440', fog: '#3a2f52', hemi: ['#f0e6ff', '#3b2a20'], sun: '#fff0d0', sunI: 1.9 },
  jamais: { sky: '#2a0f3d', fog: '#3d1457', hemi: ['#ffc6f2', '#2a1a4a'], sun: '#ff8ae2', sunI: 1.5 },
  quiz: { sky: '#2f4a6b', fog: '#3e5d82', hemi: ['#fff8e6', '#5a4630'], sun: '#fff1cc', sunI: 2.0 },
  roulette: { sky: '#2b0a12', fog: '#3c0f19', hemi: ['#ffe9b0', '#4a0f1c'], sun: '#ffd56b', sunI: 1.8 },
  imposteur: { sky: '#1c2230', fog: '#262e40', hemi: ['#ffe3c0', '#2a2220'], sun: '#ffd8a0', sunI: 1.5 },
};

const tex = {
  sand: () => canvasTexture(256, speckle('#e9c27a', ['#d6a958', '#f7dca0', '#c99547'], 2400, 2, 21), 10),
  checker: (a: string, b: string, rep = 8) => canvasTexture(128, (g, s) => { g.fillStyle = a; g.fillRect(0, 0, s, s); g.fillStyle = b; g.fillRect(0, 0, s / 2, s / 2); g.fillRect(s / 2, s / 2, s / 2, s / 2); }, rep),
  planks: (base: string, line: string, rep = 6) => canvasTexture(256, (g, s) => {
    speckle(base, [line], 500, 1.5, 5)(g, s);
    g.strokeStyle = line; g.lineWidth = 4;
    for (let y = 0; y < s; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); }
  }, rep),
  felt: (c: string) => canvasTexture(128, speckle(c, ['#000000', '#ffffff'], 600, 1, 9), 2),
  metal: () => canvasTexture(256, (g, s) => {
    speckle('#5d6b75', ['#4a565e', '#76848e'], 900, 1.5, 4)(g, s);
    g.fillStyle = '#3c464d';
    for (let x = 16; x < s; x += 64) for (let y = 16; y < s; y += 64) { g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
  }, 8),
  velvet: () => canvasTexture(128, speckle('#7a0f22', ['#5a0a18', '#9a1a30'], 900, 2, 13), 8),
  hiero: () => canvasTexture(256, (g, s) => {
    g.fillStyle = '#d9b77a'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#7a5428';
    const glyphs = ['𓂀', '𓃰', '𓆣', '𓁐', '𓋹', '𓇳', '𓅓', '𓆏'];
    g.font = '40px serif';
    for (let i = 0; i < 16; i++) g.fillText(glyphs[i % glyphs.length]!, (i % 4) * 64 + 10, Math.floor(i / 4) * 64 + 48);
  }, 1),
};

function useTex<T>(make: () => T) { return useMemo(make, []); }

function Floor({ map, color = '#ffffff', size = 80 }: { map?: THREE.Texture; color?: string; size?: number }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[size, size]} />
      <meshStandardMaterial map={map} color={color} roughness={0.9} />
    </mesh>
  );
}

function Wall({ z = -14, color, map, h = 14, w = 70 }: { z?: number; color: string; map?: THREE.Texture; h?: number; w?: number }) {
  return (
    <mesh position={[0, h / 2, z]} receiveShadow>
      <planeGeometry args={[w, h]} />
      <meshStandardMaterial color={color} map={map} roughness={0.95} />
    </mesh>
  );
}

/** Petite oscillation (enseignes, lampes, vapeur). */
function Bob({ children, amp = 0.15, speed = 1.5, phase = 0, axis = 'y' }: { children: ReactNode; amp?: number; speed?: number; phase?: number; axis?: 'y' | 'rz' | 'ry' }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!g.current || reduceMotion) return;
    const v = Math.sin(clock.getElapsedTime() * speed + phase) * amp;
    if (axis === 'y') g.current.position.y = v; else if (axis === 'rz') g.current.rotation.z = v; else g.current.rotation.y = v;
  });
  return <group ref={g}>{children}</group>;
}

function Palm({ p }: { p: [number, number, number] }) {
  return (
    <G p={p}>
      {[0, 1, 2, 3].map((i) => <Cyl key={i} p={[i * 0.12, 0.8 + i * 1.5, 0]} r={[0, 0, -0.06 * i]} s={[0.28 - i * 0.03, 1.6, 0.28 - i * 0.03]} c="#9a6a3c" />)}
      <Bob axis="rz" amp={0.05} speed={1.1}>
        {Array.from({ length: 6 }, (_, i) => <Sph key={i} p={[Math.cos(i) * 1.4 + 0.4, 6.3, Math.sin(i) * 1.4]} r={[Math.sin(i) * 0.5, i, Math.cos(i) * 0.5]} s={[1.6, 0.12, 0.5]} c="#3fae4a" />)}
      </Bob>
    </G>
  );
}

/** Figurant décoratif (momie, croupier, juge…) : un personnage 3D grimé. */
function Extra({ p, id, anim = 'idle', s = 1, ry = 0 }: { p: [number, number, number]; id: string; anim?: AvatarAnim; s?: number; ry?: number }) {
  return <G p={p} s={s} r={[0, ry, 0]}><Avatar3D id={id} anim={anim} seed={p[0]} /></G>;
}

function Pyramide() {
  const sand = useTex(tex.sand);
  const hiero = useTex(tex.hiero);
  return (
    <>
      <Floor map={sand} />
      <G p={[0, 0, -28]}><mesh position={[0, 9, 0]} rotation={[0, Math.PI / 4, 0]} castShadow><coneGeometry args={[16, 18, 4]} /><meshStandardMaterial color="#d8b26e" roughness={1} /></mesh></G>
      <G p={[-22, 0, -34]}><mesh position={[0, 5, 0]} rotation={[0, Math.PI / 4, 0]}><coneGeometry args={[9, 10, 4]} /><meshStandardMaterial color="#cfa762" /></mesh></G>
      {/* Sphinx sarcastique */}
      <G p={[14, 0, -12]} r={[0, -0.5, 0]}>
        <Box p={[0, 1.4, 0]} s={[3, 2.8, 6]} c="#d1ad6a" />
        <Box p={[0, 3.6, 2.2]} s={[2.4, 2.6, 2.2]} c="#d8b675" />
        <Box p={[0, 3.6, 2.2]} s={[3.2, 2.2, 1.2]} c="#3b6fb5" />
        <Box p={[0, 3.4, 3.35]} s={[0.25, 0.25, 0.2]} c="#7a5428" />
        <Box p={[-0.5, 4, 3.34]} r={[0, 0, 0.3]} s={[0.6, 0.12, 0.1]} c="#5a3a18" />
        <Box p={[0.5, 4.1, 3.34]} r={[0, 0, -0.1]} s={[0.6, 0.12, 0.1]} c="#5a3a18" />
      </G>
      {[-9, 9].map((x) => <G key={x} p={[x, 0, -8]}><mesh position={[0, 3.5, 0]}><boxGeometry args={[1.6, 7, 1.6]} /><meshStandardMaterial map={hiero} /></mesh></G>)}
      <Palm p={[-14, 0, -6]} />
      <Palm p={[18, 0, -2]} />
      <Extra p={[-7, 0, -3]} id="momie" anim="walk" ry={0.6} />
      <Extra p={[8.5, 0, -4]} id="momie" anim="surprise" ry={-0.5} />
    </>
  );
}

function Pmu() {
  const floor = useTex(() => tex.checker('#c9b48a', '#8a6b48', 12));
  return (
    <>
      <Floor map={floor} />
      <Wall color="#b9864f" />
      <Box p={[0, 1.3, -9]} s={[22, 2.6, 2.2]} c="#e8d7b0" />
      <Box p={[0, 2.65, -9]} s={[22.4, 0.15, 2.6]} c="#f2e6c8" />
      {Array.from({ length: 6 }, (_, i) => <G key={i} p={[-9 + i * 3.6, 0, -6.8]}><Cyl p={[0, 0.9, 0]} s={[0.08, 1.8, 0.08]} c="#9aa3ab" k="shiny" /><Cyl p={[0, 1.85, 0]} s={[0.55, 0.15, 0.55]} c="#c0392b" /></G>)}
      {/* Vieille télé de course */}
      <G p={[-8, 7, -13.5]}>
        <Box s={[5.5, 4, 1.6]} c="#3a3a3a" />
        <mesh position={[0, 0.1, 0.82]}><planeGeometry args={[4.4, 3]} /><meshStandardMaterial color="#79c96a" emissive="#4f8f3e" emissiveIntensity={0.7} /></mesh>
        <Bob speed={3} amp={0.6} axis="y"><Sph p={[0, -0.6, 0.9]} s={[0.4, 0.3, 0.05]} c="#5a3a18" /></Bob>
      </G>
      {[[6, 8.5], [11, 7.5], [3, 9.6]].map(([x, y], i) => <Box key={i} p={[x!, y!, -13.9]} r={[0, 0, (i - 1) * 0.08]} s={[3, 2, 0.05]} c={['#f6e58d', '#ffb3a7', '#a7d8ff'][i]!} />)}
      {Array.from({ length: 14 }, (_, i) => <Box key={i} p={[Math.sin(i * 7) * 12, 0.02, Math.cos(i * 3) * 4 - 2]} r={[-Math.PI / 2, 0, i]} s={[0.6, 0.35, 0.01]} c="#f4efe2" />)}
      <Extra p={[2, 0, -10.6]} id="cadre-demissionnaire" anim="idle" />
      <pointLight position={[0, 9, -4]} intensity={60} color="#ffcf8a" />
    </>
  );
}

function Nonante() {
  const metal = useTex(tex.metal);
  return (
    <>
      <Floor map={metal} />
      <Wall color="#2f4654" />
      {[-12, -6, 6, 12].map((x, i) => (
        <G key={x} p={[x, 0, -10]}>
          <Box p={[0, 2.5, 0]} s={[3.6, 5, 2.4]} c={['#5d7a8a', '#6b8a5a', '#8a6b5a', '#5a6b8a'][i]!} />
          {[0, 1, 2].map((k) => <Bob key={k} speed={6 + k * 2} amp={0.35} phase={k + i} axis="y"><Sph p={[-1 + k, 4, 1.25]} s={0.25} c={['#ff5252', '#ffd23f', '#52ff7a'][k]!} k="glow" /></Bob>)}
          <Cyl p={[0, 5.6, 0]} s={[0.35, 1.4, 0.35]} c="#9aa3ab" />
          <Bob speed={2} amp={0.3} phase={i}><Sph p={[0, 7, 0]} s={[0.8, 0.5, 0.8]} c="#e8f1f5" /></Bob>
        </G>
      ))}
      {[-1, 1].map((sgn) => <Cyl key={sgn} p={[sgn * 18, 6, -12]} r={[0, 0, Math.PI / 2]} s={[0.6, 14, 0.6]} c="#8a9aa3" />)}
      <Extra p={[-9, 0, -6]} id="raton-comptable" anim="surprise" ry={0.5} />
      <Extra p={[9, 0, -6]} id="capybara-stagiaire" anim="defeat" ry={-0.5} />
    </>
  );
}

function Carre() {
  const planks = useTex(() => tex.planks('#8a5a32', '#5a3a1e', 4));
  return (
    <>
      <Floor map={planks} />
      <Wall color="#7a4a26" map={planks} />
      {/* Portes battantes */}
      <Bob axis="ry" amp={0.25} speed={1.6}><Box p={[-1.3, 3, -13.6]} s={[2.4, 3, 0.2]} c="#a0703c" /></Bob>
      <Bob axis="ry" amp={0.25} speed={1.6} phase={Math.PI}><Box p={[1.3, 3, -13.6]} s={[2.4, 3, 0.2]} c="#a0703c" /></Bob>
      {[-11, 11].map((x) => <G key={x} p={[x, 0, -9]}><Cyl p={[0, 1.2, 0]} s={[1.1, 2.4, 1.1]} c="#7a4a26" /><Ring p={[0, 0.5, 0]} r={[Math.PI / 2, 0, 0]} s={[1.12, 1.12, 0.4]} c="#3a2a1a" /><Ring p={[0, 1.9, 0]} r={[Math.PI / 2, 0, 0]} s={[1.12, 1.12, 0.4]} c="#3a2a1a" /></G>)}
      {[-6, 6].map((x, i) => <G key={x} p={[x, 7, -13.9]}><Box s={[2.6, 3.4, 0.05]} c="#f1deb0" /><Sph p={[0, 0.4, 0.05]} s={[0.6, 0.7, 0.02]} c="#3a2a1a" /><Box p={[0, -1.1, 0.05]} s={[1.8, 0.3, 0.02]} c={i ? '#8e1b1b' : '#3a2a1a'} /></G>)}
      {[-8, 0, 8].map((x, i) => <Bob key={x} axis="rz" amp={0.08} speed={1.2} phase={i}><G p={[x, 9, -6]}><Cyl p={[0, 1, 0]} s={[0.03, 2, 0.03]} c="#222" /><Sph s={0.5} c="#ffcf6b" k="glow" /></G></Bob>)}
      <pointLight position={[0, 8, -2]} intensity={50} color="#ffb86b" />
    </>
  );
}

function Tribunal() {
  const planks = useTex(() => tex.planks('#6b4426', '#4a2c16', 3));
  const gavel = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (gavel.current && !reduceMotion) gavel.current.rotation.z = Math.max(0, Math.sin(clock.getElapsedTime() * 2.2)) * 0.9; });
  return (
    <>
      <Floor map={planks} />
      <Wall color="#4a3866" />
      {[-14, -7, 7, 14].map((x) => <G key={x} p={[x, 0, -12]}><Cyl p={[0, 6, 0]} s={[0.9, 12, 0.9]} c="#e8e0d0" /><Box p={[0, 12.2, 0]} s={[2.2, 0.5, 2.2]} c="#d8d0c0" /></G>)}
      {/* Estrade du juge, juge surdimensionné */}
      <Box p={[0, 2.2, -9]} s={[9, 4.4, 2.6]} c="#5a361c" />
      <Box p={[0, 4.5, -9]} s={[9.4, 0.25, 3]} c="#7a4a26" />
      <Extra p={[0, 3.2, -10.4]} id="juge" s={2.1} anim="idle" />
      <G p={[2.8, 5.3, -8.6]} gref={gavel}><Cyl p={[0.6, 0, 0]} r={[0, 0, Math.PI / 2]} s={[0.12, 1.4, 0.12]} c="#8a5a32" /><Cyl p={[1.3, 0, 0]} s={[0.35, 0.9, 0.35]} c="#6b3e1e" /></G>
      {/* Balance de la justice */}
      <G p={[-11, 0, -6]}><Cyl p={[0, 2, 0]} s={[0.12, 4, 0.12]} c="#d4a017" k="shiny" /><Box p={[0, 4, 0]} s={[3, 0.1, 0.1]} c="#d4a017" k="shiny" /><Bob amp={0.2} speed={1}><Cyl p={[-1.4, 3.2, 0]} s={[0.7, 0.08, 0.7]} c="#d4a017" k="shiny" /></Bob><Bob amp={0.2} speed={1} phase={Math.PI}><Cyl p={[1.4, 3.2, 0]} s={[0.7, 0.08, 0.7]} c="#d4a017" k="shiny" /></Bob></G>
      <Box p={[11, 1.2, -6]} s={[3, 2.4, 2]} c="#5a361c" />
    </>
  );
}

function Jamais() {
  return (
    <>
      <Floor color="#2a1640" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, -8]}><planeGeometry args={[18, 6]} /><meshStandardMaterial color="#29c4e6" emissive="#1490b5" emissiveIntensity={0.5} /></mesh>
      <Wall color="#3d1457" />
      {[[-9, '#ff4fd8'], [0, '#4ff0ff'], [9, '#fff04f']].map(([x, c], i) => (
        <Bob key={i} speed={4} amp={0.08} phase={i} axis="rz"><G p={[x as number, 8, -13.5]}><Ring s={[2.2, 2.2, 1.2]} c={c as string} k="glow" /><Star p={[0, 0, 0.1]} s={0.9} c={c as string} k="glow" /></G></Bob>
      ))}
      {[-12, 12].map((x) => <G key={x} p={[x, 0, -6]}><Sph p={[0, 1.1, 0]} s={[1.8, 1.1, 1.6]} c="#ff6ad5" /><Sph p={[0, 2.2, -0.9]} s={[1.8, 1.4, 0.6]} c="#ff8ae2" /></G>)}
      <Palm p={[-17, 0, -10]} />
      <Palm p={[17, 0, -10]} />
      <pointLight position={[-8, 6, -4]} intensity={40} color="#ff4fd8" />
      <pointLight position={[8, 6, -4]} intensity={40} color="#4ff0ff" />
    </>
  );
}

/** Panneau dessiné (affiche, tableau, journal). */
function useDrawing(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d')!);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
}
function Picture({ map, p, s, r }: { map: THREE.Texture; p: [number, number, number]; s: [number, number]; r?: [number, number, number] }) {
  return <mesh position={p} rotation={r}><planeGeometry args={s} /><meshStandardMaterial map={map} roughness={0.95} transparent /></mesh>;
}
function lines(g: CanvasRenderingContext2D, font: string, color: string, list: [string, number, number, number?][]) {
  g.fillStyle = color; g.font = font; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  for (const [t, x, y, a] of list) { g.save(); g.translate(x, y); g.rotate(a ?? 0); g.fillText(t, 0, 0); g.restore(); }
}

/** Avions en papier lancés depuis les gradins. */
function PaperPlanes() {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    g.current?.children.forEach((c, i) => {
      const k = (clock.getElapsedTime() * 0.13 + i * 0.37) % 1, d = i % 2 ? -1 : 1;
      c.visible = !reduceMotion && k < 0.8;
      const f = k / 0.8;
      c.position.set(d * (-15 + f * 30), 4.6 + Math.sin(f * Math.PI) * 1.6 - f * 3 + Math.sin(f * 16) * 0.25, -9 + f * 5 + i);
      c.rotation.set(Math.sin(f * 16) * 0.2, d * 1.35, Math.sin(f * 9) * 0.35);
    });
  });
  return <group ref={g}>{[0, 1, 2].map((i) => <group key={i}>{[-1, 1].map((d) => <G key={d} r={[0, 0, d * 0.35]}><Box p={[d * 0.22, 0, 0]} r={[0, d * -0.3, 0]} s={[0.4, 0.03, 1]} c="#ffffff" /></G>)}<Box p={[0, -0.12, 0]} s={[0.04, 0.25, 0.95]} c="#dfe6e9" /></group>)}</group>;
}

/** « Zzz » qui montent au-dessus d'un étudiant endormi. */
function Snore({ p }: { p: [number, number, number] }) {
  const z = useDrawing(64, 64, (g) => lines(g, '900 56px Nunito, sans-serif', '#ffffff', [['Z', 12, 52]]));
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => g.current?.children.forEach((c, i) => {
    const k = reduceMotion ? (i + 1) / 4 : (clock.getElapsedTime() * 0.4 + i / 3) % 1;
    c.position.set(k * 0.9, k * 1.9, 0);
    c.scale.setScalar((0.35 + k * 0.6) * (k > 0.85 ? (1 - k) / 0.15 : 1) + 0.001);
  }));
  return <G p={p}><group ref={g}>{[0, 1, 2].map((i) => <sprite key={i}><spriteMaterial map={z} /></sprite>)}</group></G>;
}

function Quiz() {
  const planks = useTex(() => tex.planks('#9a6a3c', '#6e4622', 5));
  const board = useDrawing(1024, 366, (g) => {
    g.fillStyle = '#1f3a2a'; g.fillRect(0, 0, 1024, 366);
    lines(g, '700 46px "Comic Sans MS", Nunito, cursive', '#f2f5ee', [['2 + 2 = 5 (à vérifier)', 40, 70, -0.02], ['E = MC Solaar', 60, 160, 0.02], ['π = 3 (arrondi soir de fête)', 40, 250], ['a² + b² = apéro²', 600, 90, 0.03]]);
    lines(g, '700 34px "Comic Sans MS", Nunito, cursive', '#ffe14d', [['Interdit de réfléchir', 640, 190, -0.04], ['après 22 h', 720, 240, -0.04]]);
  });
  const easel = useDrawing(512, 400, (g) => {
    g.fillStyle = '#1f3a2a'; g.fillRect(0, 0, 512, 400);
    lines(g, '700 56px "Comic Sans MS", Nunito, cursive', '#f2f5ee', [['E = MC Solaar', 36, 90, -0.03], ['2 + 2 = 5', 60, 185, 0.02]]);
    lines(g, '700 40px "Comic Sans MS", Nunito, cursive', '#ffb3c7', [['(à vérifier)', 210, 240, 0.02]]);
    lines(g, '700 52px "Comic Sans MS", Nunito, cursive', '#ffe14d', [['a² + b² = apéro²', 28, 335, -0.03]]);
  });
  const diploma = (who: string, what: string) => (g: CanvasRenderingContext2D) => {
    g.fillStyle = '#f4e8c4'; g.fillRect(0, 0, 384, 280); g.strokeStyle = '#b8860b'; g.lineWidth = 12; g.strokeRect(12, 12, 360, 256);
    g.fillStyle = '#5a3a18'; g.textAlign = 'center';
    g.font = '900 42px Georgia, serif'; g.fillText('DIPLÔME', 192, 80);
    g.font = '700 28px Georgia, serif'; g.fillText(who, 192, 140); g.fillText(what, 192, 185);
    g.fillStyle = '#c0392b'; g.beginPath(); g.arc(310, 225, 28, 0, 7); g.fill();
  };
  const d1 = useDrawing(384, 280, diploma('Bac + 2 pastis', 'mention « ça passe »'));
  const d2 = useDrawing(384, 280, diploma('Doctorat en sieste', 'obtenu en dormant'));
  return (
    <>
      <Floor map={planks} />
      <Wall color="#5c7896" />
      {/* Gradins de l'amphithéâtre */}
      {[0, 1, 2, 3].map((k) => <Box key={k} p={[0, 0.5 + k, -10 - k * 1.4]} s={[40, 1 + k * 0 + 1, 1.4]} c={k % 2 ? '#7a4a26' : '#8a5a32'} />)}
      {/* Tableau noir dans son cadre, et diplômes douteux */}
      <Box p={[0, 9.5, -13.9]} s={[14.6, 5.6, 0.1]} c="#8a5a32" />
      <Picture map={board} p={[0, 9.5, -13.8]} s={[14, 5]} />
      <Picture map={d1} p={[-12, 9, -13.7]} s={[3.6, 2.6]} />
      <Picture map={d2} p={[12, 9, -13.7]} s={[3.6, 2.6]} />
      {/* Tableau sur chevalet : lisible même quand la question cache le mur */}
      <G p={[-10.4, 0, -5]} r={[0, 0.35, 0]}>
        {[-1, 1].map((d) => <Cyl key={d} p={[d * 1.5, 1.8, -0.15]} r={[0, 0, d * 0.08]} s={[0.09, 3.7, 0.09]} c="#8a5a32" />)}
        <Box p={[0, 2.5, -0.08]} s={[4.1, 3.3, 0.12]} c="#8a5a32" />
        <Picture map={easel} p={[0, 2.5, 0]} s={[3.8, 3]} />
        <Box p={[0, 0.82, 0.12]} s={[4, 0.1, 0.35]} c="#6b4426" />
        {['#ffffff', '#ffb3c7', '#ffe14d'].map((c, i) => <Cyl key={c} p={[-0.8 + i * 0.5, 0.92, 0.15]} r={[0, 0, Math.PI / 2]} s={[0.05, 0.3, 0.05]} c={c} />)}
      </G>
      {/* Bureau du professeur : pile de livres, pomme */}
      <Extra p={[9, 0, -7]} id="prof-muet" anim="idle" s={1.3} ry={-0.4} />
      <Box p={[10.4, 1.1, -4.9]} s={[3.6, 2.2, 1.3]} c="#6b4426" />
      <Box p={[10.4, 2.25, -4.9]} s={[3.9, 0.14, 1.5]} c="#8a5a32" />
      {['#c0392b', '#2e86de', '#f39c12', '#27ae60', '#8e44ad'].map((c, i) => <Box key={c} p={[11.6, 2.45 + i * 0.24, -4.9]} r={[0, Math.sin(i * 3) * 0.4, 0]} s={[0.95, 0.22, 0.7]} c={c} />)}
      <Sph p={[9.2, 2.55, -4.6]} s={0.24} c="#e63e2c" /><Cyl p={[9.2, 2.83, -4.6]} s={[0.03, 0.18, 0.03]} c="#5a3a18" />
      {Array.from({ length: 5 }, (_, i) => <Extra key={i} p={[-14 + i * 7, 2.5, -11.6]} id={['mouton-pdg', 'chien-maitre-hotel', 'tortue-pressee', 'pigeon-costard', 'hamster-videur'][i]!} s={0.7} anim={i % 2 ? 'surprise' : 'idle'} />)}
      {/* Le cancre endormi sur son pupitre, bonnet d'âne sur la tête */}
      <G p={[-5.6, 0, -6.6]}>
        <Box p={[0, 1.15, 0.5]} s={[2, 0.12, 1.1]} c="#c98b4b" />
        {[-0.85, 0.85].map((x) => <Cyl key={x} p={[x, 0.57, 0.5]} s={[0.06, 1.15, 0.06]} c="#5f6b73" />)}
        <Bob amp={0.05} speed={1.6}>
          <Sph p={[0, 0.95, -0.35]} s={[0.55, 0.6, 0.45]} c="#e17055" />
          <Sph p={[0, 1.6, 0.35]} s={[0.5, 0.42, 0.45]} c="#b07d4f" />
          <Sph p={[0, 1.45, 0.72]} s={[0.26, 0.2, 0.2]} c="#8f6238" />
          {[-1, 1].map((d) => <G key={d}><Box p={[d * 0.22, 1.72, 0.76]} s={[0.2, 0.04, 0.04]} c="#2b1d12" /><Cone p={[d * 0.24, 2.3, 0.2]} r={[0, 0, d * -0.2]} s={[0.14, 0.85, 0.09]} c="#9aa3ab" /><Sph p={[d * 0.7, 1.27, 0.55]} s={[0.34, 0.13, 0.18]} c="#e17055" /></G>)}
          <Hemi p={[0, 1.86, 0.25]} s={[0.42, 0.24, 0.4]} c="#9aa3ab" />
        </Bob>
        <Snore p={[0.5, 2.5, 0.5]} />
      </G>
      <PaperPlanes />
      {/* Boulettes de papier au sol */}
      {Array.from({ length: 9 }, (_, i) => <Sph key={i} p={[Math.sin(i * 5.1) * 11, 0.12, -4 + Math.cos(i * 2.3) * 2.5]} s={[0.17, 0.13, 0.16]} c="#f4f1e6" />)}
    </>
  );
}

function Roulette() {
  const velvet = useTex(tex.velvet);
  return (
    <>
      <Floor map={velvet} />
      <Wall color="#4a0f1c" />
      {[-15, -8, 8, 15].map((x) => <G key={x} p={[x, 0, -12]}><Cyl p={[0, 6, 0]} s={[0.8, 12, 0.8]} c="#e2b64a" k="shiny" /><Sph p={[0, 12.2, 0]} s={1} c="#f5d16b" k="shiny" /></G>)}
      {[-6, 6].map((x, i) => <Bob key={x} axis="ry" amp={0.3} speed={0.6} phase={i}><G p={[x, 11, -6]}><Cone r={[Math.PI, 0, 0]} s={[1.4, 1.6, 1.4]} c="#f5d16b" k="shiny" />{Array.from({ length: 8 }, (_, k) => <Sph key={k} p={[Math.cos(k) * 1.2, -1, Math.sin(k) * 1.2]} s={0.15} c="#fff6d0" k="glow" />)}</G></Bob>)}
      <Extra p={[0, 0, -10]} id="croupier" anim="idle" s={1.2} />
      {Array.from({ length: 10 }, (_, i) => <Cyl key={i} p={[-12 + (i % 5) * 0.2, 0.1 + Math.floor(i / 5) * 0.12 + (i % 5) * 0.12, -4 + Math.floor(i / 5)]} s={[0.4, 0.1, 0.4]} c={['#e74c3c', '#2ecc71', '#3498db', '#f1c40f', '#111'][i % 5]!} />)}
      <pointLight position={[0, 9, -3]} intensity={60} color="#ffd56b" />
    </>
  );
}

/** Ce qui défile derrière les vitres du train : chaque élément reboucle à son tour, sans trou. */
function Landscape() {
  const g = useRef<THREE.Group>(null);
  const sign = useDrawing(384, 128, (c) => {
    c.fillStyle = '#1d5fbf'; c.fillRect(0, 0, 384, 128); c.strokeStyle = '#ffffff'; c.lineWidth = 8; c.strokeRect(8, 8, 368, 112);
    lines(c, '900 44px Nunito, sans-serif', '#ffffff', [['Apéro-les-Bains', 24, 58]]); lines(c, '700 34px Nunito, sans-serif', '#ffe14d', [['encore 3 712 km', 60, 102]]);
  });
  useFrame((_, dt) => {
    if (reduceMotion) return;
    g.current?.children.forEach((c) => { c.position.x -= Math.min(dt, 0.1) * (c.userData.v as number); if (c.position.x < -34) c.position.x += 68; });
  });
  const near = 6;
  return (
    <group position={[0, 0, -14]}>
      <mesh position={[0, 7, -4]}><planeGeometry args={[90, 18]} /><meshBasicMaterial color="#9fd4f2" /></mesh>
      <Box p={[0, 2.6, -1.6]} s={[90, 4.4, 0.4]} c="#6cbf5a" />
      <group ref={g}>
        {Array.from({ length: 14 }, (_, i) => <group key={i} position={[-34 + i * 4.86, 4.2, -2.8]} userData={{ v: 2.5 }}><Cone p={[0, 1, 0]} s={[2.6, 3.4 + (i % 3), 0.5]} c={i % 2 ? '#3f8f4a' : '#5aa85a'} /></group>)}
        {/* Vaches qui regardent passer le train */}
        {[-20, 4, 26].map((x) => (
          <group key={x} position={[x, 4.75, -0.7]} userData={{ v: near }} scale={0.85}>
            <Sph p={[0, 0.9, 0]} s={[1, 0.6, 0.4]} c="#ffffff" /><Sph p={[-0.35, 1.1, 0.24]} s={[0.35, 0.28, 0.2]} c="#222222" /><Sph p={[0.45, 0.8, 0.28]} s={[0.25, 0.22, 0.16]} c="#222222" />
            {[-0.65, -0.35, 0.4, 0.7].map((k) => <Cyl key={k} p={[k, 0.25, 0]} s={[0.09, 0.7, 0.09]} c="#ffffff" />)}
            <Sph p={[1.05, 1.4, 0.2]} s={[0.36, 0.4, 0.34]} c="#ffffff" /><Sph p={[1.08, 1.22, 0.46]} s={[0.26, 0.17, 0.16]} c="#f3a6a6" />
            {[-1, 1].map((d) => <G key={d}><Sph p={[1.05 + d * 0.14, 1.52, 0.5]} s={0.09} c="#ffffff" /><Sph p={[1.05 + d * 0.14, 1.52, 0.57]} s={0.05} c="#111111" /><Cone p={[1.05 + d * 0.24, 1.85, 0.15]} s={[0.06, 0.25, 0.06]} c="#c9a46a" /></G>)}
          </group>
        ))}
        {/* Le voyageur qui a raté le train */}
        <group position={[14, 4.8, -0.6]} userData={{ v: 3.2 }}><group rotation={[0, 1.1, 0]} scale={0.95}><Avatar3D id="vacancier-perdu" anim="walk" seed={3} /></group></group>
        <group position={[-8, 4.6, -0.8]} userData={{ v: near }}><Cyl p={[0, 0.8, 0]} s={[0.07, 1.8, 0.07]} c="#dfe6e9" /><Picture map={sign} p={[0, 2.3, 0.08]} s={[4, 1.33]} /></group>
        {/* Soucoupe volante, personne ne pose de question */}
        <group position={[-26, 8, -2]} userData={{ v: 4.2 }}><Sph s={[1.1, 0.26, 0.6]} c="#b8c4d1" k="shiny" /><Hemi p={[0, 0.12, 0]} s={[0.5, 0.5, 0.4]} c="#7dffb0" k="glow" /></group>
      </group>
    </group>
  );
}

/** Espion « discret » : assis derrière un journal percé de deux trous. */
function PaperSpy({ p, ry }: { p: [number, number, number]; ry: number }) {
  const eyes = useRef<THREE.Group>(null);
  const paper = useDrawing(512, 360, (g) => {
    g.fillStyle = '#f1ead8'; g.fillRect(0, 0, 512, 360);
    g.fillStyle = '#222222'; g.textAlign = 'center'; g.font = '900 52px Georgia, serif'; g.fillText('LE DISCRET', 256, 58);
    g.fillRect(24, 74, 464, 4); g.font = '700 26px Georgia, serif'; g.fillText('« Aucun espion dans ce train »', 256, 108);
    g.fillStyle = '#b9b19c'; for (let x = 0; x < 2; x++) for (let y = 0; y < 6; y++) g.fillRect(30 + x * 236, 232 + y * 20, 216, 8);
    g.globalCompositeOperation = 'destination-out';
    for (const x of [190, 322]) { g.beginPath(); g.arc(x, 172, 38, 0, 7); g.fill(); }
  });
  useFrame(({ clock }) => { if (eyes.current && !reduceMotion) eyes.current.position.x = Math.sign(Math.sin(clock.getElapsedTime() * 0.9)) * 0.06; });
  return (
    <G p={p} r={[0, ry, 0]}>
      <Sph p={[0, 1.1, 0]} s={[0.75, 0.9, 0.5]} c="#c8a165" />
      <Sph p={[0, 2.35, 0]} s={0.62} c="#f2c9a0" />
      <Cyl p={[0, 2.78, 0]} s={[1, 0.08, 1]} c="#3b2f25" /><Cyl p={[0, 3.05, 0]} s={[0.6, 0.55, 0.6]} c="#3b2f25" /><Cyl p={[0, 2.88, 0]} s={[0.62, 0.14, 0.62]} c="#8e1b1b" />
      <G gref={eyes}>{[-0.38, 0.38].map((x) => <G key={x} p={[x * 0.95, 2.02, 0.64]}><Sph s={0.24} c="#ffffff" /><Sph p={[0, 0, 0.18]} s={0.1} c="#111111" /></G>)}</G>
      <Picture map={paper} p={[0, 1.98, 0.92]} s={[2.95, 2.07]} />
      {[-1, 1].map((d) => <G key={d}><Sph p={[d * 1.45, 1.6, 0.96]} s={0.17} c="#f2c9a0" /><Cyl p={[d * 0.4, 0.35, 0.6]} s={[0.16, 0.8, 0.16]} c="#2d3436" /><Sph p={[d * 0.4, 0.1, 0.8]} s={[0.2, 0.12, 0.34]} c="#111111" /></G>)}
    </G>
  );
}

function Imposteur() {
  const planks = useTex(() => tex.planks('#6e4a2e', '#4a2e18', 3));
  const secret = useDrawing(256, 180, (g) => {
    g.fillStyle = '#d9b36c'; g.fillRect(0, 0, 256, 180); g.strokeStyle = '#c0392b'; g.lineWidth = 8; g.strokeRect(24, 44, 208, 92);
    g.fillStyle = '#c0392b'; g.textAlign = 'center'; g.font = '900 34px Nunito, sans-serif'; g.fillText('TOP SECRET', 128, 86); g.font = '700 22px Nunito, sans-serif'; g.fillText('(ou presque)', 128, 118);
  });
  const windows = [-10, 0, 10];
  return (
    <>
      <Floor map={planks} />
      {/* Paroi percée de trois vraies fenêtres : le paysage défile derrière */}
      <Box p={[0, 2.25, -12]} s={[60, 4.5, 0.2]} c="#7a2e2e" />
      <Box p={[0, 11.5, -12]} s={[60, 6, 0.2]} c="#7a2e2e" />
      {[[-21.5, 17], [-5, 4], [5, 4], [21.5, 17]].map(([x, w]) => <Box key={x} p={[x!, 6.5, -12]} s={[w!, 4, 0.2]} c="#7a2e2e" />)}
      <Box p={[0, 3.4, -11.85]} s={[60, 0.16, 0.12]} c="#c9a46a" />
      {windows.map((x) => (
        <G key={x} p={[x, 6.5, -11.85]}>
          {[-1, 1].map((d) => <G key={d}><Box p={[0, d * 2.05, 0]} s={[6.4, 0.24, 0.2]} c="#c9a46a" /><Box p={[d * 3.1, 0, 0]} s={[0.24, 4.3, 0.2]} c="#c9a46a" /><Box p={[d * 2.65, 0.2, 0.12]} s={[0.75, 3.8, 0.1]} c="#a03535" /></G>)}
        </G>
      ))}
      <Landscape />
      {/* Banquettes : à gauche une valise qui bouge toute seule, à droite l'espion */}
      {[-1, 1].map((sgn) => <G key={sgn} p={[sgn * 11, 0, -6.6]} r={[0, sgn * -0.3, 0]}><Box p={[0, 0.55, 0]} s={[4.4, 1.1, 2]} c="#8e2b2b" /><Box p={[0, 2.1, -0.85]} s={[4.4, 3, 0.4]} c="#a03535" /><Box p={[0, 3.7, -0.85]} s={[4.6, 0.2, 0.5]} c="#c9a46a" /></G>)}
      <PaperSpy p={[10.6, 0.65, -6]} ry={-0.35} />
      <Bob axis="rz" amp={0.06} speed={9}>
        <G p={[-11.4, 1.1, -6.2]} r={[0, 0.3, 0]}>
          <Box p={[0, 0.65, 0]} s={[2, 1.3, 0.8]} c="#7a4e26" /><Arc p={[0, 1.3, 0]} s={[0.3, 0.3, 0.5]} c="#2d1c0e" />
          {[-0.6, 0.6].map((x) => <Box key={x} p={[x, 0.65, 0.02]} s={[0.16, 1.34, 0.82]} c="#3a2412" />)}
          {/* Une moustache dépasse, et deux yeux dans l'entrebâillement */}
          <Box p={[0, 0.95, 0.41]} s={[0.95, 0.3, 0.02]} c="#120a05" />
          {[-0.2, 0.2].map((x) => <G key={x} p={[x, 0.95, 0.42]}><Sph s={[0.12, 0.12, 0.05]} c="#ffffff" /><Sph p={[0, 0, 0.04]} s={0.05} c="#111111" /></G>)}
          {[-1, 1].map((d) => <Sph key={d} p={[d * 0.2, 0.68, 0.45]} r={[0, 0, d * -0.3]} s={[0.24, 0.08, 0.06]} c="#111111" />)}
        </G>
      </Bob>
      <G p={[-9.6, 1.1, -5.9]} r={[0, 0.3, 0]}><Box p={[0, 0.4, 0]} s={[1, 0.8, 0.5]} c="#2d6a6a" /><Arc p={[0, 0.8, 0]} s={[0.18, 0.18, 0.4]} c="#112233" /></G>
      {/* Dossiers « secrets » étalés par terre */}
      {[[-7.4, -3.6, 0.4], [7.2, -3.4, -0.3]].map(([x, z, a]) => <Picture key={x} map={secret} p={[x!, 0.04, z!]} r={[-Math.PI / 2, 0, a!]} s={[2, 1.4]} />)}
      {/* Filets à bagages */}
      {[-1, 1].map((sgn) => <Box key={sgn} p={[sgn * 11, 9.4, -11]} s={[7, 0.12, 1.4]} c="#c9a46a" />)}
      <Box p={[-12.4, 10, -11]} s={[2, 1.1, 0.8]} c="#5a3a1a" /><Box p={[12.6, 9.95, -11]} s={[1.6, 1, 0.7]} c="#2d3436" />
      {[-8, 0, 8].map((x, i) => <Bob key={x} axis="rz" amp={0.1} speed={2.4} phase={i}><G p={[x, 10, -6]}><Cyl p={[0, 0.8, 0]} s={[0.03, 1.6, 0.03]} c="#222" /><Hemi r={[Math.PI, 0, 0]} s={[0.8, 0.5, 0.8]} c="#ffd8a0" k="glow" /></G></Bob>)}
    </>
  );
}

const SCENES: Record<GameId, () => ReactNode> = { pyramide: Pyramide, pmu: Pmu, nonante: Nonante, carre: Carre, tribunal: Tribunal, jamais: Jamais, quiz: Quiz, roulette: Roulette, imposteur: Imposteur };

/** Univers complet : lumière, ciel, décor et joueurs alignés au premier plan. */
export function Universe({ id, cast, children }: { id: GameId; cast: Cast[]; children?: ReactNode }) {
  const pal = PALETTES[id];
  const Scene = SCENES[id];
  // Au-delà de 8 personnages : deux rangs, celui du fond sur une estrade et décalé d'une demi-place.
  const front = cast.length > CROWDED ? Math.ceil(cast.length / 2) : cast.length;
  const spread = Math.min(4.2, 22 / Math.max(1, front));
  return (
    <>
      <color attach="background" args={[pal.sky]} />
      <fog attach="fog" args={[pal.fog, 30, 90]} />
      <hemisphereLight args={[pal.hemi[0], pal.hemi[1], 1.15]} />
      <directionalLight position={[8, 16, 10]} intensity={pal.sunI} color={pal.sun} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-25} shadow-camera-right={25} shadow-camera-top={20} shadow-camera-bottom={-10} />
      <Scene />
      {cast.map((c, i) => {
        const back = i >= front;
        const x = (back ? i - front - (cast.length - front - 1) / 2 : i - (front - 1) / 2) * spread;
        return (
          <G key={c.id} p={[x, back ? 1.3 : 0, (back ? -0.4 : 2) - Math.abs(x) * 0.12]} r={[0, -x * 0.03, 0]} s={1.25}>
            {back && <Cyl p={[0, -0.52, 0]} s={[0.8, 1.04, 0.8]} c={pal.fog} />}
            {c.highlight && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}><ringGeometry args={[0.6, 0.85, 28]} /><meshBasicMaterial color="#ffe14d" /></mesh>}
            <Avatar3D id={c.avatarId} anim={reduceMotion ? 'still' : c.anim} seed={i} />
          </G>
        );
      })}
      {children}
    </>
  );
}
