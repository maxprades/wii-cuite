import { memo, type ComponentType, type ReactNode } from 'react';
import type { GameId } from '@wii-cuite/shared';
import { Avatar3D, type AvatarAnim } from '../../common/avatar3d/Avatar3D.tsx';
import { Cyl, G } from '../../common/avatar3d/parts.tsx';
import { reduceMotion } from '../board/Island.tsx';
import { CROWDED } from '../playerColors.ts';
import type { Fx } from './kit.tsx';
import { Imposteur, Jamais, Quiz, Tribunal } from './scenesParty.tsx';
import { Carre, Nonante, Pmu, Pyramide, Roulette } from './scenesTable.tsx';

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

const SCENES: Record<GameId, ComponentType<{ fx: Fx }>> = { pyramide: Pyramide, pmu: Pmu, nonante: Nonante, carre: Carre, tribunal: Tribunal, jamais: Jamais, quiz: Quiz, roulette: Roulette, imposteur: Imposteur };
/** L'écran se redessine dix fois par seconde (minuteurs) : le décor, lui, seulement quand la partie change. */
const Decor = memo(function Decor({ id, level, event }: { id: GameId } & Fx) {
  const Scene = SCENES[id];
  return <Scene fx={{ level, event }} />;
});
const CALM: Fx = { level: 0, event: false };

/** Univers complet : lumière, ciel, décor et joueurs alignés au premier plan. */
export function Universe({ id, cast, fx = CALM, children }: { id: GameId; cast: Cast[]; fx?: Fx; children?: ReactNode }) {
  const pal = PALETTES[id];
  // Au-delà de 8 personnages : deux rangs, celui du fond sur une estrade et décalé d'une demi-place.
  const front = cast.length > CROWDED ? Math.ceil(cast.length / 2) : cast.length;
  const spread = Math.min(4.2, 22 / Math.max(1, front));
  return (
    <>
      <color attach="background" args={[pal.sky]} />
      <fog attach="fog" args={[pal.fog, 30, 90]} />
      <hemisphereLight args={[pal.hemi[0], pal.hemi[1], 1.35]} />
      <directionalLight position={[8, 16, 10]} intensity={pal.sunI} color={pal.sun} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-25} shadow-camera-right={25} shadow-camera-top={20} shadow-camera-bottom={-10} />
      <Decor id={id} level={fx.level} event={fx.event} />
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
