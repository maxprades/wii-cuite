import { useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Avatar3D, type AvatarAnim } from '../../common/avatar3d/Avatar3D.tsx';
import { Cyl, G, Sph } from '../../common/avatar3d/parts.tsx';
import { canvasTexture, speckle } from '../textures.ts';
import { reduceMotion } from '../board/Island.tsx';

/** Boîte à outils commune aux décors des mini-jeux. */

/**
 * Ce que le jeu raconte à son décor : `level` monte de 0 à 1 (tension, vitesse),
 * `event` est vrai pendant le temps fort (verdict, gain, surchauffe…).
 */
export interface Fx { level: number; event: boolean }

export const tex = {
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

export function useTex<T>(make: () => T) { return useMemo(make, []); }

export function Floor({ map, color = '#ffffff', size = 80 }: { map?: THREE.Texture; color?: string; size?: number }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[size, size]} />
      <meshStandardMaterial map={map} color={color} roughness={0.9} />
    </mesh>
  );
}

export function Wall({ z = -14, color, map, h = 14, w = 70 }: { z?: number; color: string; map?: THREE.Texture; h?: number; w?: number }) {
  return (
    <mesh position={[0, h / 2, z]} receiveShadow>
      <planeGeometry args={[w, h]} />
      <meshStandardMaterial color={color} map={map} roughness={0.95} />
    </mesh>
  );
}

/** Petite oscillation (enseignes, lampes, vapeur). */
export function Bob({ children, amp = 0.15, speed = 1.5, phase = 0, axis = 'y' }: { children: ReactNode; amp?: number; speed?: number; phase?: number; axis?: 'y' | 'rz' | 'ry' }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!g.current || reduceMotion) return;
    const v = Math.sin(clock.getElapsedTime() * speed + phase) * amp;
    if (axis === 'y') g.current.position.y = v; else if (axis === 'rz') g.current.rotation.z = v; else g.current.rotation.y = v;
  });
  return <group ref={g}>{children}</group>;
}

export function Palm({ p }: { p: [number, number, number] }) {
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
export function Extra({ p, id, anim = 'idle', s = 1, ry = 0 }: { p: [number, number, number]; id: string; anim?: AvatarAnim; s?: number; ry?: number }) {
  return <G p={p} s={s} r={[0, ry, 0]}><Avatar3D id={id} anim={anim} seed={p[0]} /></G>;
}

/** Panneau dessiné (affiche, tableau, journal). */
export function useDrawing(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d')!);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
}
export function Picture({ map, p, s, r }: { map: THREE.Texture; p: [number, number, number]; s: [number, number]; r?: [number, number, number] }) {
  return <mesh position={p} rotation={r}><planeGeometry args={s} /><meshStandardMaterial map={map} roughness={0.95} transparent /></mesh>;
}
export function lines(g: CanvasRenderingContext2D, font: string, color: string, list: [string, number, number, number?][]) {
  g.fillStyle = color; g.font = font; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  for (const [t, x, y, a] of list) { g.save(); g.translate(x, y); g.rotate(a ?? 0); g.fillText(t, 0, 0); g.restore(); }
}

/** Bouffées qui montent (fumée, vapeur) : `rate` et `size` sont relus à chaque image. */
export function Puffs({ p, n = 4, color = '#e8f1f5', height = 2.4, amount }: { p: [number, number, number]; n?: number; color?: string; height?: number; amount: () => number }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const a = reduceMotion ? 0.3 : amount();
    g.current?.children.forEach((c, i) => {
      const k = reduceMotion ? i / n : (clock.getElapsedTime() * (0.35 + a * 0.8) + i / n) % 1;
      c.position.set(Math.sin(i * 5 + k * 3) * 0.3 * (1 + a), k * height, Math.cos(i * 3) * 0.2);
      c.scale.setScalar(Math.max(0.001, a * (0.25 + k * 0.75) * (k > 0.8 ? (1 - k) * 5 : 1)));
    });
  });
  return <group position={p} ref={g}>{Array.from({ length: n }, (_, i) => <Sph key={i} c={color} />)}</group>;
}
